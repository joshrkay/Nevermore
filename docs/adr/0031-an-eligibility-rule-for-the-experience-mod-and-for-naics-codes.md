# An eligibility rule for the experience mod, and one for NAICS codes

Status: proposed (2026-12-12). Recommended for the founder to review.

## Context

A requirement profile's eligibility rules were minimum headcount, states served, excluded industries (mapped to class codes), excluded class codes and
minimum participation (ADR 0010). The research of 2026-12-12 (`docs/research/2026-12-12-peo-first-principles.md`, section 2) found that PEOs decide
whether to take a group in two gates before any price, and that much of each gate is written down as rules. Two of the commonest are not in a profile:

- **The workers' comp experience mod.**
  - Paychex's Channel Partner Agreement asks for an experience mod no higher than 1.2.
  - PrestigePEO places a group by its mod: below 1.10 in its large-deductible programme, below 1.25 in guaranteed cost, carved out above that.
- **The employer's industry by NAICS code.** Insperity's 10-K says it avoids offering its PEO to businesses in certain specified NAICS codes.

Since intake schema v3, the intake holds both facts these rules are checked against: `wc_experience_mod` and `naics_code`.

## Decision

A profile gains two eligibility rules, in this order after the existing five:

- **Maximum experience mod** (`max_experience_mod`, numeric to two decimal places, above 0 and up to 10).
  - The check compares the employer's current mod (`wc_experience_mod`), and only that. A loss history year's mod is history and never stands in for it.
  - At or below the maximum meets; above it doesn't; no mod given can't be told yet.
- **Excluded NAICS codes** (`excluded_naics`, up to 100 codes of 2 to 6 digits, each once).
  - An excluded code covers every code that starts with it: 2381 covers 238160. A full six-digit code covers only itself.
  - The check compares the employer's NAICS code, never the free-text industry. No code given can't be told yet.
  - An empty list, sourced, means the PEO excludes none.

Both behave as every rule does:

- null until sourced ("can't tell yet");
- a source only for a rule that is set, and a source before publishing;
- carried by a re-check;
- shown wherever the checks are shown: the prospect's PEO tab, Send to several PEOs, the PEOs page and the packet;
- a failed check is a warning, never a reason to hide, rank or block a PEO.

**Not a fourth outcome.** A PEO that would take the group with its workers' comp carved out is not told apart. The check says the mod is above the
maximum, and the advisor reads what the PEO does then from its source. A "meets with conditions" outcome would change every screen that shows the checks.
Recommended only once a second PEO is seen to publish a carve-out threshold.

## Consequences

- Admins can record what Paychex, PrestigePEO and Insperity publish, with a source and date, and every intake is checked against it.
- No intake change, no new screen, no new API: the editor, the catalog and the checks are driven by the profile's table of rules.
- The packet lists two more checks for a chosen PEO.
- **Not done, and why:**
  - A maximum workers' comp manual rate, such as Paychex's $4.50 per $100 of payroll. It needs state loss costs by class code, which we don't hold
    (research, section 4.4).
  - Minimum participation still can't be told: the intake doesn't hold how many employees are eligible for the health plan and how many enrol.
