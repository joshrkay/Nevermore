import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateAgainst } from "../../supabase/functions/_shared/intakeSchema";
import { STANDARD_FILES, standardFiles } from "./publicStandard";

describe("the public standard (R-4.1)", () => {
  // Break caught: the published schema, template or sample left behind when the product's own changed.
  it("is what public/standard/ serves (regenerate with npm run schema:public)", () => {
    const files = standardFiles();
    expect(readdirSync("public/standard").sort()).toEqual(Object.keys(files).sort());
    for (const [file, text] of Object.entries(files)) expect(readFileSync(`public/standard/${file}`, "utf8"), file).toBe(text);
  });

  it("offers every file it makes", () => {
    expect(STANDARD_FILES.map((f) => f.file).sort()).toEqual(Object.keys(standardFiles()).sort());
  });

  // Break caught: a sample a PEO's own validator would refuse.
  it("gives a sample whose answers fit the published schema, marked as a sample", () => {
    const sample = JSON.parse(standardFiles()["sample-answers.json"]);
    expect(sample.file_id).toBe("EAA-SAMPLE");
    const schema = JSON.parse(standardFiles()["intake-schema.v3.json"]);
    expect(validateAgainst(schema, sample.answers)).toEqual([]);
  });
});
