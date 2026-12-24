# Quotes a broker already has are kept apart

Status: proposed (2026-12-24). The founder asked for a way to compare quotes a broker already has; how is recommended here for them to review.

## Context

A quote in Nevermore hangs from a quote request, and a quote request exists only once an employer certified an intake, authorized the PEO and the packet was sent (D-185, D-785). A
broker who arrives with three PEOs' quotes in their email has none of that. Asking for the whole intake before showing a comparison asks the most of them before they have had anything.

## Decision

**They are their own record, on the opportunity** (`brought_quotes`): one for each PEO, holding what a quote of the opportunity's line holds (ADR 0029). No quote request is made up for
them. A quote request says a packet was sent to a PEO, on a day, with the employer's authorization, and none of that happened. So they change no stage, count in no report, and carry no
thread, and can't be marked as the one chosen.

**They are compared in the same comparison**, each marked "Added by you", beside any quote that was sent for.

**Files are read, not kept.** The broker chooses every PEO's files together. `read-quote-document` reads each in the request that carries it and drops it; only its name is stored, with the
figures the broker saved. Nobody can download the file later, so it gets no malware scan: the scan (ADR 0002) protects the people who open a stored file. Its bytes must still be what its
name says, and the caller must be able to add quotes to that opportunity before anything is read.

**The browser puts one PEO's files together**, with the reader's own merge (ADR 0030): a figure two files give differently is left out and both are said. A broker who corrects a name sees
the files regrouped, and nothing is read or charged to the day's budget twice.

**Annual totals come from numbers the broker types** when there is no certified intake. A certified intake's are never typed over. An empty box is not known, never 0, and the total says
what it leaves out.

## Consequences

- A broker can compare quotes in their first few minutes, with an account and an opportunity.
- The same PEO can appear twice: once as brought, once as sent for. That is what happened, and each is marked.
- Not built: turning a brought quote into a won placement (Mark won needs a quote request); one file holding several PEOs' quotes; reading a carrier's quote, which is typed in; keeping the
  file or the typed numbers.
