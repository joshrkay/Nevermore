import { Link } from "react-router-dom";
import LegalLinks from "@/components/LegalLinks";
import { CENSUS_TEMPLATE_COLUMNS, CENSUS_TEMPLATE_GUIDE } from "@/data/census";
import { INTAKE_SCHEMA_VERSION } from "@/data/intakeSchema";
import { STANDARD_FILES, standardFileUrl } from "@/data/publicStandard";
import { INTAKE_FIELDS, SECTION_LABELS, type FieldSection } from "../../supabase/functions/_shared/intakeSchema.ts";

// The public /standard page (R-4.1): the schema, the census template and a sample, read with no account. What it lists comes from the schema itself, so it
// can't say something the product doesn't hold. It names no PEO and promises nothing (copy.guard.test.ts).
const SECTIONS = (Object.keys(SECTION_LABELS) as FieldSection[])
  .map((section) => ({ section, fields: INTAKE_FIELDS.filter((f) => f.section === section) }))
  .filter((s) => s.fields.length > 0);

const Files = ({ group }: { group: (typeof STANDARD_FILES)[number]["group"] }) => (
  <ul className="space-y-3">
    {STANDARD_FILES.filter((f) => f.group === group).map((f) => (
      <li key={f.file}>
        <a href={standardFileUrl(f.file)} download={f.file} className="font-bold underline underline-offset-4 hover:text-primary transition-colors">{f.title}</a>
        <p className="text-sm text-muted-foreground">{f.what}</p>
      </li>
    ))}
  </ul>
);

const StandardPage = () => (
  <div className="min-h-screen bg-background">
    <main className="px-6 pt-32 pb-20">
      <div className="mx-auto max-w-4xl space-y-12">
        <header>
          <p className="text-sm font-bold uppercase tracking-widest text-primary mb-3">The standard</p>
          <h1 className="font-display text-4xl md:text-5xl font-extrabold tracking-tight mb-4">What a PEO submission holds.</h1>
          <p className="text-muted-foreground text-lg leading-relaxed">
            One list of answers and one census layout, for PEOs and payroll vendors to read, map or build against. No account is needed.
          </p>
        </header>

        <div className="grid md:grid-cols-2 gap-5">
          <section aria-labelledby="files" className="bg-card border border-border rounded-3xl p-7">
            <h2 id="files" className="text-xl font-extrabold mb-4">The files</h2>
            <Files group="standard" />
          </section>
          <section aria-labelledby="sample" className="bg-card border border-border rounded-3xl p-7">
            <h2 id="sample" className="text-xl font-extrabold mb-1">A sample to try</h2>
            <p className="text-sm text-muted-foreground mb-4">The company and its people are made up.</p>
            <ul className="mb-3">
              <li>
                <Link to="/manuscript/demo" className="font-bold underline underline-offset-4 hover:text-primary transition-colors">Sample packet</Link>
                <p className="text-sm text-muted-foreground">What an underwriter reads, as a page and a PDF.</p>
              </li>
            </ul>
            <Files group="sample" />
          </section>
        </div>

        <section aria-labelledby="answers">
          <h2 id="answers" className="text-2xl font-extrabold mb-2">{`The answers, version ${INTAKE_SCHEMA_VERSION}`}</h2>
          <p className="text-muted-foreground mb-5">Each is listed by its label and its key in the schema. Only those marked required must be given before an employer can certify.</p>
          <div className="space-y-3">
            {SECTIONS.map(({ section, fields }) => (
              <details key={section} className="border border-border rounded-xl p-4">
                <summary className="cursor-pointer font-bold">{`${SECTION_LABELS[section]} (${fields.length})`}</summary>
                <ul className="mt-3 space-y-1 text-sm">
                  {fields.map((f) => (
                    <li key={f.key}>
                      {f.label} <code className="text-xs text-muted-foreground break-all">{f.key}</code>
                      {f.required && <span className="font-medium"> (required)</span>}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </section>

        <section aria-labelledby="census">
          <h2 id="census" className="text-2xl font-extrabold mb-2">The census columns</h2>
          <p className="text-muted-foreground mb-5">One row for each employee. There is no column for a Social Security number or a bank account.</p>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
            {CENSUS_TEMPLATE_COLUMNS.map((column) => (
              <div key={column} className="contents">
                <dt className="font-mono">{column}</dt>
                <dd className="text-muted-foreground mb-2 sm:mb-0">{CENSUS_TEMPLATE_GUIDE[column]}</dd>
              </div>
            ))}
          </dl>
        </section>

        <p className="text-sm text-muted-foreground">
          Nevermore is a service of Edgar Allan Advisory, which is not a PEO, an insurance carrier or an insurance agency.
        </p>
      </div>
    </main>
    <footer className="px-6 pb-10 flex justify-center">
      <LegalLinks compact />
    </footer>
  </div>
);

export default StandardPage;
