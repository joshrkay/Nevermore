import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/components/PeoRequestForm", () => ({ default: () => <form aria-label="the request form" /> }));

const { default: PeosPage } = await import("./PeosPage");

// The public /peos page (docs/SIGNUP_FLOWS_SPEC.md, W-5): what a PEO receives, the neutrality rule, a sample, and the request. It names no PEO and promises nothing.
const renderPage = () => render(<MemoryRouter><PeosPage /></MemoryRouter>);

describe("PeosPage", () => {
  // Break caught: the page has no heading a PEO can recognise as theirs, or two of them.
  it("is the page for PEOs", () => {
    renderPage();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("A packet your underwriters can work from.");
    expect(screen.getByText("For PEOs")).toBeInTheDocument();
  });

  // Break caught: the page tells a PEO nothing about what it would receive, or links no sample.
  it("says what a PEO receives and links the sample packet", () => {
    renderPage();
    expect(screen.getByText("The same layout, every time")).toBeInTheDocument();
    expect(screen.getByText("Open items are listed, not buried")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sample packet/i })).toHaveAttribute("href", "/manuscript/demo");
  });

  // Break caught: the page leaves out the neutrality rule, so a PEO reads it as a place to buy placement.
  it("says no PEO pays to be listed, ranked or recommended, and who chooses", () => {
    renderPage();
    expect(screen.getByText(/No PEO pays to be listed, ranked or recommended/)).toBeInTheDocument();
    expect(screen.getByText(/The employer chooses which PEOs receive its packet/)).toBeInTheDocument();
  });

  // Break caught: the page reads as an offer of a listing, an agreement or an account, or as a promise of business.
  it("says a request is not a listing, an agreement or an account, and promises no business", () => {
    renderPage();
    expect(screen.getByText(/A request is not a listing, an agreement or an account/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/guarantee|leads for you|we will send you/i);
  });

  // Break caught: the page leaves out who runs the service, which the Terms and the packet both say.
  it("says who runs it and that it is not a PEO, a carrier or an agency", () => {
    renderPage();
    expect(screen.getByText(/Nevermore is a service of Edgar Allan Advisory/)).toBeInTheDocument();
    expect(screen.getByText(/not a PEO, an insurance carrier or an insurance agency/)).toBeInTheDocument();
  });

  // Break caught: the request form is not on the page.
  it("holds the request form", () => {
    renderPage();
    expect(screen.getByRole("form", { name: "the request form" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tell us how you want submissions sent" })).toBeInTheDocument();
  });
});
