import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CENSUS_TEMPLATE_COLUMNS } from "@/data/census";
import { INTAKE_FIELDS } from "../../supabase/functions/_shared/intakeSchema";
import StandardPage from "./StandardPage";

const renderPage = () => render(<MemoryRouter><StandardPage /></MemoryRouter>);

describe("StandardPage (R-4.1)", () => {
  // Break caught: a download that points at a file the site doesn't serve.
  it("offers the schema, the template and the sample as files the site serves, and the sample packet", () => {
    renderPage();
    const files = screen.getAllByRole("link").map((a) => a.getAttribute("href")!).filter((h) => h.startsWith("/standard/"));
    expect(files).toHaveLength(4);
    for (const file of files) expect(existsSync(`public${file}`), file).toBe(true);
    expect(screen.getByRole("link", { name: "Sample packet" })).toHaveAttribute("href", "/manuscript/demo");
    expect(screen.getByText("The company and its people are made up.")).toBeInTheDocument();
  });

  // Break caught: a field added to the schema and never shown here.
  it("lists every answer once, and says which are required", () => {
    renderPage();
    const answers = screen.getByRole("region", { name: /^The answers/ });
    for (const f of INTAKE_FIELDS) expect(within(answers).getAllByText(f.key, { selector: "code" }), f.key).toHaveLength(1);
    expect(within(answers).getAllByText("(required)")).toHaveLength(INTAKE_FIELDS.filter((f) => f.required).length);
  });

  it("lists every census column", () => {
    renderPage();
    const census = screen.getByRole("region", { name: "The census columns" });
    for (const c of CENSUS_TEMPLATE_COLUMNS) expect(within(census).getByText(c)).toBeInTheDocument();
  });
});
