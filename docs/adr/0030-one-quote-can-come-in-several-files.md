# One quote can come in several files

Status: proposed (2026-12-09). Recommended for the founder to review, as Epic 7's decisions are.

## Context

A PEO often sends its quote as more than one file: a proposal with the administrative fee and dates, a rate sheet with the medical plans, a workers' comp schedule. The reader built in N-2.3 (`read-quote-document`, D-760 to D-767) read the one file a quote names (`quotes.document_attachment_id`, D-730), so a broker with three files had to read one, record it, and type the rest. D-738 left "more than one document for a quote" unbuilt.

A broker with quotes from several PEOs also had to open each quote's page and read each one there. Files that arrive by email are already sorted by PEO: each quote request has its own reply address and thread (ADR 0003, ADR 0004). But a PEO can attach something that is not a quote (a W-9, a census back), and a file can be forwarded onto the wrong thread.

## Decision

**Several files of one quote request are read as one quote.** `read-quote-document` also takes `{ quote_request_id, attachment_ids }`: between 1 and 5 different files. Every file is checked before any is downloaded: the quote request is shown to the caller (row security), each file sits on a message of that quote request's own thread (422 `not_on_this_quote_request`: never another PEO's, held mail or another firm's), and each is stored, that is scanned clean (409 `not_readable`). The `{ quote_id }` request reads the quote's one document exactly as before.

**Each file is read on its own, then the readings are merged by a pure function**, `mergeQuoteProposals` (`supabase/functions/read-quote-document/merge.ts`). Reading each file separately costs one call of the day's AI budget per file, but it makes the merge deterministic and testable, and lets each figure name the file it came from.

- A figure only one file gives is taken from it. A figure several files give the same way is taken once. Each figure names its source as "file, page" ("proposal.pdf, Page 1").
- A cost area's lines are joined across files, a line two files give the same way kept once (lines are matched as `shapeQuoteProposal` matches them: a fee by name, workers' comp by state and class code, unemployment by state, medical by plan and tier, ignoring letter case).
- **Where files disagree, nothing is chosen.** The figure, or the one line, is left out of the draft and the answer's `conflicts` lists each different value with where it was read. The Record the quote form shows them under "The files disagree", so the broker checks the files and types the right figure. A cost area all of whose lines disagree is left out, never an empty list (D-721).

**The reader says what each file is.** The tool gains `about`: `is_quote`, and `peo_name` as the document states it (`PROMPT_VERSION` 2). Of several files, one the model says is not a quote is answered `not_a_quote`, and one naming a PEO other than the quote request's is answered `another_peo` with the name. Neither is merged: its figures are not this PEO's. Names are compared by their distinctive words (`namesSamePeo`): "TriNet HR III, Inc." is TriNet. The single-document request ignores `about`, as before.

**Still only a proposal.** Nothing is stored; nothing becomes the quote until the broker saves the Record the quote form through `record_quote` (D-760). The first file that was read is chosen as the quote's document in the form; the broker can change it. A quote still names one document (D-730): the other files stay on the thread.

**Where it is offered.**

- On a quote's page, "Read files from the emails" offers this quote request's stored files, all ticked when there are 5 or fewer and none otherwise, and reads the ticked ones on a click. This also reads files before any quote is recorded, which D-794 left unbuilt.
- On an opportunity's quotes panel, "Read quote files" offers every open PEO's stored files under its name. Each PEO's ticked files are read as that PEO's quote, one PEO at a time. Each PEO's result says how many figures were read, what its files disagree on and which files were left out and why. "Record <PEO>'s quote" opens the same form. A refusal for one PEO (the day's AI use spent) is said for it without hiding the others.
- Both are offered on a PEO search only. The reader fills a PEO's quote (ADR 0029). Neither is offered once the opportunity is won or lost, in a support session, or on an archived account.

## Consequences

- A broker records a quote that came in three files in one pass, with each figure's file and page beside it, and sees every disagreement instead of a silent pick.
- Reading five files spends five calls of the day's AI budget. The screens say so before the click.
- No migration, table or database function: `data_isolation`, `help_from_nevermore`, `close_a_firm` and `types.ts` are unchanged.
- Not built:
  - A quote naming several documents (it needs a table of quote documents).
  - Recording which figures came from which file once saved (D-760's gap stands).
  - Files dropped onto the opportunity that arrived outside any thread. A hand upload still goes to one quote (D-731).
  - Reading a carrier's quote on a workers' comp search.

## Amended: files read side by side (D-2510)

A quote's files are read up to three at a time instead of one after another, so a five-file quote takes about two readings' time instead of five. The readings are still merged in the order the files were asked for. A file that can't be opened or read is answered `failed` and the others are kept. PEOs are still read one at a time.
