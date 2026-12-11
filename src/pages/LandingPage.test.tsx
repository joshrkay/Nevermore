import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const { default: Navbar } = await import("@/components/Navbar");
const { default: LandingPage } = await import("./LandingPage");

// framer-motion's whileInView needs an IntersectionObserver, which jsdom lacks.
beforeAll(() => {
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", NoopObserver);
});

const renderLanding = (entry = "/") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Navbar />
      <LandingPage />
    </MemoryRouter>,
  );

describe("who it's for", () => {
  // The audiences the go-to-market plan chose (docs/GO_TO_MARKET.md, GTM-D7), and none it left out.
  it("names owners, ops leads, and CPAs and fractional CFOs, and not brokers or private-equity associates", () => {
    renderLanding();
    const list = screen.getByRole("heading", { name: "Made for people who need the packet yesterday" }).nextElementSibling as HTMLElement;
    const items = [...list.querySelectorAll("li")].map((li) => li.textContent);
    expect(items).toHaveLength(4);
    expect(items.join(" ")).toMatch(/Business owners/);
    expect(items.join(" ")).toMatch(/Ops leads and office managers/);
    expect(items.join(" ")).toMatch(/CPAs and fractional CFOs/);
    expect(items.join(" ")).not.toMatch(/\bbrokers?\b|\bPE associates\b|private.equity/i);
  });
});

describe("landing page links", () => {
  it("points every in-page link at a section that exists", () => {
    const { container } = renderLanding();
    const anchors = [...container.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
    expect(anchors.length).toBeGreaterThan(0);
    for (const anchor of anchors) {
      const id = anchor.getAttribute("href")!.slice(1);
      expect(document.getElementById(id), `${anchor.textContent} -> #${id}`).not.toBeNull();
    }
  });

  // Break caught: the PEO teaser loses its anchor (old links to /#peo-partners stop working), still says "Partners", or no longer reaches the page for PEOs.
  it("keeps a For PEOs teaser at #peo-partners that opens the page for PEOs", () => {
    renderLanding();
    const section = document.getElementById("peo-partners")!;
    expect(section).toHaveTextContent("For PEOs");
    expect(section).not.toHaveTextContent(/Partners/);
    expect(section.querySelector('a[href="/manuscript/demo"]')).not.toBeNull();
    expect(screen.getByRole("link", { name: "See what PEOs receive →" })).toHaveAttribute("href", "/peos");
  });

  // Break caught: a broker or a PEO has to scroll the page, or open a nav item, to learn the product is for them (docs/SIGNUP_FLOWS_SPEC.md, W-1).
  it("shows a broker and a PEO their doors under the hero, quietly, while the employer's button stays the hero's one primary action", () => {
    renderLanding();
    expect(screen.getAllByRole("link", { name: "Start chatting →" })[0]).toHaveAttribute("href", "/start");
    const doors = screen.getByRole("group", { name: "Not an employer?" });
    expect(within(doors).getByRole("link", { name: "I'm a broker or advisor" })).toHaveAttribute("href", "/brokers");
    expect(within(doors).getByRole("link", { name: "I'm a PEO" })).toHaveAttribute("href", "/peos");
  });

  // Break caught: an employer who was invited by a broker, and arrives without the link, is left to start a new intake that the broker never sees. The link only works at the broker's address.
  it("tells an employer invited by a broker to use the link in the broker's email", () => {
    renderLanding();
    expect(screen.getByText(/Invited by your broker\? Use the link in their email/)).toBeInTheDocument();
  });

  // Break caught: the footer lacks the other doors, or loses the direct way into the firm form that decision D-1848 keeps on the page itself.
  it("lists the doors in the footer too", () => {
    renderLanding();
    const footer = document.querySelector("footer")!;
    expect(within(footer).getByRole("link", { name: "For brokers" })).toHaveAttribute("href", "/brokers");
    expect(within(footer).getByRole("link", { name: "For PEOs" })).toHaveAttribute("href", "/peos");
    expect(within(footer).getByRole("link", { name: "Sign up your firm" })).toHaveAttribute("href", "/firms/new");
  });

  it("scrolls to the section named in the address when the page loads", () => {
    const scrolled: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    try {
      renderLanding("/#peo-partners");
      expect(scrolled).toEqual(["peo-partners"]);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it("ignores a hash that is an auth redirect, not a section", () => {
    const scrolled: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    try {
      renderLanding("/#error=access_denied&error_code=otp_expired");
      renderLanding("/#%E0%A4%A");
      expect(scrolled).toEqual([]);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});
