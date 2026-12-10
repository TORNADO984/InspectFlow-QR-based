import "dotenv/config";
import { db } from "../src/lib/db";
import { provision } from "../scripts/accounts";
async function main() {
  if (process.env.NODE_ENV === "production")
    throw Error("Development seed is disabled in production.");
  const password = process.env.SEED_PASSWORD;
  if (!password || password.length < 12)
    throw Error("Set SEED_PASSWORD (12+ characters) in .env.");
  const org = await db.organization.upsert({
    where: { id: "development-workshop" },
    create: {
      id: "development-workshop",
      name: "Atlas Workshop",
      timezone: "Africa/Casablanca",
    },
    update: {},
  });
  const owner = await provision(
    "owner@inspectflow.local",
    "Sam Taylor",
    password,
    org.id,
    "OWNER",
  );
  await provision(
    "manager@inspectflow.local",
    "Alex Morgan",
    password,
    org.id,
    "MANAGER",
  );
  await provision(
    "tech@inspectflow.local",
    "Jordan Lee",
    password,
    org.id,
    "TECHNICIAN",
  );
  const template = await db.template.upsert({
    where: { id: "dev-safety-template" },
    create: {
      id: "dev-safety-template",
      orgId: org.id,
      name: "Workshop safety check",
      items: [
        {
          id: "guards",
          label: "Safety guards secure and intact",
          type: "CHECK",
          requiredNotes: false,
          requiredPhoto: false,
          unit: "",
        },
        {
          id: "cables",
          label: "Cables and connections in good condition",
          type: "CHECK",
          requiredNotes: false,
          requiredPhoto: false,
          unit: "",
        },
        {
          id: "temperature",
          label: "Operating temperature",
          type: "NUMBER",
          min: 0,
          max: 80,
          unit: "°C",
          requiredNotes: false,
          requiredPhoto: false,
        },
      ],
    },
    update: {},
  });
  await db.templateVersion.upsert({
    where: {
      templateId_version: {
        templateId: template.id,
        version: template.version,
      },
    },
    create: {
      templateId: template.id,
      version: template.version,
      name: template.name,
      items: template.items!,
    },
    update: {},
  });
  for (const [assetId, name, category, location, status] of [
    ["EQ-001", "Pillar drill", "Drilling", "Bay 01", "OPERATIONAL"],
    ["EQ-002", "Air compressor", "Pneumatics", "Utility room", "OPERATIONAL"],
    ["EQ-003", "Bench grinder", "Grinding", "Bay 02", "OUT_OF_SERVICE"],
    ["EQ-004", "Hydraulic press", "Pressing", "Bay 03", "OPERATIONAL"],
  ]) {
    const equipment = await db.equipment.upsert({
      where: { orgId_assetId: { orgId: org.id, assetId } },
      create: {
        orgId: org.id,
        assetId,
        name,
        category,
        location,
        status,
        serialNumber: `ATL-${assetId}-2024`,
        notes: "Fictional equipment created by the explicit development seed.",
      },
      update: {},
    });
    if (assetId === "EQ-001")
      await db.schedule.upsert({
        where: { id: "dev-weekly-schedule" },
        create: {
          id: "dev-weekly-schedule",
          orgId: org.id,
          equipmentId: equipment.id,
          templateId: template.id,
          recipientId: owner.id,
          intervalDays: 7,
          timezone: org.timezone,
          nextDueAt: new Date(Date.now() - 86_400_000),
        },
        update: {},
      });
  }
  await db.activity.upsert({
    where: { id: "dev-seed-event" },
    create: {
      id: "dev-seed-event",
      orgId: org.id,
      actorId: owner.id,
      kind: "SETUP",
      message:
        "Development workshop initialized. Start with an equipment inspection.",
    },
    update: {},
  });
  console.log(
    "Development seed ready. Accounts: owner@inspectflow.local / manager@inspectflow.local / tech@inspectflow.local. Password: SEED_PASSWORD from your .env.",
  );
}
void main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
