// Writes public/standard/: the intake schema, the census template and a sample, as the public page offers them (src/data/publicStandard.ts).
// Run after changing the schema or the template:  npm run schema:public
import { mkdirSync, writeFileSync } from "node:fs";
import { standardFiles } from "../src/data/publicStandard";

mkdirSync("public/standard", { recursive: true });
for (const [file, text] of Object.entries(standardFiles())) {
  writeFileSync(`public/standard/${file}`, text);
  console.log(`wrote public/standard/${file}`);
}
