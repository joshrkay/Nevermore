// What a PEO's underwriting team gets in every packet, said once for the landing page's "For PEO Partners" section and the /peos page. Keep each point true of the PDF the
// prospect sends (src/lib/manuscriptPdf.ts), not just the on-screen page; copy.guard.test.ts keeps it PEO-neutral.
export const PEO_PARTNER_POINTS = [
  {
    title: "The same layout, every time",
    desc: "Company profile, workforce and state breakdown, employee census, dependent tiers, current benefits and underwriting readiness, then the signed certification.",
  },
  {
    title: "Open items are listed, not buried",
    desc: "Underwriting readiness lists the checks that passed and every open item, including answers that were only inferred, are incomplete or conflict, so you know what to ask before you price.",
  },
  {
    title: "Certified by a verified contact",
    desc: "The prospect verifies their email, reviews the data and signs a certification before the packet is generated. Every packet carries a File ID.",
  },
];
