import { randomUUID } from "node:crypto";
import { db } from "../src/lib/db";
export async function enqueueDue(now = new Date(), orgId?: string) {
  const schedules = await db.schedule.findMany({
    where: {
      ...(orgId ? { orgId } : {}),
      active: true,
      nextDueAt: { lte: now },
      equipment: { archivedAt: null },
    },
  });
  await db.reminderJob.createMany({
    data: schedules.map((s) => ({ scheduleId: s.id, dueAt: s.nextDueAt })),
    skipDuplicates: true,
  });
  return schedules.length;
}
export async function deliverOne(
  send: (mail: {
    to: string;
    subject: string;
    text: string;
    messageId: string;
  }) => Promise<unknown>,
  now = new Date(),
  scheduleId?: string,
) {
  const token = randomUUID();
  // PostgreSQL row locks permit multiple worker processes without double claims.
  const claimed = await db.$queryRaw<
    { id: string }[]
  >`UPDATE "ReminderJob" SET status='PROCESSING', "lockedAt"=${now}, "lockToken"=${token}, attempts=attempts+1 WHERE id=(SELECT id FROM "ReminderJob" WHERE (${scheduleId ?? null}::text IS NULL OR "scheduleId"=${scheduleId ?? null}) AND ((status='PENDING' AND "availableAt"<=${now}) OR (status='PROCESSING' AND "lockedAt"<${new Date(now.getTime() - 10 * 60_000)})) AND attempts<8 ORDER BY "availableAt" FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id`;
  if (!claimed.length) return false;
  const job = await db.reminderJob.findUniqueOrThrow({
    where: { id: claimed[0].id },
    include: { schedule: { include: { equipment: true } } },
  });
  const s = job.schedule;
  try {
    const member = await db.membership.findUnique({
      where: { orgId_userId: { orgId: s.orgId, userId: s.recipientId } },
      include: { user: true },
    });
    if (
      !s.active ||
      s.equipment.archivedAt ||
      s.nextDueAt.getTime() !== job.dueAt.getTime() ||
      !member
    ) {
      await db.reminderJob.updateMany({
        where: { id: job.id, lockToken: token },
        data: { status: "CANCELLED", lockToken: null, lockedAt: null },
      });
      return true;
    }
    const due = job.dueAt.toLocaleString("en-GB", { timeZone: s.timezone });
    await send({
      to: member.user.email,
      subject: `Inspection due: ${s.equipment.name}`,
      text: `${s.equipment.name} (${s.equipment.assetId}) is due for inspection.\nDue: ${due} (${s.timezone})\nSign in to inspect: ${process.env.APP_URL}/equipment/${s.equipmentId}`,
      messageId: `<inspectflow-${job.id}@inspectflow.local>`,
    });
    await db.reminderJob.updateMany({
      where: { id: job.id, lockToken: token },
      data: {
        status: "SENT",
        sentAt: new Date(),
        lockedAt: null,
        lockToken: null,
        lastError: null,
      },
    });
  } catch (error) {
    await db.reminderJob.updateMany({
      where: { id: job.id, lockToken: token },
      data: {
        status: job.attempts >= 8 ? "FAILED" : "PENDING",
        availableAt: new Date(
          now.getTime() + Math.min(3600, 30 * 2 ** job.attempts) * 1000,
        ),
        lockedAt: null,
        lockToken: null,
        lastError: String(error).slice(0, 1000),
      },
    });
  }
  return true;
}
