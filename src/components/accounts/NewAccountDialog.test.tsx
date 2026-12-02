import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountError } from "@/lib/accountPageApi";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const createAccount = vi.fn();
vi.mock("@/lib/accountCreateApi", () => ({ createAccount: (...a: unknown[]) => createAccount(...a), listAccountOwners: vi.fn() }));

const { NewAccountDialog } = await import("./NewAccountDialog");

const onCreated = vi.fn();
const open = async (props: { initialName?: string } = {}) => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <NewAccountDialog firmId="f1" onClose={() => {}} onCreated={onCreated} {...props} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  const dialog = await screen.findByRole("dialog", { name: "New account" });
  return { user, dialog };
};

beforeEach(() => {
  createAccount.mockReset().mockResolvedValue({ id: "a9", name: "Harbor Dental East" });
  onCreated.mockReset();
});

describe("New account asks for a name and nothing else", () => {
  // Catches: the long form coming back (13 fields to make an account), so that adding one is slow again.
  it("shows the account name as the only field", async () => {
    const { dialog } = await open();
    expect(within(dialog).getAllByRole("textbox")).toHaveLength(1);
    expect(within(dialog).getByLabelText("Account name")).toBeInTheDocument();
    for (const label of ["Website", "Phone", "State", "Employees", "Owner", "Industry"]) expect(within(dialog).queryByLabelText(label)).not.toBeInTheDocument();
  });

  // Catches: an account made from the name alone being refused for the fields it no longer shows, or made with an owner the form never chose.
  it("makes the account from the name alone, with no owner named so the database makes the person saving it the owner", async () => {
    const { user, dialog } = await open();
    await user.type(within(dialog).getByLabelText("Account name"), "Harbor Dental East");
    await user.click(within(dialog).getByRole("button", { name: "Save account" }));
    await waitFor(() => expect(createAccount).toHaveBeenCalledTimes(1));
    expect(createAccount).toHaveBeenCalledWith("f1", {
      name: "Harbor Dental East", tradeName: "", website: "", phone: "", street: "", city: "", state: "", postalCode: "", industry: "", employees: null, statesOfOperation: [], currentProvider: "", ownerId: null,
    });
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: "a9", name: "Harbor Dental East" }, false));
  });

  // Catches: the name the menu's search typed being lost when New account opens from it.
  it("opens with the name the search typed", async () => {
    const { dialog } = await open({ initialName: "Acme Bakery" });
    expect(within(dialog).getByLabelText("Account name")).toHaveValue("Acme Bakery");
  });

  // Catches: an empty name reaching the database.
  it("makes nothing and says so when the name is empty", async () => {
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole("button", { name: "Save account" }));
    expect(await within(dialog).findByText("Enter the account's name.")).toBeInTheDocument();
    expect(createAccount).not.toHaveBeenCalled();
  });

  // Catches: the way on to a contact lost with the contact's fields: Save and add a contact still opens the new account with the Add a contact form open.
  it("still offers Save and add a contact, which hands the account over with the contact form to open", async () => {
    const { user, dialog } = await open();
    await user.type(within(dialog).getByLabelText("Account name"), "Harbor Dental East");
    await user.click(within(dialog).getByRole("button", { name: "Save and add a contact" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: "a9", name: "Harbor Dental East" }, true));
  });

  // Catches: the database's refusal (a closing firm, Nevermore support) shown as a generic failure, or swallowed.
  it("shows the database's own words when it refuses", async () => {
    createAccount.mockRejectedValue(new AccountError("notAllowed", "You can't add accounts to this firm."));
    const { user, dialog } = await open();
    await user.type(within(dialog).getByLabelText("Account name"), "Harbor Dental East");
    await user.click(within(dialog).getByRole("button", { name: "Save account" }));
    expect(await screen.findByText("You can't add accounts to this firm.")).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
  });
});
