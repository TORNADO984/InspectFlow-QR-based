import { z } from "zod";
import { DateTime } from "luxon";
export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export type Context = {
  orgId: string;
  userId: string;
  role: "OWNER" | "MANAGER" | "TECHNICIAN";
};
export function requireManager(ctx: Context) {
  if (ctx.role === "TECHNICIAN")
    throw new AppError("Manager or owner permission required.", 403);
}
export function requireOwner(ctx: Context) {
  if (ctx.role !== "OWNER")
    throw new AppError("Owner permission required.", 403);
}
export function assertOrg(record: { orgId: string } | null, ctx: Context) {
  if (!record || record.orgId !== ctx.orgId)
    throw new AppError("Record not found.", 404);
}
export const itemSchema = z
  .object({
    id: z.string().min(1).max(80),
    label: z.string().min(1).max(200),
    type: z.enum(["CHECK", "NUMBER"]),
    requiredNotes: z.boolean().default(false),
    requiredPhoto: z.boolean().default(false),
    min: z.number().optional(),
    max: z.number().optional(),
    unit: z.string().max(30).default(""),
  })
  .refine(
    (i) => i.min === undefined || i.max === undefined || i.min <= i.max,
    "Minimum must not exceed maximum",
  );
export const itemsSchema = z
  .array(itemSchema)
  .min(1)
  .max(100)
  .refine(
    (items) => new Set(items.map((i) => i.id)).size === items.length,
    "Item IDs must be unique",
  );
export type TemplateItem = z.infer<typeof itemSchema>;
export const answerSchema = z.object({
  value: z.union([
    z.enum(["PASS", "FAIL", "NA"]),
    z.number().finite(),
    z.literal(""),
  ]),
  notes: z.string().max(4000).default(""),
  photoIds: z.array(z.string().min(1)).max(6).default([]),
});
export const answersSchema = z.record(z.string(), answerSchema);
export type Answers = z.infer<typeof answersSchema>;
export function validateInspection(items: TemplateItem[], answers: Answers) {
  let failed = false;
  if (Object.keys(answers).some((id) => !items.some((i) => i.id === id)))
    throw new AppError("Unknown inspection item.");
  for (const item of items) {
    const a = answers[item.id];
    if (!a || a.value === "")
      throw new AppError(`${item.label}: an answer is required.`);
    if (
      item.type === "CHECK" &&
      !["PASS", "FAIL", "NA"].includes(String(a.value))
    )
      throw new AppError(`${item.label}: choose pass, fail or not applicable.`);
    if (item.type === "NUMBER" && typeof a.value !== "number")
      throw new AppError(`${item.label}: enter a numeric reading.`);
    const bad =
      a.value === "FAIL" ||
      (typeof a.value === "number" &&
        ((item.min !== undefined && a.value < item.min) ||
          (item.max !== undefined && a.value > item.max)));
    if ((item.requiredNotes || bad) && !a.notes.trim())
      throw new AppError(
        `${item.label}: notes are required${bad ? " for failed checks" : ""}.`,
      );
    if (item.requiredPhoto && !a.photoIds.length)
      throw new AppError(`${item.label}: a photo is required.`);
    failed ||= bad;
  }
  return { failed };
}
export function nextOccurrence(
  from: Date,
  intervalDays: number,
  timezone: string,
) {
  const local = DateTime.fromJSDate(from, { zone: timezone });
  if (
    !local.isValid ||
    !Number.isInteger(intervalDays) ||
    intervalDays < 1 ||
    intervalDays > 3650
  )
    throw new AppError("Invalid timezone or interval.");
  return local.plus({ days: intervalDays }).toUTC().toJSDate();
}
export function localDue(local: string, timezone: string) {
  const d = DateTime.fromISO(local, { zone: timezone });
  if (
    !d.isValid ||
    !local.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/) ||
    d.toFormat("yyyy-MM-dd'T'HH:mm") !== local
  )
    throw new AppError("Enter a valid local due date and timezone.");
  if (d.getPossibleOffsets().length > 1)
    throw new AppError(
      "This local time occurs twice due to daylight saving. Choose an unambiguous time.",
    );
  return d.toUTC().toJSDate();
}
export function csvCell(value: unknown) {
  return (
    '"' +
    String(value ?? "")
      .replace(/^[=+@\-\t\r]/, "'$&")
      .replaceAll('"', '""') +
    '"'
  );
}
