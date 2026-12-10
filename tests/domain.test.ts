import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  requireManager,
  requireOwner,
  assertOrg,
  validateInspection,
  itemsSchema,
  answersSchema,
  nextOccurrence,
  localDue,
  csvCell,
  type Context,
} from "../src/lib/domain";
import { sanitizeImage, MAX_UPLOAD } from "../src/lib/uploads";
const tech: Context = { orgId: "one", userId: "tech", role: "TECHNICIAN" };
const manager: Context = { ...tech, role: "MANAGER" };
const check = itemsSchema.parse([
  {
    id: "guard",
    label: "Guard",
    type: "CHECK",
    requiredNotes: false,
    requiredPhoto: false,
  },
]);
describe("server permission rules", () => {
  it("denies technicians management access", () =>
    expect(() => requireManager(tech)).toThrow("permission"));
  it("permits managers and owners", () => {
    expect(() => requireManager(manager)).not.toThrow();
    expect(() => requireOwner({ ...tech, role: "OWNER" })).not.toThrow();
  });
  it("restricts role administration to owners", () =>
    expect(() => requireOwner(manager)).toThrow("Owner"));
  it("hides other organizations and absent records", () => {
    expect(() => assertOrg({ orgId: "two" }, tech)).toThrow("not found");
    expect(() => assertOrg(null, tech)).toThrow("not found");
  });
});
describe("inspection validation", () => {
  it("requires all answers", () =>
    expect(() => validateInspection(check, {})).toThrow("answer is required"));
  it("accepts pass and NA", () => {
    for (const value of ["PASS", "NA"])
      expect(
        validateInspection(check, answersSchema.parse({ guard: { value } }))
          .failed,
      ).toBe(false);
  });
  it("requires failure notes", () =>
    expect(() =>
      validateInspection(
        check,
        answersSchema.parse({ guard: { value: "FAIL" } }),
      ),
    ).toThrow("notes are required"));
  it("flags failure with evidence notes", () =>
    expect(
      validateInspection(
        check,
        answersSchema.parse({
          guard: { value: "FAIL", notes: "Guard cracked" },
        }),
      ).failed,
    ).toBe(true));
  it("rejects the wrong answer type and extra IDs", () => {
    expect(() =>
      validateInspection(check, answersSchema.parse({ guard: { value: 42 } })),
    ).toThrow("choose");
    expect(() =>
      validateInspection(
        check,
        answersSchema.parse({
          guard: { value: "PASS" },
          extra: { value: "PASS" },
        }),
      ),
    ).toThrow("Unknown");
  });
  it("requires configured notes and photos", () => {
    const items = itemsSchema.parse([
      {
        id: "guard",
        label: "Guard",
        type: "CHECK",
        requiredPhoto: true,
        requiredNotes: true,
      },
    ]);
    expect(() =>
      validateInspection(
        items,
        answersSchema.parse({ guard: { value: "PASS" } }),
      ),
    ).toThrow("notes");
    expect(() =>
      validateInspection(
        items,
        answersSchema.parse({ guard: { value: "PASS", notes: "OK" } }),
      ),
    ).toThrow("photo");
    expect(
      validateInspection(
        items,
        answersSchema.parse({
          guard: { value: "PASS", notes: "OK", photoIds: ["p"] },
        }),
      ).failed,
    ).toBe(false);
  });
  it("uses numeric limits to fail readings", () => {
    const items = itemsSchema.parse([
      { id: "temp", label: "Temperature", type: "NUMBER", min: 0, max: 80 },
    ]);
    expect(
      validateInspection(
        items,
        answersSchema.parse({ temp: { value: 81, notes: "Too hot" } }),
      ).failed,
    ).toBe(true);
    expect(
      validateInspection(items, answersSchema.parse({ temp: { value: 80 } }))
        .failed,
    ).toBe(false);
    expect(() =>
      validateInspection(items, answersSchema.parse({ temp: { value: "NA" } })),
    ).toThrow("numeric");
  });
  it("rejects invalid limits, duplicate item IDs and nonfinite readings", () => {
    expect(() =>
      itemsSchema.parse([
        { id: "x", label: "X", type: "NUMBER", min: 10, max: 1 },
      ]),
    ).toThrow();
    expect(() => itemsSchema.parse([...check, ...check])).toThrow();
    expect(() => answersSchema.parse({ x: { value: Infinity } })).toThrow();
  });
});
describe("local calendar scheduling", () => {
  it("rejects nonexistent or ambiguous daylight-saving wall times", () => {
    expect(() => localDue("2026-03-08T02:30", "America/New_York")).toThrow(
      "valid local",
    );
    expect(() => localDue("2026-11-01T01:30", "America/New_York")).toThrow(
      "occurs twice",
    );
  });
  it("preserves wall clock across a DST shift", () => {
    const from = localDue("2026-03-07T09:00", "America/New_York");
    expect(from.toISOString()).toBe("2026-03-07T14:00:00.000Z");
    expect(nextOccurrence(from, 1, "America/New_York").toISOString()).toBe(
      "2026-03-08T13:00:00.000Z",
    );
  });
  it("rejects invalid timezones, dates and intervals", () => {
    expect(() => localDue("bad", "Africa/Casablanca")).toThrow();
    expect(() => localDue("2026-01-01T09:00", "Nowhere/Bad")).toThrow();
    expect(() => nextOccurrence(new Date(), 0, "UTC")).toThrow();
  });
});
describe("private image validation", () => {
  it("rejects empty, oversized, SVG and disguised text", async () => {
    for (const input of [
      Buffer.alloc(0),
      Buffer.alloc(MAX_UPLOAD + 1),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      Buffer.from("fake jpeg"),
    ])
      await expect(sanitizeImage(input)).rejects.toThrow();
  });
  it("decodes and re-encodes with metadata removed", async () => {
    const input = await sharp({
      create: { width: 20, height: 20, channels: 3, background: "teal" },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const result = await sanitizeImage(input);
    const info = await sharp(result).metadata();
    expect(info.format).toBe("jpeg");
    expect(info.exif).toBeUndefined();
    expect(info.orientation).toBeUndefined();
  });
  it("rejects decompression bombs by pixel count", async () => {
    const input = await sharp({
      create: { width: 5000, height: 5000, channels: 3, background: "white" },
    })
      .png()
      .toBuffer();
    await expect(sanitizeImage(input)).rejects.toThrow("24 megapixels");
  });
});
it("CSV escapes formulas and quote injection", () => {
  expect(csvCell('=HYPERLINK("evil")')).toBe('"\'=HYPERLINK(""evil"")"');
  expect(csvCell("hello,world")).toBe('"hello,world"');
});
