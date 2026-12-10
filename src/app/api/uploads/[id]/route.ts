import { NextRequest } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getContext } from "@/lib/context";
import { db } from "@/lib/db";
import { AppError } from "@/lib/domain";
import { failure } from "@/lib/http";
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await getContext(req.headers);
    const { id } = await params;
    const photo = await db.attachment.findFirst({
      where: { id, orgId: ctx.orgId },
    });
    if (!photo) throw new AppError("Photo not found.", 404);
    const bytes = await readFile(
      path.join(
        path.resolve(process.env.UPLOAD_DIR ?? "storage"),
        photo.filename,
      ),
    );
    return new Response(bytes, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": 'inline; filename="inspection-photo.jpg"',
      },
    });
  } catch (e) {
    return failure(e);
  }
}
