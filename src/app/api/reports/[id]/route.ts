import { NextRequest } from "next/server";
import { getContext } from "@/lib/context";
import { db } from "@/lib/db";
import {
  AppError,
  csvCell,
  type TemplateItem,
  type Answers,
} from "@/lib/domain";
import { failure } from "@/lib/http";
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await getContext(req.headers);
    const { id } = await params;
    const e = await db.equipment.findFirst({ where: { id, orgId: ctx.orgId } });
    if (!e) throw new AppError("Equipment not found.", 404);
    const [inspections, orders, activities] = await Promise.all([
      db.inspection.findMany({
        where: { equipmentId: id, orgId: ctx.orgId },
        orderBy: { createdAt: "asc" },
      }),
      db.workOrder.findMany({
        where: { equipmentId: id, orgId: ctx.orgId },
        orderBy: { createdAt: "asc" },
      }),
      db.activity.findMany({
        where: { equipmentId: id, orgId: ctx.orgId },
        orderBy: { createdAt: "asc" },
      }),
    ]);
    const rows: unknown[][] = [
      [
        "type",
        "asset ID",
        "equipment",
        "date UTC",
        "record ID",
        "title / check",
        "status / answer",
        "notes / change details",
        "template version",
        "actor / assignee",
        "priority",
        "due UTC",
        "photo IDs",
      ],
      [
        "EQUIPMENT",
        e.assetId,
        e.name,
        e.createdAt.toISOString(),
        e.id,
        e.category,
        e.status,
        e.notes,
        "",
        "",
        "",
        "",
        e.photoId ?? "",
      ],
    ];
    for (const i of inspections) {
      rows.push([
        "INSPECTION",
        e.assetId,
        e.name,
        i.submittedAt?.toISOString() ?? i.createdAt.toISOString(),
        i.id,
        i.templateName,
        i.status === "DRAFT" ? "DRAFT" : i.failed ? "FAIL" : "PASS",
        "",
        i.templateVersion,
        i.inspectorId,
      ]);
      for (const item of i.templateSnapshot as unknown as TemplateItem[]) {
        const a = (i.answers as Answers)[item.id];
        rows.push([
          "ANSWER",
          e.assetId,
          e.name,
          i.submittedAt?.toISOString(),
          i.id,
          item.label,
          a?.value,
          a?.notes,
          i.templateVersion,
          i.inspectorId,
          "",
          "",
          a?.photoIds.join(";"),
        ]);
      }
    }
    for (const w of orders)
      rows.push([
        "WORK_ORDER",
        e.assetId,
        e.name,
        w.updatedAt.toISOString(),
        w.id,
        w.title,
        w.status,
        w.completionNotes,
        "",
        w.assigneeId,
        w.priority,
        w.dueAt?.toISOString(),
      ]);
    for (const a of activities)
      rows.push([
        "ACTIVITY",
        e.assetId,
        e.name,
        a.createdAt.toISOString(),
        a.id,
        a.kind,
        "",
        `${a.message}${a.detail ? " " + JSON.stringify(a.detail) : ""}`,
        "",
        a.actorId,
      ]);
    return new Response(
      "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n"),
      {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="equipment-history.csv"',
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  } catch (e) {
    return failure(e);
  }
}
