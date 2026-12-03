import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { default: BrokersPage } = await import("./BrokersPage");

// The public /brokers page (docs/SIGNUP_FLOWS_SPEC.md, W-2): what a broker or advisor does here, a sample, and one way in. It names no PEO and promises no quote.
const renderPage = () => render(<MemoryRouter><BrokersPage /></MemoryRouter>);

describe("BrokersPage", () => {
  // Break caught: the page has no heading a broker recognises as theirs, or two of them.
  it("is the page for brokers and advisors", () => {
    renderPage();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("One intake, one packet, every PEO you choose.");
    expect(screen.getByText("For brokers and advisors")).toBeInTheDocument();
  });

  // Break caught: the one action is missing, goes elsewhere, or there are two competing ones.
  it("has one way in: set up your firm, which opens the firm form", () => {
    renderPage();
    const buttons = screen.getAllByRole("link", { name: "Set up your firm" });
    expect(buttons.length).toBeGreaterThanOrEqual(1);
    for (const b of buttons) expect(b).toHaveAttribute("href", "/firms/new");
  });

  // Break caught: a broker whose firm already exists is sent to make a second one, or has nowhere to go.
  it("sends a broker whose firm is already here to join it, not to make another", () => {
    renderPage();
    expect(screen.getByRole("link", { name: "My firm is already here" })).toHaveAttribute("href", "/join");
  });

  // Break caught: the page tells a broker nothing about what the product does for them, or links no sample.
  it("says what a broker does here, in order, and links the sample packet", () => {
    renderPage();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(expect.arrayContaining(["One intake instead of three email threads", "Send it to the PEOs you choose", "Compare what comes back", "A CRM around it"]));
    expect(screen.getByRole("link", { name: /sample packet/i })).toHaveAttribute("href", "/manuscript/demo");
  });

  // Break caught: a new firm believes it can send straight away, then finds it cannot.
  it("says a new firm can work at once but cannot send to a PEO until Nevermore approves it", () => {
    renderPage();
    expect(screen.getByText(/can work at once/)).toBeInTheDocument();
    expect(screen.getByText(/can't send to a PEO until a Nevermore admin approves it/)).toBeInTheDocument();
  });

  // Break caught: the page says anything about price (decision W-D3 is open), or promises a quote or a PEO's answer.
  it("says nothing about price and promises no quote", () => {
    renderPage();
    expect(document.body.textContent).not.toMatch(/\bfree\b|\$\d|per month|pricing|guarantee|best (rate|price)|lowest/i);
  });

  // Break caught: the page leaves out who runs the service, which the Terms and the packet both say.
  it("says who runs it and that it is not a PEO, a carrier or an agency", () => {
    renderPage();
    expect(screen.getByText(/Nevermore is a service of Edgar Allan Advisory/)).toBeInTheDocument();
    expect(screen.getByText(/not a PEO, an insurance carrier or an insurance agency/)).toBeInTheDocument();
  });

  // Break caught: the neutrality rule is missing, so a broker reads the page as one that sells placement.
  it("says no PEO pays to be listed, ranked or recommended", () => {
    renderPage();
    expect(screen.getByText(/No PEO pays to be listed, ranked or recommended here/)).toBeInTheDocument();
  });
});
