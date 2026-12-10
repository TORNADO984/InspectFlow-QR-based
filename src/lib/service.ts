import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import {
  AppError,
  requireManager,
  requireOwner,
  itemsSchema,
  answersSchema,
  validateInspection,
  nextOccurrence,
  localDue,
  type Context,
} from "./domain";
const text = z.string().trim().min(1).max(200);
const optionalText = z.string().max(4000).default("");
const equipmentInput = z.object({
  name: text,
  assetId: text,
  category: text,
  serialNumber: z.string().max(200).default(""),
  location: text,
  notes: optionalText,
  photoId: z.string().nullable().optional(),
});
const json = (value: unknown) => value as Prisma.InputJsonValue;
export async function lookupEquipment(ctx: Context, raw: unknown) {
  const query = z
    .union([
      z.object({ id: text }).strict(),
      z.object({ assetId: text }).strict(),
    ])
    .parse(raw);
  const found = await db.equipment.findFirst({
    where: { orgId: ctx.orgId, ...query },
    select: { id: true },
  });
  if (!found)
    throw new AppError(
      "Equipment not found in your active workspace. Check the label or switch workspace.",
      404,
    );
  return found;
}
async function equipment(ctx: Context, id: string) {
  const e = await db.equipment.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!e) throw new AppError("Equipment not found.", 404);
  return e;
}
async function photos(ctx: Context, ids: string[]) {
  const unique = [...new Set(ids)];
  if (
    (await db.attachment.count({
      where: { orgId: ctx.orgId, id: { in: unique } },
    })) !== unique.length
  )
    throw new AppError("Photo not found in this workspace.", 404);
}
function event(
  ctx: Context,
  kind: string,
  message: string,
  equipmentId?: string,
  workOrderId?: string,
  detail?: unknown,
) {
  return {
    orgId: ctx.orgId,
    actorId: ctx.userId,
    kind,
    message,
    equipmentId,
    workOrderId,
    ...(detail ? { detail: json(detail) } : {}),
  };
}
export async function snapshot(ctx: Context) {
  const [
    org,
    memberships,
    equipment,
    templates,
    inspections,
    workOrders,
    schedules,
    activity,
  ] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: ctx.orgId } }),
    db.membership.findMany({
      where: { orgId: ctx.orgId },
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
    db.equipment.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { createdAt: "desc" },
    }),
    db.template.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { name: "asc" },
      include: { versions: { orderBy: { version: "desc" } } },
    }),
    db.inspection.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { createdAt: "desc" },
    }),
    db.workOrder.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { createdAt: "desc" },
    }),
    db.schedule.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { nextDueAt: "asc" },
    }),
    db.activity.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
  ]);
  const workspaces = await db.membership.findMany({
    where: { userId: ctx.userId },
    include: { org: true },
  });
  return {
    ctx,
    org,
    memberships,
    equipment,
    templates,
    inspections,
    workOrders,
    schedules,
    activity,
    workspaces,
  };
}
export async function mutate(ctx: Context, action: string, raw: unknown) {
  const input = z.record(z.string(), z.unknown()).parse(raw);
  const id = () => z.string().min(1).parse(input.id);
  if (action === "equipment.create" || action === "equipment.edit") {
    requireManager(ctx);
    const data = equipmentInput.parse(input);
    if (data.photoId) await photos(ctx, [data.photoId]);
    if (action.endsWith("edit")) await equipment(ctx, id());
    return db.$transaction(async (tx) => {
      const e = action.endsWith("edit")
        ? await tx.equipment.update({
            where: { id: id(), orgId: ctx.orgId },
            data,
          })
        : await tx.equipment.create({ data: { ...data, orgId: ctx.orgId } });
      await tx.activity.create({
        data: event(
          ctx,
          "EQUIPMENT",
          `${action.endsWith("edit") ? "Updated" : "Registered"} ${e.name}`,
          e.id,
        ),
      });
      return e;
    });
  }
  if (action === "equipment.status") {
    requireManager(ctx);
    const e = await equipment(ctx, id());
    const status = z
      .enum(["OPERATIONAL", "NEEDS_ATTENTION", "OUT_OF_SERVICE", "ARCHIVED"])
      .parse(input.status);
    const reason = z.string().trim().min(3).max(2000).parse(input.reason);
    return db.$transaction(async (tx) => {
      const updated = await tx.equipment.update({
        where: { id: e.id, orgId: ctx.orgId },
        data: { status, archivedAt: status === "ARCHIVED" ? new Date() : null },
      });
      await tx.activity.create({
        data: event(ctx, "STATUS", `${e.status} → ${status}: ${reason}`, e.id),
      });
      if (status === "ARCHIVED")
        await tx.schedule.updateMany({
          where: { orgId: ctx.orgId, equipmentId: e.id },
          data: { active: false },
        });
      return updated;
    });
  }
  if (action === "template.save") {
    requireManager(ctx);
    const name = text.parse(input.name);
    const items = itemsSchema.parse(input.items);
    return db.$transaction(async (tx) => {
      if (input.id) {
        const old = await tx.template.findFirst({
          where: { id: id(), orgId: ctx.orgId },
        });
        if (!old) throw new AppError("Template not found.", 404);
        if (input.version !== undefined && input.version !== old.version)
          throw new AppError(
            "This template has a newer version. Reload before publishing your changes.",
            409,
          );
        const updated = await tx.template.updateMany({
          where: { id: old.id, orgId: ctx.orgId, version: old.version },
          data: { name, items: json(items), version: { increment: 1 } },
        });
        if (!updated.count)
          throw new AppError(
            "This template has a newer version. Reload before publishing your changes.",
            409,
          );
        await tx.templateVersion.create({
          data: {
            templateId: old.id,
            version: old.version + 1,
            name,
            items: json(items),
          },
        });
        return tx.template.findUniqueOrThrow({ where: { id: old.id } });
      }
      return tx.template.create({
        data: {
          name,
          items: json(items),
          orgId: ctx.orgId,
          versions: { create: { version: 1, name, items: json(items) } },
        },
      });
    });
  }
  if (action === "inspection.start") {
    const e = await equipment(ctx, z.string().parse(input.equipmentId));
    if (e.archivedAt)
      throw new AppError("Archived equipment cannot be inspected.");
    const template = await db.template.findFirst({
      where: { id: z.string().parse(input.templateId), orgId: ctx.orgId },
    });
    if (!template) throw new AppError("Template not found.", 404);
    return db.inspection.create({
      data: {
        orgId: ctx.orgId,
        equipmentId: e.id,
        templateId: template.id,
        templateName: template.name,
        templateVersion: template.version,
        templateSnapshot: template.items as Prisma.InputJsonValue,
        answers: {},
        inspectorId: ctx.userId,
      },
    });
  }
  if (action === "inspection.save" || action === "inspection.submit") {
    const answers = answersSchema.parse(input.answers);
    await photos(
      ctx,
      Object.values(answers).flatMap((a) => a.photoIds),
    );
    return db.$transaction(async (tx) => {
      const inspection = await tx.inspection.findFirst({
        where: { id: id(), orgId: ctx.orgId },
      });
      if (!inspection) throw new AppError("Inspection not found.", 404);
      if (inspection.inspectorId !== ctx.userId)
        throw new AppError(
          "Only the original inspector can change this draft.",
          403,
        );
      if (inspection.status === "SUBMITTED") return inspection;
      const submit = action === "inspection.submit";
      const { failed } = submit
        ? validateInspection(
            itemsSchema.parse(inspection.templateSnapshot),
            answers,
          )
        : { failed: false };
      const e = await tx.equipment.findFirst({
        where: {
          id: inspection.equipmentId,
          orgId: ctx.orgId,
          archivedAt: null,
        },
      });
      if (!e) throw new AppError("Equipment is archived or unavailable.");
      const claimed = await tx.inspection.updateMany({
        where: { id: inspection.id, orgId: ctx.orgId, status: "DRAFT" },
        data: {
          answers: json(answers),
          ...(submit
            ? { status: "SUBMITTED", submittedAt: new Date(), failed }
            : {}),
        },
      });
      if (!claimed.count)
        return tx.inspection.findUniqueOrThrow({
          where: { id: inspection.id },
        });
      if (submit) {
        await tx.activity.create({
          data: event(
            ctx,
            "INSPECTION",
            `${inspection.templateName} v${inspection.templateVersion} submitted · ${failed ? "failed" : "passed"}`,
            e.id,
            undefined,
            { inspectionId: inspection.id, answers },
          ),
        });
        if (failed) {
          const wo = await tx.workOrder.upsert({
            where: { inspectionId: inspection.id },
            create: {
              orgId: ctx.orgId,
              equipmentId: e.id,
              inspectionId: inspection.id,
              title: `Failed inspection: ${inspection.templateName}`,
              priority: "HIGH",
            },
            update: {},
          });
          await tx.equipment.updateMany({
            where: { id: e.id, orgId: ctx.orgId, status: "OPERATIONAL" },
            data: { status: "NEEDS_ATTENTION" },
          });
          await tx.activity.create({
            data: event(
              ctx,
              "WORK_ORDER",
              "Maintenance opened from failed inspection",
              e.id,
              wo.id,
            ),
          });
        }
        const schedules = await tx.schedule.findMany({
          where: {
            orgId: ctx.orgId,
            equipmentId: e.id,
            templateId: inspection.templateId,
            active: true,
          },
        });
        for (const s of schedules)
          await tx.schedule.update({
            where: { id: s.id },
            data: {
              nextDueAt: nextOccurrence(new Date(), s.intervalDays, s.timezone),
            },
          });
      }
      return tx.inspection.findUniqueOrThrow({ where: { id: inspection.id } });
    });
  }
  if (action === "workorder.create") {
    requireManager(ctx);
    const e = await equipment(ctx, z.string().parse(input.equipmentId));
    if (e.archivedAt) throw new AppError("Equipment is archived.");
    return db.$transaction(async (tx) => {
      const w = await tx.workOrder.create({
        data: {
          orgId: ctx.orgId,
          equipmentId: e.id,
          title: text.parse(input.title),
        },
      });
      await tx.activity.create({
        data: event(ctx, "WORK_ORDER", `Created ${w.title}`, e.id, w.id),
      });
      return w;
    });
  }
  if (action === "workorder.update" || action === "workorder.comment") {
    return db.$transaction(async (tx) => {
      const w = await tx.workOrder.findFirst({
        where: { id: id(), orgId: ctx.orgId },
      });
      if (!w) throw new AppError("Work order not found.", 404);
      if (ctx.role === "TECHNICIAN" && w.assigneeId !== ctx.userId)
        throw new AppError("This work order must be assigned to you.", 403);
      if (action.endsWith("comment")) {
        const message = z.string().trim().min(1).max(4000).parse(input.message);
        const photoIds = z
          .array(z.string())
          .max(6)
          .parse(input.photoIds ?? []);
        await photos(ctx, photoIds);
        return tx.activity.create({
          data: event(ctx, "COMMENT", message, w.equipmentId, w.id, {
            photoIds,
          }),
        });
      }
      const data = z
        .object({
          status: z.enum([
            "OPEN",
            "IN_PROGRESS",
            "BLOCKED",
            "COMPLETED",
            "CANCELLED",
          ]),
          priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
          assigneeId: z.string().nullable(),
          dueAt: z.string().nullable(),
          completionNotes: z.string().max(4000).default(""),
        })
        .parse(input);
      if (
        ctx.role === "TECHNICIAN" &&
        (data.assigneeId !== w.assigneeId ||
          data.priority !== w.priority ||
          (data.dueAt ? new Date(data.dueAt).toISOString() : null) !==
            (w.dueAt?.toISOString() ?? null) ||
          data.status === "CANCELLED")
      )
        throw new AppError(
          "Only managers can assign, reprioritize, change due dates or cancel.",
          403,
        );
      if (
        data.assigneeId &&
        !(await tx.membership.findUnique({
          where: {
            orgId_userId: { orgId: ctx.orgId, userId: data.assigneeId },
          },
        }))
      )
        throw new AppError("Assignee must belong to this workspace.");
      if (data.status === "COMPLETED" && data.completionNotes.trim().length < 3)
        throw new AppError("Completion notes are required.");
      const dueAt = data.dueAt ? new Date(data.dueAt) : null;
      if (dueAt && !Number.isFinite(dueAt.getTime()))
        throw new AppError("Invalid due date.");
      const updated = await tx.workOrder.update({
        where: { id: w.id, orgId: ctx.orgId },
        data: { ...data, dueAt },
      });
      await tx.activity.create({
        data: event(
          ctx,
          "WORK_ORDER",
          `${w.status} → ${data.status}${data.completionNotes ? " · " + data.completionNotes : ""}`,
          w.equipmentId,
          w.id,
          { before: w, after: updated },
        ),
      });
      return updated;
    });
  }
  if (action === "schedule.save") {
    requireManager(ctx);
    const data = z
      .object({
        equipmentId: text,
        templateId: text,
        recipientId: text,
        intervalDays: z.number().int().min(1).max(3650),
        timezone: text,
        localDue: text,
      })
      .parse(input);
    const e = await equipment(ctx, data.equipmentId);
    if (e.archivedAt) throw new AppError("Equipment is archived.");
    if (
      !(await db.template.findFirst({
        where: { id: data.templateId, orgId: ctx.orgId },
      }))
    )
      throw new AppError("Template not found.", 404);
    if (
      !(await db.membership.findUnique({
        where: { orgId_userId: { orgId: ctx.orgId, userId: data.recipientId } },
      }))
    )
      throw new AppError("Recipient not in workspace.");
    const nextDueAt = localDue(data.localDue, data.timezone);
    return db.schedule.create({
      data: {
        orgId: ctx.orgId,
        equipmentId: e.id,
        templateId: data.templateId,
        recipientId: data.recipientId,
        intervalDays: data.intervalDays,
        timezone: data.timezone,
        nextDueAt,
      },
    });
  }
  if (action === "schedule.toggle") {
    requireManager(ctx);
    const s = await db.schedule.findFirst({
      where: { id: id(), orgId: ctx.orgId },
    });
    if (!s) throw new AppError("Schedule not found.", 404);
    const e = await equipment(ctx, s.equipmentId);
    if (e.archivedAt && !s.active)
      throw new AppError("Restore equipment before enabling a schedule.");
    return db.schedule.update({
      where: { id: s.id },
      data: { active: !s.active },
    });
  }
  if (action === "member.role") {
    requireOwner(ctx);
    const role = z.enum(["OWNER", "MANAGER", "TECHNICIAN"]).parse(input.role);
    return db.$transaction(async (tx) => {
      // Serialize role edits so the last owner cannot be removed concurrently.
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${ctx.orgId} FOR UPDATE`;
      const m = await tx.membership.findFirst({
        where: { id: id(), orgId: ctx.orgId },
      });
      if (!m) throw new AppError("Member not found.", 404);
      if (
        m.role === "OWNER" &&
        role !== "OWNER" &&
        (await tx.membership.count({
          where: { orgId: ctx.orgId, role: "OWNER" },
        })) <= 1
      )
        throw new AppError("Keep at least one owner.");
      return tx.membership.update({ where: { id: m.id }, data: { role } });
    });
  }
  throw new AppError("Unknown action.", 404);
}
