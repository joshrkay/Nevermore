import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { logoSize } from "@/lib/logoImage";

const h = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), make: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/clientComparisonApi", () => ({ clientComparisonKey: (id: string) => ["c", id], getFirmClientComparison: h.read, saveFirmLogo: h.save }));
vi.mock("@/lib/logoImage", async () => ({ ...(await vi.importActual<object>("@/lib/logoImage")), logoFromFile: h.make }));
const { FirmLogo } = await import("./FirmLogo");
const draw = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FirmLogo firmId="f1" /></QueryClientProvider>);
beforeEach(() => { Object.values(h).forEach((f) => f.mockReset()); h.save.mockResolvedValue(undefined); });

describe("the firm's logo", () => {
  // Catches: an outside firm told its logo goes on a comparison it may not make yet, or never asked for the logo its packets carry (P-3.1).
  it("tells a firm that may not make a client's copy that the logo goes on its packets", async () => {
    h.read.mockResolvedValue({ allowed: false, logo: null });
    draw();
    expect(await screen.findByText(/Printed on the cover of your packets\./)).toBeInTheDocument();
    expect(screen.queryByText(/comparison/)).not.toBeInTheDocument();
  });

  it("saves the picture chosen, shows it, and takes it away", async () => {
    h.read.mockResolvedValue({ allowed: true, logo: null });
    h.make.mockResolvedValue("data:image/png;base64,new");
    draw();
    const user = userEvent.setup();
    await user.upload(await screen.findByLabelText("Choose a PNG or JPEG"), new File(["x"], "logo.png", { type: "image/png" }));
    expect(await screen.findByRole("img", { name: "Your firm's logo" })).toHaveAttribute("src", "data:image/png;base64,new");
    expect(h.save).toHaveBeenCalledWith("f1", "data:image/png;base64,new");
    await user.click(screen.getByRole("button", { name: "Remove the logo" }));
    await waitFor(() => expect(screen.queryByRole("img")).not.toBeInTheDocument());
    expect(h.save).toHaveBeenLastCalledWith("f1", null);
  });

  // Catches: a refused picture drawn as saved, or the reason lost.
  it("says why a picture wasn't saved", async () => {
    h.read.mockResolvedValue({ allowed: true, logo: null });
    h.make.mockRejectedValue(new Error("That picture is over 5 MB. Choose a smaller one."));
    draw();
    await userEvent.setup().upload(await screen.findByLabelText("Choose a PNG or JPEG"), new File(["x"], "logo.png", { type: "image/png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("over 5 MB");
    expect(h.save).not.toHaveBeenCalled();
  });

  it("keeps a picture's shape within the limits and never makes one larger", () => {
    expect(logoSize(1440, 240)).toEqual({ width: 720, height: 120 });
    expect(logoSize(500, 1000)).toEqual({ width: 120, height: 240 });
    expect(logoSize(100, 50)).toEqual({ width: 100, height: 50 });
  });
});
