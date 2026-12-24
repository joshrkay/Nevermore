import jsPDF from "jspdf";
import { FIT_WORDS, NOT_MET_NOTE } from "@/data/peoCatalog";
import { checkedLine } from "@/data/peoProfiles";
import { CONSENT_DRAFT_LABEL } from "@/data/certification";
import { CHECK_OUTCOME, foldLatin, MANUSCRIPT_SECTIONS, manuscriptFilename, maskDob, NOT_PROVIDED, rowProvenance, type Manuscript, type ManuscriptRow } from "@/data/manuscript";

/** The firm an intake is with, as its packet's cover names it (P-3.1). */
export interface PacketFirm {
  name: string;
  /** A PNG data URL, or null: then the name stands alone. */
  logo: string | null;
}

export interface ManuscriptPdfOptions {
  /** The firm that prepared it; without one it is Nevermore's own. "Prepared with Nevermore" stays in the footer either way. */
  firm?: PacketFirm | null;
  /** Show dates of birth in full. Off unless an authorized workflow turns it on. */
  revealSensitive?: boolean;
  /** Marks the packet as a sample built from fictional data. */
  sample?: boolean;
  /** When the PDF is generated; printed in the footer and set as the file's creation date. Defaults to now. */
  generatedOn?: Date;
  /** Compress page streams. Tests turn this off so the text can be read back. */
  compress?: boolean;
}

export interface ManuscriptPdf {
  blob: Blob;
  filename: string;
  pageCount: number;
}

// US Letter, millimetres.
const PAGE_W = 215.9;
const PAGE_H = 279.4;
const MARGIN = 18;
const HEADER_H = 16; // band above the content on every page
const FOOTER_H = 14; // band below the content on every page
const TOP = MARGIN + HEADER_H;
const BOTTOM = PAGE_H - MARGIN - FOOTER_H;
const CONTENT_W = PAGE_W - MARGIN * 2;
const CELL_PAD_X = 1.8;
const CELL_PAD_Y = 1.6;

type RGB = [number, number, number];
// Nevermore's palette, set for print: warm ink on white, tomato accents. WARN and OK keep at least 4.5:1 on white.
const INK: RGB = [42, 33, 28];
const MUTED: RGB = [98, 87, 79];
const RULE: RGB = [238, 221, 207];
const ACCENT: RGB = [180, 55, 42];
const WARN: RGB = [138, 83, 0];
const OK: RGB = [27, 115, 71];
const HEAD_FILL: RGB = [255, 240, 229];
const FLAG_FILL: RGB = [255, 243, 212]; // a census row with a note: pale amber, apart from the peach header fill
const WATERMARK: RGB = [247, 228, 212]; // a faint warm tint on white

/** The packet's print palette and page, for the other files made beside it (a PEO's supplement). */
export const PACKET_STYLE = { INK, MUTED, RULE, ACCENT, WARN, PAGE_W, PAGE_H, MARGIN } as const;

/** The packet's name in the running header of every page. */
const RUNNING_TITLE = "Underwriting packet";

// jsPDF's built-in fonts only cover Latin-1 and a few Windows-1252 extras. Anything else would
// print as garbage, so fold accents to ASCII and replace what remains with "?".
const CP1252_EXTRAS = "•–—‘’“”…€™";
export function pdfSafe(text: string): string {
  let out = "";
  for (const ch of text.normalize("NFC")) {
    const code = ch.codePointAt(0)!;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || CP1252_EXTRAS.includes(ch)) {
      out += ch;
    } else if (ch === "\n") {
      out += "\n";
    } else {
      const base = foldLatin(ch).normalize("NFKD").replace(/[̀-ͯ]/g, "");
      out += /^[\x20-\x7e]+$/.test(base) ? base : "?";
    }
  }
  return out;
}

interface Column {
  header: string;
  width: number; // mm
  align?: "left" | "right";
  mono?: boolean;
}

/** The version line printed on the packet: "v2 · data version 17", or what stands in for it. */
const versionLine = (m: Manuscript, sample: boolean) =>
  m.version ? `v${m.version}${m.dataVersion ? ` · data version ${m.dataVersion}` : ""}` : sample ? "Sample" : "Not recorded";

/** Lays out the manuscript on US Letter pages with text that stays selectable and searchable. */
export function buildManuscriptPdf(m: Manuscript, opts: ManuscriptPdfOptions = {}): ManuscriptPdf {
  const reveal = opts.revealSensitive === true;
  const generatedOn = opts.generatedOn ?? new Date();
  const generated = generatedOn.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const version = versionLine(m, opts.sample === true);
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "letter", compress: opts.compress !== false });
  pdf.setProperties({
    title: pdfSafe(`${opts.sample ? "Sample underwriting packet" : "Underwriting packet"} — ${m.companyName} (${m.fileId}, ${version})`),
    subject: pdfSafe(`Underwriting packet ${m.fileId} ${version}, certified ${m.date}`),
    author: pdfSafe(opts.firm?.name ?? "Nevermore"),
    creator: "Nevermore",
  });
  // The file's own creation date, set explicitly so it is the generation time and not whatever jsPDF defaults to.
  if (typeof (pdf as { setCreationDate?: (d: Date) => unknown }).setCreationDate === "function") {
    (pdf as unknown as { setCreationDate: (d: Date) => unknown }).setCreationDate(generatedOn);
  }

  let y = TOP;

  const setInk = (c: RGB) => pdf.setTextColor(c[0], c[1], c[2]);
  const font = (style: "normal" | "bold" | "italic", size: number, family: "helvetica" | "courier" = "helvetica") => {
    pdf.setFont(family, style);
    pdf.setFontSize(size);
  };
  const lineHeight = (size: number) => size * 0.3528 * 1.35; // pt → mm, with leading
  const wrap = (text: string, width: number) => pdf.splitTextToSize(pdfSafe(text), width) as string[];
  const newPage = () => {
    pdf.addPage();
    y = TOP;
  };
  const ensure = (needed: number) => {
    if (y + needed > BOTTOM) newPage();
  };

  // A large, light, diagonal "DRAFT" centred on the band [top, top + height] of this page. Drawn before what it
  // sits under, so the text over it stays legible with no transparency.
  const draftWatermark = (top: number, height: number) => {
    const size = 96;
    const angle = 24;
    font("bold", size);
    setInk(WATERMARK);
    const w = pdf.getTextWidth("DRAFT");
    const capH = size * 0.3528 * 0.72;
    const rad = (angle * Math.PI) / 180;
    const cx = MARGIN + CONTENT_W / 2;
    const cy = top + height / 2;
    // jsPDF rotates about the baseline's start, counter-clockwise: offset it so the word's centre lands on (cx, cy).
    pdf.text("DRAFT", cx - (w / 2) * Math.cos(rad) + (capH / 2) * Math.sin(rad), cy + (w / 2) * Math.sin(rad) + (capH / 2) * Math.cos(rad), { angle });
  };

  const paragraph = (text: string, size = 9, style: "normal" | "bold" | "italic" = "normal", color: RGB = INK, gap = 2) => {
    font(style, size);
    setInk(color);
    const lh = lineHeight(size);
    for (const line of wrap(text, CONTENT_W)) {
      ensure(lh);
      pdf.text(line, MARGIN, y + lh * 0.75);
      y += lh;
    }
    y += gap;
  };

  const sectionHeading = (title: string, keepWith = 28) => {
    ensure(12 + keepWith); // never leave a heading stranded at the foot of a page
    y += 4;
    pdf.setDrawColor(...ACCENT);
    pdf.setLineWidth(0.9);
    pdf.line(MARGIN, y, MARGIN, y + 6);
    font("bold", 12);
    setInk(INK);
    pdf.text(pdfSafe(title), MARGIN + 3, y + 4.6);
    y += 9;
  };

  // A sub-heading stays with what follows it: at least `keepWith` mm of its content comes on the same page.
  const subheading = (text: string, keepWith = 14) => {
    ensure(6 + keepWith);
    font("bold", 8);
    setInk(MUTED);
    pdf.text(pdfSafe(text.toUpperCase()), MARGIN, y + 3);
    y += 6;
  };

  /**
   * Draws a table whose rows never split across pages and whose header repeats on each new page.
   * Cell text wraps inside its column, so nothing is clipped or overlaps its neighbour.
   */
  const table = (columns: Column[], rows: string[][], opts: { header?: boolean; flagged?: Set<number>; wrapHeadings?: boolean } = {}) => {
    const showHeader = opts.header !== false;
    const size = 8.5;
    const lh = lineHeight(size);

    const drawHeader = () => {
      font("bold", size);
      // With `wrapHeadings` a heading wraps inside its column, as a cell does, so a long one never runs into its
      // neighbour (the tables of rows, whose columns are sized by content). Otherwise it prints on one line.
      const headings = columns.map((col) => (opts.wrapHeadings ? wrap(col.header, col.width - CELL_PAD_X * 2) : [pdfSafe(col.header)]));
      const h = Math.max(...headings.map((lines) => lines.length)) * lh + CELL_PAD_Y * 2;
      ensure(h);
      pdf.setFillColor(...HEAD_FILL);
      pdf.rect(MARGIN, y, CONTENT_W, h, "F");
      setInk(MUTED);
      let x = MARGIN;
      columns.forEach((col, i) => {
        const tx = col.align === "right" ? x + col.width - CELL_PAD_X : x + CELL_PAD_X;
        headings[i].forEach((line, n) => pdf.text(line, tx, y + CELL_PAD_Y + lh * (n + 0.75), { align: col.align === "right" ? "right" : "left" }));
        x += col.width;
      });
      y += h;
    };

    if (showHeader) {
      // Keep the header with at least the first row.
      ensure(lh * 2 + CELL_PAD_Y * 4);
      drawHeader();
    }

    rows.forEach((row, rowIndex) => {
      font("normal", size);
      const cells = row.map((text, i) => wrap(text, columns[i].width - CELL_PAD_X * 2));
      const lines = Math.max(...cells.map((c) => c.length));
      const h = lines * lh + CELL_PAD_Y * 2;
      if (y + h > BOTTOM) {
        newPage();
        if (showHeader) drawHeader();
      }
      if (opts.flagged?.has(rowIndex)) {
        pdf.setFillColor(...FLAG_FILL);
        pdf.rect(MARGIN, y, CONTENT_W, h, "F");
      }
      let x = MARGIN;
      cells.forEach((cellLines, i) => {
        const col = columns[i];
        font("normal", size, col.mono ? "courier" : "helvetica");
        setInk(INK);
        const tx = col.align === "right" ? x + col.width - CELL_PAD_X : x + CELL_PAD_X;
        cellLines.forEach((line, li) => {
          pdf.text(line, tx, y + CELL_PAD_Y + lh * 0.75 + li * lh, { align: col.align === "right" ? "right" : "left" });
        });
        x += col.width;
      });
      y += h;
      pdf.setDrawColor(...RULE);
      pdf.setLineWidth(0.15);
      pdf.line(MARGIN, y, MARGIN + CONTENT_W, y);
    });
    y += 3;
  };

  // A value whose answers conflict says so wherever the web Manuscript shows its red chip; a reader of
  // the printed packet would otherwise take it as settled. A field an advisor verified is settled
  // (buildManuscript shows it confirmed), so it is not marked, unless it is a required answer in conflict.
  const keyValues = (rows: ManuscriptRow[]) =>
    table(
      [
        { header: "", width: 58 },
        { header: "", width: CONTENT_W - 58 },
      ],
      rows.map((row) => [
        row[0],
        rowProvenance(row, m.provenance)?.status === "conflicting" ? `${row[1]} (unresolved — see open items)` : row[1],
      ]),
      { header: false },
    );

  // ---------- Title block ----------
  if (opts.firm?.logo) {
    try {
      const p = pdf.getImageProperties(opts.firm.logo);
      const scale = Math.min(50 / p.width, 16 / p.height);
      pdf.addImage(opts.firm.logo, "PNG", MARGIN, y, p.width * scale, p.height * scale);
      y += p.height * scale + 5;
    } catch (err) {
      // A picture that can't be drawn leaves the firm's name to stand alone; the packet is still made.
      console.error("Couldn't draw the firm's logo on the packet:", err);
    }
  }
  font("bold", 22);
  setInk(INK);
  pdf.text(opts.sample ? "Sample underwriting packet" : "Underwriting packet", MARGIN, y + 7);
  y += 11;
  font("normal", 9);
  setInk(MUTED);
  pdf.text(pdfSafe(`${opts.firm?.name ?? "Nevermore"} · ${opts.sample ? "Fictional data" : "Certified"}`), MARGIN, y + 3);
  y += 9;

  if (opts.sample) {
    paragraph("This is a sample packet built from fictional data.", 9, "bold", WARN, 3);
  }

  keyValues([
    ...(m.submittedTo ? ([["Prepared For", m.submittedTo]] as [string, string][]) : []),
    ["Prepared By", opts.firm?.name ?? "Nevermore · Lenore"],
    [m.signer ? "Certified" : "Date", m.date],
    ["Version", version],
    ["Generated", generated],
    ["File ID", m.fileId],
    ...(m.advisorReview
      ? ([["Advisor Version", `v${m.advisorReview.version} · reviewed by Nevermore`]] as [string, string][])
      : opts.sample
        ? []
        : // The prospect's own copy: it can't be mistaken for the advisor-reviewed final version.
          ([["Review", "As certified, before advisor review"]] as [string, string][])),
    ["Prospect", m.companyName],
    ["Sensitive Fields", reveal ? "Shown in full" : "Masked (dates of birth show year only)"],
  ]);

  // A section's answers that are tables of rows (owners and officers and the like), each under a subheading,
  // its columns sharing the page's width.
  const tablesOf = (section: Manuscript["tables"][number]["section"]) => {
    for (const t of m.tables.filter((each) => each.section === section)) {
      subheading(t.title);
      const dob = t.dobColumn;
      const rows = dob === undefined || reveal ? t.rows : t.rows.map((row) => row.map((v, i) => (i === dob && v !== NOT_PROVIDED ? maskDob(v) : v)));
      // A column of figures or short words is as wide as its longest heading or cell needs; the columns of
      // longer text (duties, a question, an explanation) share what is left, by how much they hold.
      const longest = t.columns.map((header, i) => Math.max(header.length, ...rows.map((row) => row[i].length)));
      const SHORT = 16;
      const wanted = longest.map((n) => Math.min(n, SHORT) * 1.75 + CELL_PAD_X * 2);
      // A table with many columns can want more than the page has: every column then gives way in proportion,
      // and its heading or cells wrap.
      const fit = Math.min(1, CONTENT_W / wanted.reduce((sum, w) => sum + w, 0));
      const floor = wanted.map((w) => w * fit);
      const spare = Math.max(0, CONTENT_W - floor.reduce((sum, w) => sum + w, 0));
      const long = longest.map((n) => (n > SHORT ? Math.min(n, 60) : 0));
      const share = long.some((n) => n > 0) ? long : floor;
      const total = share.reduce((sum, w) => sum + w, 0);
      table(t.columns.map((header, i) => ({ header, width: floor[i] + (spare * share[i]) / total })), rows, { wrapHeadings: true });
    }
  };

  // ---------- 1 Company ----------
  sectionHeading(MANUSCRIPT_SECTIONS.company);
  keyValues(m.companyRows);

  // ---------- 2 Workforce ----------
  sectionHeading(MANUSCRIPT_SECTIONS.workforce);
  keyValues(m.workforceRows);

  // ---------- 3 Census ----------
  sectionHeading(MANUSCRIPT_SECTIONS.census);
  if (m.census.length === 0) {
    paragraph("No employee census captured yet.", 9, "normal", MUTED);
  } else {
    const columns: Column[] = [
      { header: "#", width: 8 },
      { header: "Name", width: 30 },
      { header: "DOB", width: 21, mono: true },
      { header: "St", width: 10 },
      { header: "Title", width: 26 },
      { header: "Salary", width: 21, align: "right" },
      { header: "Type", width: 11 },
      { header: "Coverage Tier", width: 25 },
      // Wide enough for a four-digit class code in the monospaced face.
      { header: "Class", width: 14, mono: true },
      { header: "Note", width: CONTENT_W - 166 },
    ];
    const notes: string[] = [];
    const flagged = new Set<number>();
    const rows = m.census.map((e, i) => {
      let noteRef = "—";
      if (e.flag) {
        notes.push(`${i + 1}. ${e.name}: ${e.flag}`);
        flagged.add(i);
        noteRef = `See ${notes.length}`;
      }
      const dob = !reveal && e.dob !== NOT_PROVIDED ? maskDob(e.dob) : e.dob;
      return [String(i + 1), e.name, dob, e.state, e.title, e.salary, e.classification, e.tier, e.classCode === NOT_PROVIDED ? "—" : e.classCode, noteRef];
    });
    table(columns, rows, { flagged });
    if (notes.length > 0) {
      subheading("Census notes");
      notes.forEach((n) => paragraph(n, 8.5, "normal", WARN, 1));
    }
  }

  tablesOf("workforce");

  // ---------- 4 Dependents ----------
  sectionHeading(MANUSCRIPT_SECTIONS.dependents);
  table(
    [
      { header: "Tier", width: CONTENT_W - 70 },
      { header: "Employees", width: 40, align: "right" },
      { header: "%", width: 30, align: "right" },
    ],
    [
      ...m.dependentTiers.map((t) => [t.tier, String(t.count), t.pct]),
      ["Total Dependents", m.totalDependents, ""],
    ],
  );
  paragraph("Dependent figures are self-reported. Actual election rates may vary at open enrollment.", 8.5, "italic", MUTED);

  tablesOf("dependents");

  // ---------- 5 Locations ----------
  sectionHeading(MANUSCRIPT_SECTIONS.locations);
  keyValues(m.locationRows);
  subheading("State breakdown");
  if (m.states.length === 0) {
    paragraph("No states captured yet.", 9, "normal", MUTED);
  } else {
    table(
      [
        { header: "State", width: 30 },
        { header: "Employees", width: 40 },
        { header: "W/C System", width: CONTENT_W - 70 },
      ],
      m.states.map((s) => [s.state, s.count, s.system]),
    );
  }

  // ---------- 6 Payroll ----------
  sectionHeading(MANUSCRIPT_SECTIONS.payroll);
  keyValues(m.payrollRows);
  tablesOf("payroll");

  // ---------- 7 Benefits ----------
  sectionHeading(MANUSCRIPT_SECTIONS.benefits);
  keyValues(m.benefitsRows);
  tablesOf("benefits");

  // ---------- 8 Workers' comp ----------
  sectionHeading(MANUSCRIPT_SECTIONS.workersComp);
  keyValues(m.workersCompRows);
  tablesOf("workers_comp");

  // ---------- 9 Operations ----------
  sectionHeading(MANUSCRIPT_SECTIONS.operations);
  keyValues(m.operationsRows);

  // ---------- 10 Documents ----------
  sectionHeading(MANUSCRIPT_SECTIONS.documents, 16);
  if (m.documents === null) {
    paragraph(opts.sample ? "No documents in the sample." : "Documents were not recorded with this certification.", 9, "normal", MUTED);
  } else if (m.documents.length === 0) {
    paragraph("No documents were uploaded with this submission.", 9, "normal", MUTED);
  } else {
    table(
      [
        { header: "Document", width: CONTENT_W - 90 },
        { header: "Kind", width: 50 },
        { header: "Status", width: 40 },
      ],
      m.documents.map((d) => [d.name, d.category, d.status]),
    );
  }

  // ---------- 11 Readiness ----------
  sectionHeading(MANUSCRIPT_SECTIONS.readiness);
  subheading("Confirmed");
  if (m.resolved.length === 0) paragraph("Nothing confirmed yet.", 9, "normal", MUTED);
  m.resolved.forEach((item) => paragraph(`•  ${item}`, 9, "normal", INK, 1));
  y += 2;
  subheading("Eligibility checks");
  m.checks.forEach((c) => {
    // A check of the PEO's rules says its outcome as every eligibility check does, and when its rule was checked.
    const word = c.ofPeoRule ? FIT_WORDS[CHECK_OUTCOME[c.status]] : c.status === "pass" ? "Passes" : c.status === "fail" ? "Not met" : "Not yet verified";
    const dated = c.checkedOn ? ` · ${checkedLine(c.checkedOn, !!c.stale)}` : "";
    paragraph(`•  ${c.label} — ${word}${dated}`, 9, "normal", c.status === "pass" ? OK : c.status === "fail" ? WARN : MUTED, 1);
  });
  if (m.checks.some((c) => c.status === "fail")) paragraph(NOT_MET_NOTE, 9, "normal", WARN, 1);
  if (m.checksNote) paragraph(m.checksNote, 9, "normal", WARN, 1);
  if (m.open.length > 0) {
    y += 2;
    subheading("Open items");
    m.open.forEach((item) => paragraph(`•  ${item}`, 9, "normal", WARN, 1));
  }

  // The prospect certified their own values; say plainly which ones an advisor changed since.
  if (m.advisorReview && m.advisorReview.corrections.length > 0) {
    y += 2;
    subheading("Advisor corrections", 24);
    paragraph(
      "These values were corrected and verified by Nevermore after the prospect certified this submission. The prospect certified the original values shown.",
      8.5,
      "italic",
      MUTED,
      2,
    );
    table(
      [
        { header: "Field", width: 40 },
        { header: "Certified by prospect", width: 42 },
        { header: "Corrected to", width: 42 },
        { header: "Reason", width: CONTENT_W - 124 },
      ],
      m.advisorReview.corrections.map((c) => [c.label, c.prospectValue, c.advisorValue, c.reason || "—"]),
    );
  }

  // ---------- 12 Certification ----------
  // Kept together on one page: a signature block split across pages isn't a signature block.
  const consentLines = m.signer ? wrap(m.signer.consent.replace(/\n+/g, " "), CONTENT_W - 8) : [];
  // Consent wording counsel hasn't approved is marked where it is printed (C-2.4, D3), as the web page marks it.
  const draftNote = m.signer?.consentDraft ? `Consent wording ${m.signer.consentVersion ?? "not recorded"} · ${CONSENT_DRAFT_LABEL}` : null;
  const certHeight = 84 + consentLines.length * lineHeight(9) + (draftNote ? lineHeight(8) + 1.5 : 0);
  ensure(certHeight);
  if (draftNote) draftWatermark(y, certHeight);
  y += 4;
  pdf.setDrawColor(...ACCENT);
  pdf.setLineWidth(0.5);
  pdf.line(MARGIN, y, MARGIN + CONTENT_W, y);
  y += 6;
  font("bold", 12);
  setInk(INK);
  pdf.text(pdfSafe(MANUSCRIPT_SECTIONS.certification), MARGIN, y + 3);
  y += 9;
  paragraph(
    `Authorized representative of ${m.companyName} has reviewed and confirmed accuracy of this submission through Edgar Allan Advisory's intake process.`,
    9,
    "normal",
    MUTED,
    3,
  );
  keyValues([
    ["Name", m.signer?.name || "[Full Name]"],
    ["Role", m.signer?.title || "[Role]"],
    ["Company", m.companyName],
    ["Signed", m.signer?.signedAtFull ?? "—"],
    ["File ID", m.fileId],
    ["Certification", version],
  ]);
  if (m.signer) {
    subheading("Consent");
    if (draftNote) paragraph(draftNote, 8, "bold", WARN, 1.5);
    paragraph(m.signer.consent.replace(/\n+/g, " "), 9, "italic", INK, 3);
    paragraph(`Signed electronically by ${m.signer.name} on ${m.signer.signedAtFull}.`, 9, "normal", MUTED, 3);
  } else {
    paragraph("Signed: ________________________      Date: _______________", 9, "normal", MUTED, 3);
  }
  paragraph(
    "Data note: Information collected here constitutes employer HR records, not Protected Health Information under HIPAA. PHI protections apply upon enrollment submission to a health plan carrier.",
    8,
    "normal",
    MUTED,
  );

  // ---------- Running header and footer ----------
  const pageCount = pdf.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    pdf.setPage(p);
    font("bold", 8);
    setInk(MUTED);
    pdf.text(RUNNING_TITLE, MARGIN, MARGIN + 4);
    font("normal", 8);
    const right = pdfSafe(`File ID ${m.fileId} · ${version}`);
    const rightW = pdf.getTextWidth(right);
    pdf.text(right, PAGE_W - MARGIN, MARGIN + 4, { align: "right" });
    // The company name sits between the title and the reference, shortened before it can run into either.
    const titleW = pdf.getTextWidth(RUNNING_TITLE) + 4;
    let company = pdfSafe(m.companyName);
    const room = CONTENT_W - titleW - rightW - 6;
    while (company.length > 1 && pdf.getTextWidth(company) > room) company = company.slice(0, -2).trimEnd() + "…";
    if (room > 10) pdf.text(company, MARGIN + titleW, MARGIN + 4);
    pdf.setDrawColor(...RULE);
    pdf.setLineWidth(0.2);
    pdf.line(MARGIN, MARGIN + 7, PAGE_W - MARGIN, MARGIN + 7);

    const footY = PAGE_H - MARGIN;
    pdf.line(MARGIN, footY - 6, PAGE_W - MARGIN, footY - 6);
    font("normal", 7.5);
    const left = pdfSafe(`${opts.firm ? "Prepared with Nevermore" : "Nevermore"} · ${m.fileId} · ${version} · ${m.companyName} · Generated ${generated}`);
    const pageLabel = `Page ${p} of ${pageCount}`;
    const pageW = pdf.getTextWidth(pageLabel);
    const footRoom = CONTENT_W - pageW - 6;
    let leftText = left;
    // Shorten with an ellipsis rather than letting a long company name run into the page number.
    while (leftText.length > 1 && pdf.getTextWidth(leftText) > footRoom) leftText = leftText.slice(0, -2).trimEnd() + "…";
    pdf.text(leftText, MARGIN, footY - 1.5);
    pdf.text(pageLabel, PAGE_W - MARGIN, footY - 1.5, { align: "right" });
  }

  return {
    blob: pdf.output("blob"),
    filename: manuscriptFilename(m.fileId, m.companyName === "[Company name not provided]" ? null : m.companyName, {
      version: m.version,
      date: m.certifiedAt,
    }),
    pageCount,
  };
}
