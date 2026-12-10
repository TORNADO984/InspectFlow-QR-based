import { auth } from "./auth";
import { db } from "./db";
import { AppError, type Context } from "./domain";
export async function getContext(headers: Headers): Promise<Context> {
  const session = await auth.api.getSession({ headers });
  if (!session) throw new AppError("Please sign in.", 401);
  const cookie = headers
    .get("cookie")
    ?.split(";")
    .find((c) => c.trim().startsWith("inspectflow-org="))
    ?.trim()
    .slice("inspectflow-org=".length);
  const orgId =
    headers.get("x-org-id") || (cookie ? decodeURIComponent(cookie) : null);
  const member = await db.membership.findFirst({
    where: { userId: session.user.id, ...(orgId ? { orgId } : {}) },
    orderBy: { id: "asc" },
  });
  if (!member) throw new AppError("Workspace access denied.", 403);
  return { orgId: member.orgId, userId: session.user.id, role: member.role };
}
