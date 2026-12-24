import { notANumber, type PricedClass, type TypedFacts, type TypedTier } from "@/lib/typedBasis";

const TIERS: { key: TypedTier; label: string }[] = [
  { key: "EE", label: "Employee only" }, { key: "EE+SP", label: "Employee and spouse" }, { key: "EE+CH", label: "Employee and children" }, { key: "FAM", label: "Family" },
];

/** The company's numbers, typed where no certified intake gives them (D-2586), so the comparison can work out annual totals. Asks only what the quotes shown need. */
export function TypedFactsForm({ facts, classes, medical, onChange }: { facts: TypedFacts; classes: readonly PricedClass[]; medical: boolean; onChange: (facts: TypedFacts) => void }) {
  const box = (id: string, label: string, value: string, set: (v: string) => void, whole = false) => {
    const wrong = notANumber(value, whole);
    return (
      <div key={id}>
        <label htmlFor={`facts-${id}`} className="block text-xs text-muted-foreground">{label}</label>
        <input id={`facts-${id}`} inputMode={whole ? "numeric" : "decimal"} value={value} onChange={(e) => set(e.target.value)} aria-invalid={wrong || undefined} aria-describedby={wrong ? `facts-${id}-wrong` : undefined}
          className="w-full rounded-md border border-border bg-muted px-3 py-2 text-sm" />
        {wrong && <p id={`facts-${id}-wrong`} className="text-xs text-destructive">Type {whole ? "a whole number" : "a number"}.</p>}
      </div>
    );
  };
  return (
    <fieldset className="mb-4 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-medium">Work out annual totals</legend>
      <p className="mb-2 text-xs text-muted-foreground">There is no certified intake, so type the company's numbers. Leave out what you don't know.{medical && " Medical counts once every tier has a number: type 0 where nobody is on it."} These are not saved.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {box("employees", "Employees", facts.employees, (employees) => onChange({ ...facts, employees }), true)}
        {classes.length === 0
          ? box("payroll", "Yearly payroll ($)", facts.payroll, (payroll) => onChange({ ...facts, payroll }))
          : classes.map((c) => box(c.key.replace(/\W/g, "-"), `Yearly payroll, ${c.state} ${c.classCode} ($)`, facts.byClass[c.key] ?? "", (v) => onChange({ ...facts, byClass: { ...facts.byClass, [c.key]: v } })))}
        {medical && TIERS.map((t) => box(t.key.replace(/\W/g, "-"), `On medical: ${t.label.toLowerCase()}`, facts.tiers[t.key], (v) => onChange({ ...facts, tiers: { ...facts.tiers, [t.key]: v } }), true))}
      </div>
    </fieldset>
  );
}
