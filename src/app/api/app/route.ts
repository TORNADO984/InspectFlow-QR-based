import { NextRequest, NextResponse } from "next/server";
import { getContext } from "@/lib/context";
import { lookupEquipment, mutate, snapshot } from "@/lib/service";
import { AppError } from "@/lib/domain";
import { failure } from "@/lib/http";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    const ctx = await getContext(req.headers);
    const query = req.nextUrl.searchParams;
    const result =
      query.has("equipmentId") || query.has("assetId")
        ? await lookupEquipment(
            ctx,
            query.has("equipmentId")
              ? { id: query.get("equipmentId") }
              : { assetId: query.get("assetId") },
          )
        : await snapshot(ctx);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: NextRequest) {
  try {
    if (
      req.headers.get("origin") !==
      new URL(process.env.APP_URL ?? req.url).origin
    )
      throw new AppError("Invalid request origin.", 403);
    if (Number(req.headers.get("content-length") ?? 0) > 1_000_000)
      throw new AppError("Request too large.", 413);
    const ctx = await getContext(req.headers);
    const { action, data } = await req.json();
    return NextResponse.json(await mutate(ctx, action, data));
  } catch (e) {
    return failure(e);
  }
}
