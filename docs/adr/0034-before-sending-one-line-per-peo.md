# Before sending: one line per PEO

Status: proposed (2026-12-12). The founder asked for it ("one 'ready to send' line per PEO, with freshness checks"); the details are recommendations
for review.

## Context

An advisor about to send a submission to a PEO had what an underwriter would send back spread across the page:

- **what the PEO's profile needs to quote** (Complete for a PEO), on the PEO's card;
- **answers that disagree** (cross-checks, ADR 0033), in the open items;
- **nothing about age.**

An underwriter refuses stale paperwork: loss runs valued months ago, last year's unemployment rate notice, a census certified a season ago. The
research of 2026-12-12 found PEOs asking for loss runs "currently valued", and quotes built on incomplete data expiring in days.

## Decision

`sendReadiness` (`src/data/sendReadiness.ts`, pure) gives one verdict per PEO from the last certified version. It is made of three parts:

- **What the PEO needs to quote and isn't on file**: Complete for a PEO's `toQuote`, unchanged. What it needs only before signing never counts.
- **Answers that disagree**: `crossChecks`, the same for every PEO.
- **Out of date** (`staleItems`), as of today:
  - loss runs whose newest valuation is more than 90 days old (a valuation date written some other way can't be dated, and is never called old);
  - an unemployment tax rate for a year before this one, once per state;
  - a certification more than 90 days old.

On each PEO's card on the submission page, under the existing "missing" line:

- **Nothing outstanding**: "Nothing to fix before sending".
- **Otherwise** one line, for example "Before sending: 1 answer and 1 document missing · 1 answer that doesn't agree · 1 out of date".
- **"Show what's missing"** gains two boxes: "Answers that don't agree" and "Out of date", each with its sentence.

It never says a PEO is "ready". The panel's rule is that nothing there ranks or recommends a PEO, and the advisor decides what goes. Nothing is
blocked: the bundle and the send stay where they are.

## Consequences

- The advisor sees, on the card they send from, everything an underwriter is likely to send back, including what is too old.
- Not done, and why:
  - **The medical renewal date.** It is free text, so whether it has passed can't be told.
  - **The opportunity's quotes panel and Send to several PEOs** keep their "Still needs" words. The verdict is on the submission page's cards,
    where a single send is made.
  - **A health questionnaire's 90-day validity.** We don't hold questionnaires.
