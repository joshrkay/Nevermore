// The public standard (R-4.1): the files anyone can read or download with no account, served as they are from public/standard/. Each is made from the one
// source the product itself uses, so what is published can't drift from it: `npm run schema:public` writes them, and publicStandard.test.ts fails while they differ.
import { CENSUS_TEMPLATE_FILE_NAME, censusTemplateCsv } from "./census";
import { censusExport, OUR_CENSUS_LAYOUT } from "./censusExport";
import { certifiedAnswersDocument } from "./certifiedAnswersDocument";
import { DEMO_CHAMBER_DATA } from "./chamberTypes";
import { INTAKE_SCHEMA, INTAKE_SCHEMA_VERSION } from "./intakeSchema";
import type { FieldKey, ProvenanceMap } from "./provenance";

/** Where they are served, and the folder under public/ they are written to. */
export const STANDARD_PATH = "/standard";

const SCHEMA_FILE = `intake-schema.v${INTAKE_SCHEMA_VERSION}.json`;
const SAMPLE_CENSUS_FILE = "sample-census.csv";
const SAMPLE_ANSWERS_FILE = "sample-answers.json";

/** Each file as the page offers it. The sample is the fictional company of the sample packet. */
export const STANDARD_FILES = [
  { file: SCHEMA_FILE, group: "standard", title: `The intake schema, version ${INTAKE_SCHEMA_VERSION}`, what: "Every answer an intake can hold, its type and its limits, as JSON Schema." },
  { file: CENSUS_TEMPLATE_FILE_NAME, group: "standard", title: "The census template", what: "The columns of an employee census, as an empty CSV." },
  { file: SAMPLE_CENSUS_FILE, group: "sample", title: "Sample census", what: "A made-up company's employees in the template's columns, as CSV." },
  { file: SAMPLE_ANSWERS_FILE, group: "sample", title: "Sample answers", what: "The same company's answers against the schema, as the JSON a certified intake downloads." },
] as const;

export const standardFileUrl = (file: string) => `${STANDARD_PATH}/${file}`;

const SAMPLE_DATE = "2026-03-02T12:00:00.000Z";
const SAMPLE_PROVENANCE: ProvenanceMap = Object.fromEntries(
  (Object.keys(DEMO_CHAMBER_DATA) as FieldKey[]).map((field) => [field, { status: "confirmed", source: { kind: "prospect_edit" }, updated_at: SAMPLE_DATE }]),
);

/** Every file's text, by its name. */
export function standardFiles(): Record<(typeof STANDARD_FILES)[number]["file"], string> {
  const answers = certifiedAnswersDocument({
    data: DEMO_CHAMBER_DATA,
    provenance: SAMPLE_PROVENANCE,
    fileId: "EAA-SAMPLE",
    submission: { signer_name: "Sample Signer", signer_title: "Sample only, not a real certification", signed_at: SAMPLE_DATE, file_id: "EAA-SAMPLE", version: 1 },
  });
  return {
    [SCHEMA_FILE]: `${JSON.stringify(INTAKE_SCHEMA, null, 2)}\n`,
    [CENSUS_TEMPLATE_FILE_NAME]: censusTemplateCsv(),
    [SAMPLE_CENSUS_FILE]: censusExport(DEMO_CHAMBER_DATA.census, OUR_CENSUS_LAYOUT).csv,
    [SAMPLE_ANSWERS_FILE]: `${JSON.stringify(answers, null, 2)}\n`,
  } as Record<(typeof STANDARD_FILES)[number]["file"], string>;
}
