// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TemplateForm } from "../src/components/workspace";
import type { ComponentProps } from "react";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
afterEach(cleanup);
it("previews reordered evidence settings and publishes a new revision without changing the source", () => {
  const initial: NonNullable<ComponentProps<typeof TemplateForm>["initial"]> = {
    id: "template",
    orgId: "org",
    name: "Safety",
    version: 3,
    createdAt: new Date().toISOString(),
    versions: [],
    items: [
      {
        id: "guard",
        label: "Check guard",
        type: "CHECK",
        requiredNotes: false,
        requiredPhoto: false,
        unit: "",
      },
      {
        id: "pressure",
        label: "Pressure",
        type: "NUMBER",
        requiredNotes: true,
        requiredPhoto: true,
        min: 0,
        max: 5,
        unit: "bar",
      },
    ],
  };
  const onSave = vi.fn().mockResolvedValue({ id: "template" });
  render(<TemplateForm initial={initial} busy={false} onSave={onSave} />);
  fireEvent.click(screen.getByRole("button", { name: "Move check 2 up" }));
  fireEvent.click(screen.getByRole("button", { name: "Mobile preview" }));
  const preview = screen.getByLabelText("Mobile inspection preview");
  expect(preview.textContent).toContain("1. Pressure");
  expect(preview.textContent).toContain("Photo: Required for every answer");
  expect(preview.textContent).toContain("Acceptable range: 0 – 5");
  expect(
    screen
      .getByRole("button", { name: "Move check 1 up" })
      .hasAttribute("disabled"),
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Publish new version" }));
  expect(onSave).toHaveBeenCalledWith({
    id: "template",
    version: 3,
    name: "Safety",
    items: [...(initial.items as unknown[])].reverse(),
  });
  expect((initial.items as { id: string }[]).map((item) => item.id)).toEqual([
    "guard",
    "pressure",
  ]);
});
