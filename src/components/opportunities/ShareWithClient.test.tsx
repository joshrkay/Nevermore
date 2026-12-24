import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComparedQuote, ComparisonColumn } from "@/lib/quoteComparisonApi";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
const { ShareWithClient } = await import("./ShareWithClient");

const quote = (id: number, expiresOn = "2099-01-01") => ({ id, kind: "firm_offer", expiresOn }) as ComparedQuote;
const columns: ComparisonColumn[] = [
  { quoteRequestId: 1, peoName: "Alder PEO", status: "quoted", quote: quote(11) },
  { quoteRequestId: 2, peoName: "Birch PEO", status: "quoted", quote: quote(12, "2020-01-01") },
  { quoteRequestId: 3, peoName: "Cedar PEO", status: "declined", quote: quote(13) },
  { quoteRequestId: 4, peoName: "Dogwood PEO", status: "quoted", quote: quote(14) },
];
let state: object;
const on = { on: true, has_client: true, shared_at: null, shared_quote_ids: [], choice: null };
const draw = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ShareWithClient firmId="f1" opportunityId="o1" columns={columns} />
  </QueryClientProvider>,
);
beforeEach(() => {
  rpc.mockReset();
  state = on;
  rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "client_quotes_state" ? state : null, error: null }));
});

describe("sharing the quotes with the client", () => {
  // Catches: the button offered before counsel's wording is on file.
  it("draws nothing while it is off", async () => {
    state = { ...on, on: false };
    const { container } = draw();
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("offers only quotes that stand, and shares exactly the ones ticked", async () => {
    const user = userEvent.setup();
    draw();
    await user.click(await screen.findByRole("button", { name: "Share with the client" }));
    expect(screen.getAllByRole("checkbox").map((b) => (b as HTMLInputElement).closest("label")?.textContent)).toEqual(["Alder PEO", "Dogwood PEO"]);
    await user.click(screen.getByRole("checkbox", { name: "Alder PEO" }));
    await user.click(screen.getByRole("button", { name: "Share" }));
    expect(rpc).toHaveBeenCalledWith("share_quotes_with_client", { p_firm_id: "f1", p_opportunity_id: "o1", p_quote_ids: [14] });
  });

  // Catches: a broker who thinks the client sees a revised quote that was never shared.
  it("says what the client sees, that a newer quote is waiting, and which one they want", async () => {
    state = { ...on, shared_at: "2026-12-20T12:00:00Z", shared_quote_ids: [11, 9], choice: { quote_request_id: 1, peo_name: "Alder PEO", chosen_at: "2026-12-21T12:00:00Z" } };
    const user = userEvent.setup();
    draw();
    expect(await screen.findByRole("status")).toHaveTextContent("The client wants Alder PEO's quote");
    expect(screen.getByText(/^The client sees Alder PEO/)).toHaveTextContent("Share again to show it");
    await user.click(screen.getByRole("button", { name: "Stop sharing" }));
    expect(rpc).toHaveBeenCalledWith("share_quotes_with_client", { p_firm_id: "f1", p_opportunity_id: "o1", p_quote_ids: [] });
  });

  it("waits for a client to share with", async () => {
    state = { ...on, has_client: false };
    draw();
    expect(await screen.findByText("You can share the quotes once the client takes up this intake.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
