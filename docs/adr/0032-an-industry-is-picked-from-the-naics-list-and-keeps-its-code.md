# An industry is picked from the NAICS list, and keeps its code

Status: proposed (2026-12-12). Asked for by the founder ("pull for industry type as an autocomplete with their NAICS codes"); the details are
recommendations for review.

## Context

- **Two industry fields in the intake.** It held the industry in words (`industry`) and, since K-1.2, a NAICS code (`naics_code`) picked from a search
  of the 2022 NAICS industries (`supabase/functions/_shared/naics2022.ts`, `searchNaics`). They were separate boxes, so an intake could say "Roofing"
  in one and hold no code, or a code that disagreed, in the other.
- **No code on an account.** An account held only words (`accounts.industry`). An intake started from an account took the words and never a code.
- **Free typing for the admin.** The eligibility rule for excluded NAICS codes (ADR 0031) checks a code, never words, and an admin typed codes from
  memory.

## Decision

**One list, one picker.** Wherever an industry is entered, the official industries that match what is typed are listed under the box
(`IndustryMatches`, the 2022 NAICS list, at most 8, from two characters typed). Picking one fills the words with the industry's title and the code
with its six digits, together.

- **In the intake**, the Industry box lists matches as it is typed. A pick writes `industry` and `naics_code` as two edits of the employer, each
  confirmed. Saving the box's own words keeps them and leaves the NAICS code as it was: the code has its own field beside it, where any
  disagreement shows.
- **On an account**, the details' Industry box lists matches. A pick puts the title in the box and the code beside it ("NAICS 238160"). The account
  shows "Roofing Contractors · NAICS 238160".
  - Typing over a picked title clears the code. On an account the code has no box of its own, so it must never describe words it doesn't match.
  - Words of the firm's own are kept with no code.
- **In the requirement profile editor**, "Find an industry to exclude" adds a picked industry's six-digit code to the excluded NAICS codes. A shorter
  code (a sector, a subsector) is still typed by hand.

**An account keeps a code** (`accounts.naics_code`, six digits or none: the database holds the shape, as it does for the intake's code).

- `update_account` takes it as a last parameter, `p_naics_code`:
  - null (a caller that doesn't send it) keeps the account's code;
  - an empty string clears it;
  - six digits set it.
- `crm_account_fields` returns it.
- An intake started from the account takes the code with the words (`start_broker_intake`), marked as the broker's entry for the employer to confirm.
- A certified intake fills an account's empty code, as it fills an empty industry (`teach_account_from_intake`).

## Consequences

- An industry entered anywhere can carry its code, and an eligibility check on excluded NAICS codes reads a code the employer or broker picked from
  the official list, never a guess from words.
- An industry typed in the person's own words still works; it just has no code.
- Not changed:
  - **New account and New quote** don't ask for an industry, and still don't.
  - **The accounts table** shows the industry's words only; there is no column, filter or export for the code.
  - **Bulk changes, import and merging accounts** neither read nor write the code. A merged account keeps the code of the account kept.
  - **Lenore** proposes a code from conversation as before.
