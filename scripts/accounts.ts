import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { db } from "../src/lib/db";
import type { Role } from "@prisma/client";
export async function provision(
  email: string,
  name: string,
  password: string,
  orgId: string,
  role: Role,
) {
  if (password.length < 12)
    throw Error("Use a password of at least 12 characters.");
  const normalized = email.trim().toLowerCase();
  return db.$transaction(async (tx) => {
    let user = await tx.user.findUnique({ where: { email: normalized } });
    if (!user) {
      user = await tx.user.create({
        data: {
          id: randomUUID(),
          email: normalized,
          name,
          emailVerified: true,
        },
      });
      await tx.account.create({
        data: {
          id: randomUUID(),
          userId: user.id,
          accountId: user.id,
          providerId: "credential",
          password: await hashPassword(password),
        },
      });
    }
    await tx.membership.upsert({
      where: { orgId_userId: { orgId, userId: user.id } },
      create: { orgId, userId: user.id, role },
      update: {},
    });
    return user;
  });
}
