import { describe, expect, it } from "vitest";
import { getExportDialogOptions, getExportFileName } from "./usage-dashboard";

const dates = { startDate: "2026-07-01", endDate: "2026-07-10" };

describe("export filenames", () => {
  it.each([
    ["xlsx", "xlsx"],
    ["markdown", "md"],
  ] as const)("suggests a Windows-safe filename for custom %s exports", (format, extension) => {
    const filename = getExportFileName("custom:2026-07-01_2026-07-10", dates, format);

    expect(getExportDialogOptions(format, filename).defaultPath)
      .toBe(`codex-usage-custom-2026-07-01_to_2026-07-10.${extension}`);
  });

  it("keeps the existing format for preset ranges", () => {
    expect(getExportFileName("7d", dates, "xlsx"))
      .toBe("codex-usage-7d-2026-07-01_to_2026-07-10.xlsx");
  });
});
