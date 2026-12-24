# Brokers with their own PEO contracts come first

Status: accepted for who comes first (founder, 2026-12-23). The two stories under "What it means" are built (founder, 2026-12-24; D-2530 to D-2541 in `docs/BROKER_CRM_BUILD.md`).

## Context

The goal is to be for PEO brokers what a comparative rater and agency system is for property and casualty agencies. A rater returns prices at once
because carriers answer it by machine. The research of 2026-12-12 (`docs/research/2026-12-12-peo-landscape.md`) found no PEO that publishes such a
connection: each group is underwritten by people.

That leaves two questions: what a broker can be told at once, and whose PEO contracts a deal is placed under. One competitor offers both its own
general agency and a paid plan for brokers who bring their own contracts.

## Decision

Nevermore serves brokers who already hold contracts with PEOs. It is their software: it holds no PEO contracts, places no business and takes no share of
their commission. A broker with no contracts is not turned away, but nothing is built for them yet.

## What it means

- **The firm says which PEOs it is contracted with** (Q-1.3). A firm can already add its own contact at a PEO (BR-1.3), but a contact is not a contract,
  so a contract is recorded on its own.
- **A pre-check answers "who might take this employer" before an intake** (L-2.4), starting with those PEOs. The rules and the checks exist (ADR 0010, ADR 0031);
  until this they were read only once there was an intake.
- **Published profiles matter most.** A PEO with no published profile answers "can't tell yet" to every check and can't be sent to (D-2103).

## Consequences

- Becoming or partnering with a general agency stays possible. Its licensing question for counsel can wait until then; the questions already in
  `docs/LEGAL_REVIEW.md` can't.
- Cost estimates in the pre-check are not part of this. They press on the rule that nothing here computes a price, so they are their own decision (QP-D12).
