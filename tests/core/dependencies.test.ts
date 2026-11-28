import { expect, it } from "vitest";
import ExcelJS from "exceljs";

it("round-trips ExcelJS extended formatting with the patched UUID dependency", async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Compatibility");
  sheet.getCell("A1").value = 42;
  sheet.addConditionalFormatting({
    ref: "A1:A3",
    rules: [
      {
        type: "iconSet",
        priority: 1,
        iconSet: "3Stars",
        cfvo: [
          { type: "percent", value: 0 },
          { type: "percent", value: 33 },
          { type: "percent", value: 67 },
        ],
      },
    ],
  });
  const bytes = await workbook.xlsx.writeBuffer();
  const restored = new ExcelJS.Workbook();
  await restored.xlsx.load(bytes);
  expect(restored.getWorksheet("Compatibility")?.getCell("A1").value).toBe(42);
});
