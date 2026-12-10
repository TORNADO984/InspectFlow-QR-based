import "dotenv/config";
import { z } from "zod";
import { db } from "../src/lib/db";
import { provision } from "./accounts";
async function main() {
  const [email, name, workspace, role = "OWNER"] = process.argv.slice(2);
  const valid = z
    .object({
      email: z.email(),
      name: z.string().min(1),
      workspace: z.string().min(1),
      role: z.enum(["OWNER", "MANAGER", "TECHNICIAN"]),
      password: z.string().min(12),
    })
    .parse({
      email,
      name,
      workspace,
      role,
      password: process.env.ACCOUNT_PASSWORD,
    });
  let org = await db.organization.findFirst({
    where: { name: valid.workspace },
  });
  if (!org)
    org = await db.organization.create({
      data: {
        name: valid.workspace,
        timezone: process.env.WORKSPACE_TIMEZONE ?? "Africa/Casablanca",
      },
    });
  await provision(valid.email, valid.name, valid.password, org.id, valid.role);
  console.log(
    `Account provisioned for ${valid.email} in ${org.name}. Existing passwords and roles are not overwritten.`,
  );
}
void main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
