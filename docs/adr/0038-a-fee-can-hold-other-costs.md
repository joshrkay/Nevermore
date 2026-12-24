# A fee can hold other costs

Status: proposed (2026-12-24). How bundled quotes are compared is recommended here for the founder to review.

## Context

PEOs price in different shapes. Some charge a fee and list workers' comp, unemployment tax and medical on their own lines. Some quote one percentage of payroll that already holds the
employer's payroll taxes, unemployment tax, workers' comp and the employer's share of medical, with a sheet of what each employee pays on top. The comparison read both as "administrative
fee", so the second kind looked far dearer: it alone counted the payroll taxes. If the fee's own workers' comp or medical was also listed, it was counted twice.

## Decision

**A quote says what its fee holds** (`fee_includes`: payroll taxes, unemployment, workers' comp, medical) **and what its medical rates are** (`medical_rates_are`: the full premium, or only
what the employee pays). Both are facts the quote states. Left out, the quote is read as it was before.

**A cost the fee holds is never added again.** The comparison reads "In the administrative fee" for it, not "Not quoted", and the total says "In the fee".

**Payroll taxes are shown on every total once one fee holds them**, the current costs with them. The employer pays them whichever PEO it takes, so either every total has them or none does.
Where no fee holds them nothing changes. They are an estimate: 7.65% of the payroll, and $42 an employee for federal unemployment. The basis holds nobody's pay on its own, so the yearly
limit on Social Security isn't applied, and the arithmetic says so.

**Medical is counted only when the fee and the rates add up to all of it**: the full premium with nothing in the fee, or the employees' share beside a fee that holds the employer's. Any
other pair is named as not counted, with the reason.

## Consequences

- A bundled quote and an itemized one can be compared on the same costs. What still differs is named under the comparison.
- State unemployment tax still can't be worked out for a PEO that charges its own rate: it needs each state's taxable wage base.
- The reader proposes both facts (`PROMPT_VERSION` 3), and the broker checks them in the form like any other figure.
- Not built: a different fee for each group of employees (the overall one is used); a yearly or monthly add-on that repeats; employee and one child as its own tier; asking a PEO for these
  facts on its bundle link, where the broker ticks them when recording the quote.
