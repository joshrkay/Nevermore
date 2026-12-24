# The client's comparison is a PDF the broker hands over

Status: accepted (2026-12-24). The founder asked for it to be built now for the agent to download, and kept off for outside firms until counsel answers QP-D2.

## Context

A broker compared quotes on screen and then retyped them for the client. N-3.3 has the employer see the comparison in their intake; that waits on counsel, who has not said
whether the product may show an employer several PEOs' prices side by side, or whether that needs a licence in some states (QP-D2).

## Decision

- **The broker downloads a PDF and shares it themselves.** The product sends the employer nothing and shows them nothing.
- **It is made in the browser and not stored.** It is built from the comparison the broker already reads, so it opens no new way to the data.
- **`client_comparison_allowed(firm)` is the one switch.** It answers yes for Nevermore's own firm only. When counsel clears it, one migration changes that function.
- **It holds only what is for the client**: the quotes the broker ticked and the notes marked "For the client". Never an internal note, a note's author, a quote's own note, or a
  PEO left out.
- **The logo is a small PNG in a table**, drawn again in the owner's browser before it is sent. An uploaded file is never kept, so it needs no bucket and no virus scan.

## Consequences

- The switch hides the button; it does not hide the figures. A broker at an outside firm still sees the comparison on screen, as before.
- The words under the figures are a draft, and every PDF says so until counsel approves `src/data/legalWording.ts`.
- Not done: an expiring link, emailing it to the client, the employer's own view in the intake, a record of which quotes a download held, and the logo on the intake and invitations.
