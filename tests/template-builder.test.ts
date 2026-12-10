import { expect, it } from "vitest";
import { moveItem } from "../src/lib/template-builder";
import {
  itemsSchema,
  validateInspection,
  answersSchema,
} from "../src/lib/domain";
it("reorders stable item identities without mutating published input or losing evidence settings", () => {
  const published = itemsSchema.parse([
    { id: "a", label: "Guard", type: "CHECK", requiredPhoto: true },
    {
      id: "b",
      label: "Pressure",
      type: "NUMBER",
      requiredNotes: true,
      min: 1,
      max: 10,
      unit: "bar",
    },
  ]);
  const reordered = moveItem(published, 1, 0);
  expect(reordered.map((x) => x.id)).toEqual(["b", "a"]);
  expect(published.map((x) => x.id)).toEqual(["a", "b"]);
  expect(reordered[0]).toEqual(published[1]);
  expect(() =>
    validateInspection(
      reordered,
      answersSchema.parse({
        a: { value: "PASS", photoIds: ["photo"] },
        b: { value: 5 },
      }),
    ),
  ).toThrow("notes");
  expect(
    validateInspection(
      reordered,
      answersSchema.parse({
        a: { value: "PASS", photoIds: ["photo"] },
        b: { value: 5, notes: "Gauge checked" },
      }),
    ).failed,
  ).toBe(false);
  expect(moveItem(published, 0, -1)).toEqual(published);
  expect(moveItem(published, 1, 2)).toEqual(published);
});
