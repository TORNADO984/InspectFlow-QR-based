import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getContext } from "@/lib/context";
import { AppError } from "@/lib/domain";
import { sanitizeImage, MAX_UPLOAD } from "@/lib/uploads";
import { db } from "@/lib/db";
import { failure } from "@/lib/http";
export async function POST(req: NextRequest) {
  try {
    if (
      req.headers.get("origin") !==
      new URL(process.env.APP_URL ?? req.url).origin
    )
      throw new AppError("Invalid request origin.", 403);
    const ctx = await getContext(req.headers);
    if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD + 10000)
      throw new AppError("Image exceeds 8 MB.", 413);
    // Bound the actual streamed body too, even when Content-Length is absent or false.
    const reader = req.body?.getReader();
    if (!reader) throw new AppError("Missing file.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_UPLOAD + 10000) {
        await reader.cancel();
        throw new AppError("Image exceeds 8 MB.", 413);
      }
      chunks.push(value);
    }
    const body = Buffer.concat(chunks);
    const form = await new Response(body, {
      headers: { "Content-Type": req.headers.get("content-type") ?? "" },
    }).formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("Choose an image.");
    const bytes = await sanitizeImage(Buffer.from(await file.arrayBuffer()));
    const filename = `${randomUUID()}.jpg`;
    const directory = path.resolve(process.env.UPLOAD_DIR ?? "storage");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, filename), bytes, { flag: "wx" });
    const attachment = await db.attachment.create({
      data: { orgId: ctx.orgId, ownerId: ctx.userId, filename },
    });
    return NextResponse.json({ id: attachment.id });
  } catch (e) {
    return failure(e);
  }
}
