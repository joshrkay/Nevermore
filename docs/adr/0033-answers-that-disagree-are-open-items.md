# Answers that disagree are open items

Status: proposed (2026-12-12). The founder asked for the cross-checks; the details are recommendations for review.

## Context

An intake could be certified while two of its answers contradicted each other. Some examples:

- 45 employees stated, with a census of 38.
- A current experience mod of 0.92 against 0.97 on the newest loss-run year.
- A headquarters state that isn't a state of operation.
- "First-time medical coverage" beside a current plan.

A PEO's underwriter finds these and sends the packet back, which is the slowest round trip there is. The research of 2026-12-12 found Entravia
selling the same kind of flags (census against payroll, FEIN mismatches) to brokers.

Every fact these checks need is already in the intake.

## Decision

`crossChecks(intake)` (`src/data/crossChecks.ts`, pure) lists each pair of answers that can't both be right, in a fixed order. Each item gives:

- **what** is compared;
- **both answers in a sentence**;
- **the answer to look at first**.

| Check | Disagrees when |
|---|---|
| Employee count and census | The stated count and the census's active W-2 employees (no contractors, nobody on COBRA) differ by 2 or more **and** by at least 10% of the stated count. A census is a snapshot. |
| Exempt and non-exempt counts | They don't add up to the employee count exactly |
| States of operation and census | The census has people working in a state that isn't a state of operation (only once states are given) |
| Headquarters state | It isn't a state of operation (only once states are given) |
| Experience mod and loss history | The current mod differs from the newest loss history year that gives one, by more than 0.005 |
| First-time medical coverage | It is said beside a listed current plan, or a named current carrier |
| FEINs and legal entities | The FEIN count differs from the number of legal entities listed (once any are) |

Only answers that are given are compared; a side not given is never a disagreement.

**They are open items** (`"Doesn't match"`, with `detail` and `about`), after the census and unemployment rate items, so Review, the packet and every list
built on open items carry them.

- **They never block certification.** Either answer may be the right one, and only the employer knows which.
- **The advisor queue doesn't count them**, as it doesn't count census columns or missing rates.
- **They are not an item of the field's own** (`field` is unset). Review's lists by field never show a field twice.

**On Review**, "Answers that don't agree" lists them, each with "Go to" the answer to look at. In the packet, each reads as "Headquarters state —
doesn't match: Your headquarters is in CA, which isn't among your states of operation (OR)."

## Consequences

- A contradiction is seen by the employer before a PEO sees it, in words that say which two answers to compare.
- The demo intake shows one: it states 28 employees with a sample census of 5. That's a fair catch, and it is left as a demonstration.
- Not checked, and why:
  - **Census payroll against a payroll register.** The intake holds no register total.
  - **NAICS code against the census's class codes.** It needs a crosswalk we don't hold; NCCI's is paid.
  - **Workers' comp premium against the loss runs.** Premiums change every year, so a difference isn't a contradiction.
- Lenore doesn't raise them in conversation yet; they show on Review and in the packet.
