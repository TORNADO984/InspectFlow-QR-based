import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { db } from "../src/lib/db";
import { lookupEquipment, mutate, snapshot } from "../src/lib/service";
import { type Context } from "../src/lib/domain";
import { provision } from "../scripts/accounts";
import { enqueueDue, deliverOne } from "../worker/jobs";
const suffix = randomUUID();
const orgA = `test-a-${suffix}`,
  orgB = `test-b-${suffix}`;
const password = `Test-only-${suffix}!`;
const createdUsers: string[] = [];
async function denied(p: Promise<unknown>, pattern: RegExp) {
  await assert.rejects(p, pattern);
}
async function main() {
  await db.organization.createMany({
    data: [
      { id: orgA, name: "Integration A" },
      { id: orgB, name: "Integration B" },
    ],
  });
  const owner = await provision(
    `owner-${suffix}@test.local`,
    "Test owner",
    password,
    orgA,
    "OWNER",
  );
  createdUsers.push(owner.id);
  const tech = await provision(
    `tech-${suffix}@test.local`,
    "Test tech",
    password,
    orgA,
    "TECHNICIAN",
  );
  createdUsers.push(tech.id);
  const ctx: Context = { orgId: orgA, userId: owner.id, role: "OWNER" };
  const technician: Context = {
    orgId: orgA,
    userId: tech.id,
    role: "TECHNICIAN",
  };
  const other = await db.equipment.create({
    data: {
      orgId: orgB,
      name: "Private asset",
      assetId: "B-1",
      category: "Test",
      location: "B",
    },
  });
  await denied(
    mutate(technician, "equipment.create", {
      name: "Forbidden",
      assetId: "X",
      category: "Test",
      location: "A",
    }),
    /permission/,
  );
  await denied(
    mutate(ctx, "equipment.status", {
      id: other.id,
      status: "OPERATIONAL",
      reason: "Attempt cross tenant",
    }),
    /not found/,
  );
  const e = (await mutate(ctx, "equipment.create", {
    name: "Workflow drill",
    assetId: "FLOW-1",
    category: "Drilling",
    location: "Bay A",
  })) as { id: string };
  const template = (await mutate(ctx, "template.save", {
    name: "Safety",
    items: [
      {
        id: "guard",
        label: "Guard secure",
        type: "CHECK",
        requiredPhoto: true,
      },
    ],
  })) as { id: string };
  assert.deepEqual(await lookupEquipment(technician, { assetId: "FLOW-1" }), {
    id: e.id,
  });
  assert.deepEqual(await lookupEquipment(ctx, { id: e.id }), { id: e.id });
  await denied(lookupEquipment(ctx, { id: other.id }), /not found/);
  await denied(lookupEquipment(ctx, { assetId: "B-1" }), /not found/);
  await denied(lookupEquipment(ctx, { assetId: "" }), /./);
  const i = (await mutate(technician, "inspection.start", {
    equipmentId: e.id,
    templateId: template.id,
  })) as { id: string };
  const attachment = await db.attachment.create({
    data: {
      orgId: orgA,
      ownerId: tech.id,
      filename: "integration-not-on-disk.jpg",
    },
  });
  const foreign = await db.attachment.create({
    data: { orgId: orgB, ownerId: owner.id, filename: "private.jpg" },
  });
  await denied(
    mutate(technician, "inspection.save", {
      id: i.id,
      answers: { guard: { value: "PASS", photoIds: [foreign.id] } },
    }),
    /Photo not found/,
  );
  await denied(
    mutate(technician, "inspection.submit", {
      id: i.id,
      answers: { guard: { value: "FAIL", photoIds: [attachment.id] } },
    }),
    /notes/,
  );
  const answers = {
    guard: {
      value: "FAIL",
      notes: "Guard cracked. Isolate before use.",
      photoIds: [attachment.id],
    },
  };
  await mutate(technician, "inspection.save", { id: i.id, answers });
  await mutate(ctx, "template.save", {
    id: template.id,
    name: "Changed safety",
    items: [{ id: "changed", label: "Different check", type: "CHECK" }],
  });
  const preserved = await db.templateVersion.findUniqueOrThrow({
    where: { templateId_version: { templateId: template.id, version: 1 } },
  });
  assert.equal(preserved.name, "Safety");
  assert.equal((preserved.items as { id: string }[])[0].id, "guard");
  await denied(
    mutate(ctx, "template.save", {
      id: template.id,
      version: 1,
      name: "Stale",
      items: [{ id: "stale", label: "Stale", type: "CHECK" }],
    }),
    /newer version/,
  );
  const publishes = await Promise.allSettled(
    Array.from({ length: 2 }, (_, n) =>
      mutate(ctx, "template.save", {
        id: template.id,
        version: 2,
        name: `Revision ${n}`,
        items: [{ id: "third", label: "Third", type: "CHECK" }],
      }),
    ),
  );
  assert.equal(
    publishes.filter((p) => p.status === "fulfilled").length,
    1,
    "Only one concurrent editor publishes",
  );
  assert.equal(
    await db.templateVersion.count({ where: { templateId: template.id } }),
    3,
  );
  await Promise.all(
    Array.from({ length: 5 }, () =>
      mutate(technician, "inspection.submit", { id: i.id, answers }),
    ),
  );
  assert.equal(
    await db.workOrder.count({ where: { inspectionId: i.id } }),
    1,
    "Concurrent submission creates one work order",
  );
  const submitted = await db.inspection.findUniqueOrThrow({
    where: { id: i.id },
  });
  assert.equal(submitted.templateVersion, 1);
  assert.equal(submitted.templateName, "Safety");
  assert.deepEqual(
    submitted.templateSnapshot,
    preserved.items,
    "Inspection keeps the published order and evidence rules it started with",
  );
  await mutate(technician, "inspection.submit", {
    id: i.id,
    answers: { guard: { value: "PASS" } },
  });
  assert.deepEqual(
    (await db.inspection.findUniqueOrThrow({ where: { id: i.id } })).answers,
    answers,
    "Submitted answers immutable",
  );
  await mutate(technician, "inspection.save", {
    id: i.id,
    answers: { guard: { value: "PASS" } },
  });
  assert.deepEqual(
    (await db.inspection.findUniqueOrThrow({ where: { id: i.id } })).answers,
    answers,
    "Draft-save endpoint cannot rewrite submitted inspections",
  );
  const work = await db.workOrder.findUniqueOrThrow({
    where: { inspectionId: i.id },
  });
  await denied(
    mutate(technician, "workorder.update", {
      id: work.id,
      status: "IN_PROGRESS",
      priority: "HIGH",
      assigneeId: tech.id,
      dueAt: null,
    }),
    /assigned/,
  );
  await mutate(ctx, "workorder.update", {
    id: work.id,
    status: "IN_PROGRESS",
    priority: "HIGH",
    assigneeId: tech.id,
    dueAt: null,
  });
  await denied(
    mutate(technician, "workorder.update", {
      id: work.id,
      status: "COMPLETED",
      priority: "HIGH",
      assigneeId: tech.id,
      dueAt: null,
      completionNotes: "",
    }),
    /Completion notes/,
  );
  await mutate(technician, "workorder.update", {
    id: work.id,
    status: "COMPLETED",
    priority: "HIGH",
    assigneeId: tech.id,
    dueAt: null,
    completionNotes: "Replaced guard and tested safety interlock.",
  });
  assert.equal(
    (await db.equipment.findUniqueOrThrow({ where: { id: e.id } })).status,
    "NEEDS_ATTENTION",
    "Maintenance does not return asset to service",
  );
  await mutate(ctx, "equipment.status", {
    id: e.id,
    status: "OPERATIONAL",
    reason: "Authorized return after safety checks",
  });
  const schedule = await db.schedule.create({
    data: {
      orgId: orgA,
      equipmentId: e.id,
      templateId: template.id,
      intervalDays: 7,
      timezone: "America/New_York",
      nextDueAt: new Date(Date.now() - 60000),
      recipientId: owner.id,
    },
  });
  await Promise.all([
    enqueueDue(new Date(), orgA),
    enqueueDue(new Date(), orgA),
  ]);
  assert.equal(
    await db.reminderJob.count({ where: { scheduleId: schedule.id } }),
    1,
  );
  // Isolate worker jobs from existing development schedules during the queue test.
  let messages = 0;
  const send = async () => {
    messages++;
  };
  await Promise.all([
    deliverOne(send, new Date(), schedule.id),
    deliverOne(send, new Date(), schedule.id),
  ]);
  assert.equal(messages, 1, "Concurrent worker claims send one message");
  const job = await db.reminderJob.findUniqueOrThrow({
    where: {
      scheduleId_dueAt: { scheduleId: schedule.id, dueAt: schedule.nextDueAt },
    },
  });
  assert.equal(job.status, "SENT");
  await enqueueDue(new Date(), orgA);
  assert.equal(
    await db.reminderJob.count({ where: { scheduleId: schedule.id } }),
    1,
    "No duplicate reminder occurrence",
  );
  await db.reminderJob.update({
    where: { id: job.id },
    data: { status: "PENDING", availableAt: new Date(), attempts: 0 },
  });
  await deliverOne(
    async () => {
      throw Error("SMTP temporarily down");
    },
    new Date(),
    schedule.id,
  );
  const retry = await db.reminderJob.findUniqueOrThrow({
    where: { id: job.id },
  });
  assert.equal(retry.status, "PENDING");
  assert.equal(retry.attempts, 1);
  assert(retry.availableAt > new Date());
  const recurring = (await mutate(technician, "inspection.start", {
    equipmentId: e.id,
    templateId: template.id,
  })) as { id: string };
  await mutate(technician, "inspection.submit", {
    id: recurring.id,
    answers: { third: { value: "PASS" } },
  });
  const advanced = await db.schedule.findUniqueOrThrow({
    where: { id: schedule.id },
  });
  assert(
    advanced.nextDueAt.getTime() > Date.now() + 6 * 86_400_000,
    "Completed inspection advances the recurring schedule",
  );
  await deliverOne(
    send,
    new Date(retry.availableAt.getTime() + 1000),
    schedule.id,
  );
  assert.equal(
    (await db.reminderJob.findUniqueOrThrow({ where: { id: job.id } })).status,
    "CANCELLED",
    "Superseded reminder is cancelled",
  );
  await mutate(ctx, "equipment.status", {
    id: e.id,
    status: "ARCHIVED",
    reason: "End of equipment life",
  });
  assert.equal(await db.inspection.count({ where: { equipmentId: e.id } }), 2);
  assert.equal(await db.workOrder.count({ where: { equipmentId: e.id } }), 1);
  assert.equal(
    (await db.schedule.findUniqueOrThrow({ where: { id: schedule.id } }))
      .active,
    false,
  );
  const data = await snapshot(ctx);
  assert(!data.equipment.some((e) => e.orgId === orgB));
  assert(data.activity.some((a) => a.workOrderId === work.id));
  console.log(
    `PASS database workflow, frozen versions, concurrent duplicate prevention, role checks, tenant isolation, private attachment references, maintenance safety, scheduling/dedup/retry, archive history (${messages} queued message(s) processed).`,
  );
  if (process.env.TEST_BASE_URL) {
    const base = process.env.TEST_BASE_URL;
    const login = await fetch(`${base}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ email: owner.email, password }),
    });
    assert.equal(login.status, 200, await login.text());
    const cookie = login.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    assert(cookie);
    const headers = { Cookie: cookie, "x-org-id": orgA, Origin: base };
    for (const query of [`equipmentId=${e.id}`, "assetId=FLOW-1"]) {
      const found = await fetch(`${base}/api/app?${query}`, { headers });
      assert.equal(found.status, 200);
      assert.deepEqual(await found.json(), { id: e.id });
      assert.equal((await fetch(`${base}/api/app?${query}`)).status, 401);
    }
    assert.equal(
      (await fetch(`${base}/api/app?equipmentId=${other.id}`, { headers }))
        .status,
      404,
    );
    assert.equal(
      (await fetch(`${base}/api/app?assetId=B-1`, { headers })).status,
      404,
    );
    assert.equal(
      (
        await fetch(`${base}/api/app?assetId=FLOW-1`, {
          headers: { ...headers, "x-org-id": orgB },
        })
      ).status,
      403,
    );
    assert.equal((await fetch(`${base}/api/app`, { headers })).status, 200);
    assert.equal(
      (
        await fetch(`${base}/api/app`, {
          headers: { ...headers, "x-org-id": orgB },
        })
      ).status,
      403,
    );
    assert.equal(
      (await fetch(`${base}/api/reports/${other.id}`, { headers })).status,
      404,
    );
    assert.equal(
      (await fetch(`${base}/api/uploads/${foreign.id}`, { headers })).status,
      404,
    );
    const csv = await fetch(`${base}/api/reports/${e.id}`, { headers });
    assert.equal(csv.status, 200);
    const contents = await csv.text();
    assert(contents.includes("Guard cracked"));
    assert(contents.includes("Replaced guard"));
    assert(contents.includes("ARCHIVED"));
    const form = new FormData();
    form.set("file", new File(["<svg/>"], "fake.jpg", { type: "image/jpeg" }));
    assert.equal(
      (
        await fetch(`${base}/api/uploads`, {
          method: "POST",
          headers,
          body: form,
        })
      ).status,
      400,
    );
    const image = await sharp({
      create: { width: 10, height: 10, channels: 3, background: "teal" },
    })
      .png()
      .toBuffer();
    const good = new FormData();
    good.set(
      "file",
      new File([new Uint8Array(image)], "test.png", { type: "image/png" }),
    );
    const uploaded = await fetch(`${base}/api/uploads`, {
      method: "POST",
      headers,
      body: good,
    });
    assert.equal(uploaded.status, 200, await uploaded.clone().text());
    const photo = await uploaded.json();
    assert.equal(
      (await fetch(`${base}/api/uploads/${photo.id}`, { headers })).status,
      200,
    );
    assert.equal((await fetch(`${base}/api/uploads/${photo.id}`)).status, 401);
    async function api(action: string, data: unknown) {
      const r = await fetch(`${base}/api/app`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ action, data }),
      });
      const result = await r.json();
      assert.equal(r.status, 200, JSON.stringify(result));
      return result;
    }
    const httpEquipment = await api("equipment.create", {
      name: "HTTP test asset",
      assetId: "HTTP-1",
      category: "Test",
      location: "Test bay",
      photoId: photo.id,
    });
    const httpTemplate = await api("template.save", {
      name: "HTTP evidence check",
      items: [
        {
          id: "condition",
          label: "Guard condition",
          type: "CHECK",
          requiredPhoto: true,
        },
      ],
    });
    const httpInspection = await api("inspection.start", {
      equipmentId: httpEquipment.id,
      templateId: httpTemplate.id,
    });
    const httpAnswers = {
      condition: {
        value: "FAIL",
        notes: "HTTP test: cracked guard",
        photoIds: [photo.id],
      },
    };
    await api("inspection.save", {
      id: httpInspection.id,
      answers: httpAnswers,
    });
    await api("inspection.submit", {
      id: httpInspection.id,
      answers: httpAnswers,
    });
    await api("inspection.submit", {
      id: httpInspection.id,
      answers: httpAnswers,
    });
    const linked = await db.workOrder.findMany({
      where: { inspectionId: httpInspection.id, orgId: orgA },
    });
    assert.equal(linked.length, 1);
    await api("workorder.update", {
      id: linked[0].id,
      status: "IN_PROGRESS",
      priority: "HIGH",
      assigneeId: owner.id,
      dueAt: null,
    });
    await api("workorder.comment", {
      id: linked[0].id,
      message: "HTTP test evidence reviewed",
      photoIds: [photo.id],
    });
    await api("workorder.update", {
      id: linked[0].id,
      status: "COMPLETED",
      priority: "HIGH",
      assigneeId: owner.id,
      dueAt: null,
      completionNotes: "HTTP test: guard replaced and interlock checked",
    });
    assert.equal(
      (
        await db.equipment.findUniqueOrThrow({
          where: { id: httpEquipment.id },
        })
      ).status,
      "NEEDS_ATTENTION",
    );
    const fullReport = await fetch(`${base}/api/reports/${httpEquipment.id}`, {
      headers,
    });
    assert.equal(fullReport.status, 200);
    const fullCsv = await fullReport.text();
    assert(fullCsv.includes("HTTP test: cracked guard"));
    assert(fullCsv.includes("guard replaced and interlock checked"));
    assert(fullCsv.includes(photo.id));
    console.log(
      "PASS full HTTP equipment → real photo upload → inspection draft → failed submission → one assigned/resolved work order → CSV report.",
    );
    assert.equal(
      (
        await fetch(`${base}/api/app`, {
          method: "POST",
          headers: {
            ...headers,
            Origin: "https://evil.example",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ action: "equipment.create", data: {} }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${base}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: base },
          body: JSON.stringify({
            email: `no-${suffix}@test.local`,
            password,
            name: "No registration",
          }),
        })
      ).status,
      400,
    );
    console.log(
      "PASS HTTP sign-in, workspace isolation, private attachment download, content validation, CSRF, closed registration, and CSV report containing inspection + maintenance history.",
    );
  }
}
async function cleanup() {
  const orgId = { in: [orgA, orgB] };
  await db.reminderJob.deleteMany({ where: { schedule: { orgId } } });
  await db.schedule.deleteMany({ where: { orgId } });
  await db.activity.deleteMany({ where: { orgId } });
  await db.workOrder.deleteMany({ where: { orgId } });
  await db.inspection.deleteMany({ where: { orgId } });
  const attachments = await db.attachment.findMany({ where: { orgId } });
  const { unlink } = await import("node:fs/promises");
  const path = await import("node:path");
  for (const attachment of attachments) {
    if (!/^[a-f0-9-]+\.jpg$/.test(attachment.filename)) continue;
    await unlink(
      path.join(
        path.resolve(process.env.UPLOAD_DIR ?? "storage"),
        attachment.filename,
      ),
    ).catch(() => {});
  }
  await db.attachment.deleteMany({ where: { orgId } });
  await db.template.deleteMany({ where: { orgId } });
  await db.equipment.deleteMany({ where: { orgId } });
  await db.membership.deleteMany({ where: { orgId } });
  await db.organization.deleteMany({ where: { id: orgId } });
  await db.user.deleteMany({ where: { id: { in: createdUsers } } });
}
void main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
    await db.$disconnect();
  });
