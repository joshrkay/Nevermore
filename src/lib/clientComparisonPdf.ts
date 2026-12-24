import jsPDF from "jspdf";
import { formatDay, quoteStatusLabel, today } from "@/data/accountPage";
import { CLIENT_COMPARISON_NOTICE, DRAFT_WORDING_NOTICE, WORDING_IS_DRAFT } from "@/data/legalWording";
import { AREA_LABELS, QUOTE_LINE_AREAS } from "@/data/lines";
import { quoteKindLabel } from "@/data/quoteRequests";
import { annualTotal, areasIn, currentCosts, dollars, showsPayrollTaxes, TOTAL_LABELS, type AnnualTotal } from "@/lib/annualTotal";
import { areaWords, columnKey, type ColumnKey } from "@/lib/comparisonWords";
import { PACKET_STYLE, pdfSafe } from "@/lib/manuscriptPdf";
import type { ComparedQuote, ComparisonColumn, ComparisonNote, QuoteComparison } from "@/lib/quoteComparisonApi";

// The client's copy of a comparison (BR-4.2, D-2542 on): the quotes the broker chose, on the same lines as the screen, with the firm's name and logo. It never holds an
// internal note, who wrote a note, the note kept on a quote itself, or a word about a PEO the broker left out.

export interface ClientComparisonInput {
  comparison: QuoteComparison;
  /** The columns whose quotes go in, by `columnKey`. */
  chosen: ColumnKey[];
  firmName: string;
  /** A PNG data URL, or null: then the firm's name stands alone. */
  logo: string | null;
  employer: string;
}
type Quoted = ComparisonColumn & { quote: ComparedQuote };

const { INK, MUTED, RULE, ACCENT, WARN, MARGIN } = PACKET_STYLE;
type RGB = readonly [number, number, number];
// US Letter, landscape: the columns need the width.
const PAGE_W = PACKET_STYLE.PAGE_H;
const PAGE_H = PACKET_STYLE.PAGE_W;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM = PAGE_H - MARGIN - 8;
const LABEL_W = 36;
/** The most columns of figures in one table; more quotes go on in another below, each with the current costs beside them. */
const COLUMNS_MAX = 4;
const SIZE = 8.5;
const lh = (size: number) => size * 0.3528 * 1.35;

/** The client's notes that belong in this copy: marked for the client, and about the whole comparison or a PEO that is in it. Oldest first, as they were written. */
export const notesForClient = (notes: ComparisonNote[], chosen: ColumnKey[]): ComparisonNote[] =>
  notes.filter((n) => n.visibility === "client" && (n.quoteRequestId === null || chosen.includes(n.quoteRequestId))).reverse();

export const clientComparisonFilename = (employer: string, on: Date) =>
  `${pdfSafe(employer).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "client"}-quote-comparison-${today(on)}.pdf`;

interface Column { name: string; sub: string | null; /** What became of the request when it is no longer "quoted", or null. */ status: string | null; total: AnnualTotal | null; quote: ComparedQuote | null }

export function buildClientComparisonPdf(input: ClientComparisonInput, opts: { generatedOn?: Date; compress?: boolean } = {}): { blob: Blob; filename: string; pageCount: number } {
  const { comparison, chosen, firmName, employer } = input;
  const { line, basis } = comparison;
  const on = opts.generatedOn ?? new Date();
  const quoted = comparison.columns.filter((c): c is Quoted => c.quote !== null && chosen.includes(columnKey(c)));
  if (quoted.length === 0) throw new Error("Choose at least one quote.");
  // Of every quote on the broker's screen, so a total here is the one they saw there, whichever quotes go in.
  const options = { payrollTaxes: showsPayrollTaxes(comparison.columns.map((c) => c.quote)) };
  const now = basis ? currentCosts(basis, line, options) : null;
  const current: Column | null = now && { name: "Current costs", sub: "From your certified intake", status: null, total: now, quote: null };
  const columns: Column[] = quoted.map((c) => ({ name: c.peoName, sub: null, status: c.status === "quoted" ? null : quoteStatusLabel(c.status), quote: c.quote, total: basis ? annualTotal(c.quote, line, basis, options) : null }));

  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "letter", compress: opts.compress !== false });
  pdf.setProperties({ title: pdfSafe(`Quote comparison — ${employer}`), author: pdfSafe(firmName), creator: "Nevermore" });
  let y = MARGIN;
  const ink = (c: RGB) => pdf.setTextColor(c[0], c[1], c[2]);
  const font = (style: "normal" | "bold" | "italic", size: number) => { pdf.setFont("helvetica", style); pdf.setFontSize(size); };
  const wrap = (text: string, width: number) => pdf.splitTextToSize(pdfSafe(text), width) as string[];
  const newPage = () => { pdf.addPage(); y = MARGIN; };
  const paragraph = (text: string, size = 9, style: "normal" | "bold" | "italic" = "normal", color: RGB = INK) => {
    font(style, size);
    for (const l of wrap(text, CONTENT_W)) {
      if (y + lh(size) > BOTTOM) newPage();
      font(style, size);
      ink(color);
      pdf.text(l, MARGIN, y + lh(size) * 0.75);
      y += lh(size);
    }
  };
  const heading = (text: string) => {
    if (y + 20 > BOTTOM) newPage(); else y += 6;
    paragraph(text, 12, "bold");
    y += 1.5;
  };
  const rule = (color: RGB = RULE, width = 0.2) => {
    pdf.setDrawColor(color[0], color[1], color[2]);
    pdf.setLineWidth(width);
    pdf.line(MARGIN, y, MARGIN + CONTENT_W, y);
  };

  // ---- The firm, and what this is ----
  if (input.logo) {
    const p = pdf.getImageProperties(input.logo);
    const scale = Math.min(60 / p.width, 18 / p.height);
    pdf.addImage(input.logo, "PNG", MARGIN, y, p.width * scale, p.height * scale);
    y += p.height * scale + 3;
  }
  paragraph(firmName, 10, "bold", MUTED);
  y += 2;
  paragraph(`Quote comparison for ${employer}`, 18, "bold");
  y += 1;
  paragraph(
    `Prepared ${on.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}${basis ? ` from the information certified ${formatDay(basis.certifiedAt)}` : ""}`, 9, "normal", MUTED,
  );
  y += 4;

  // ---- The table ----
  const area = (c: Column, a: (typeof QUOTE_LINE_AREAS)[typeof line][number]): string[] => {
    if (c.quote) {
      const words = areaWords(c.quote, a);
      return words === null || words.length === 0 ? ["Not quoted"] : [words].flat();
    }
    const part = c.total?.counted.find((p) => p.area === a);
    if (part) return [`${dollars(part.amount)} a year`];
    const why = c.total?.uncounted.find((p) => p.area === a);
    return [why ? `Not worked out: ${why.why}` : "—"];
  };
  const rows: { label: string; bold?: boolean; cell: (c: Column) => string[]; warn?: (c: Column) => boolean }[] = [
    { label: "Quote", cell: (c) => [c.quote ? quoteKindLabel(c.quote.kind) : "—", ...(c.status ? [c.status] : [])], warn: (c) => c.status !== null },
    {
      label: "Good until",
      cell: (c) => [!c.quote ? "—" : !c.quote.expiresOn ? "Not given" : `${c.quote.expiresOn < today(on) ? "Expired " : ""}${formatDay(c.quote.expiresOn)}`],
      warn: (c) => !!c.quote?.expiresOn && c.quote.expiresOn < today(on),
    },
    { label: "Proposed start", cell: (c) => [!c.quote ? "—" : c.quote.proposedStartOn ? formatDay(c.quote.proposedStartOn) : "Not given"] },
    // The totals lead the cost areas, so the first page answers the first question however long the medical rates run.
    { label: "Annual total", bold: true, cell: (c) => [c.total?.total == null ? "Not worked out" : dollars(c.total.total)] },
    { label: "The total counts", cell: (c) => [c.total?.counted.map((p) => TOTAL_LABELS[p.area]).join(", ") || "—", ...(c.total?.covered.length ? [`In the fee: ${c.total.covered.map((a) => TOTAL_LABELS[a]).join(", ")}`] : [])] },
    {
      // Every area the total leaves out, the ones the quote does not give among them: a low total from a quote that says little must not read as a cheap one.
      label: "The total leaves out",
      cell: (c) => {
        if (!c.total) return ["—"];
        const counted = areasIn(c.total);
        const money = QUOTE_LINE_AREAS[line].filter((a) => a !== "experience_mod" && a !== "minimum_premium");
        // On a carrier's quote the premium and its rates are one cost, so either stands for both.
        const has = (a: (typeof money)[number]) => counted.has(a) || (line === "workers_comp" && ((a === "workers_comp" && counted.has("annual_premium")) || (a === "annual_premium" && counted.has("workers_comp"))));
        return [money.filter((a) => !has(a)).map((a) => AREA_LABELS[a]).join(", ") || "Nothing"];
      },
    },
    ...QUOTE_LINE_AREAS[line].map((a) => ({ label: AREA_LABELS[a], cell: (c: Column) => area(c, a) })),
  ];

  const table = (cols: Column[]) => {
    const w = (CONTENT_W - LABEL_W) / cols.length;
    const x = (i: number) => MARGIN + LABEL_W + i * w;
    const header = () => {
      font("bold", 10);
      const names = cols.map((c) => wrap(c.name, w - 4));
      const deep = Math.max(...names.map((n) => n.length));
      ink(INK);
      names.forEach((n, i) => n.forEach((l, k) => pdf.text(l, x(i), y + lh(10) * (k + 0.75))));
      y += deep * lh(10);
      if (cols.some((c) => c.sub)) {
        font("normal", 7.5);
        ink(MUTED);
        cols.forEach((c, i) => c.sub && pdf.text(pdfSafe(c.sub), x(i), y + lh(7.5) * 0.75));
        y += lh(7.5);
      }
      y += 1.5;
      rule(ACCENT, 0.5);
      y += 2;
    };
    if (y + 45 > BOTTOM) newPage();
    header();
    for (const row of rows) {
      const style = row.bold ? "bold" : "normal";
      font(style, SIZE);
      const cells = [wrap(row.label, LABEL_W - 4), ...cols.map((c) => row.cell(c).flatMap((t) => wrap(t, w - 4)))];
      const deep = Math.max(...cells.map((c) => c.length));
      // A row too long for what is left of the page goes on over the next, under the PEOs' names again.
      for (let from = 0; from < deep;) {
        let room = Math.floor((BOTTOM - y) / lh(SIZE));
        if (room < Math.min(3, deep - from)) { newPage(); header(); room = Math.floor((BOTTOM - y) / lh(SIZE)); }
        font(style, SIZE);
        cells.forEach((lines, i) => lines.slice(from, from + room).forEach((l, k) => {
          ink(i === 0 ? MUTED : row.warn?.(cols[i - 1]) ? WARN : INK);
          pdf.text(l, i === 0 ? MARGIN : x(i - 1), y + lh(SIZE) * (k + 0.75));
        }));
        y += Math.min(room, deep - from) * lh(SIZE);
        from += room;
      }
      y += 1.5;
      rule();
      y += 1.5;
    }
  };
  const each = COLUMNS_MAX - (current ? 1 : 0);
  for (let i = 0; i < columns.length; i += each) {
    if (i > 0) y += 6;
    table([...(current ? [current] : []), ...columns.slice(i, i + each)]);
  }

  // ---- The broker's notes for the client ----
  const notes = notesForClient(comparison.notes, chosen);
  if (notes.length > 0) {
    heading("Notes");
    for (const n of notes) {
      const peo = n.quoteRequestId === null ? undefined : quoted.find((c) => c.quoteRequestId === n.quoteRequestId)?.peoName;
      const about = [peo, n.area && AREA_LABELS[n.area]].filter(Boolean).join(", ");
      if (about) paragraph(about, 9, "bold");
      paragraph(n.body);
      y += 2;
    }
  }

  // ---- The arithmetic ----
  const worked = [...(current ? [current] : []), ...columns].filter((c) => c.total && c.total.counted.length + c.total.uncounted.length > 0);
  if (worked.length > 0) {
    heading("How the annual totals are worked out");
    for (const c of worked) {
      paragraph(c.name, 9, "bold");
      for (const p of c.total!.counted) paragraph(`${TOTAL_LABELS[p.area]}: ${p.working}`, SIZE);
      for (const p of c.total!.uncounted) paragraph(`${TOTAL_LABELS[p.area]} is not counted: ${p.why}.`, SIZE, "normal", MUTED);
      y += 2;
    }
  }

  heading("About this comparison");
  if (WORDING_IS_DRAFT) paragraph(DRAFT_WORDING_NOTICE, SIZE, "bold", WARN);
  paragraph(CLIENT_COMPARISON_NOTICE[line], SIZE, "normal", MUTED);

  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    font("normal", 7.5);
    ink(MUTED);
    pdf.text(pdfSafe(`${firmName} · Prepared with Nevermore`), MARGIN, PAGE_H - MARGIN + 4);
    pdf.text(`Page ${i} of ${pages}`, PAGE_W - MARGIN, PAGE_H - MARGIN + 4, { align: "right" });
  }
  return { blob: new Blob([pdf.output("blob")], { type: "application/pdf" }), filename: clientComparisonFilename(employer, on), pageCount: pages };
}
