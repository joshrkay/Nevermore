import { describe, expect, it } from "vitest";
import { oneClickConvertChoice } from "./leadPage";

const lead = (over: Partial<{ name: string; business: string | null; email: string | null; phone: string | null }> = {}) => ({
  name: "Lucia Reyes", business: "Reyes Bakery" as string | null, email: "lucia@reyes.example" as string | null, phone: null as string | null, ...over,
});

describe("oneClickConvertChoice", () => {
  // Catches: one-click Convert sending anything but what the Convert dialog opens with (the same defaults, D-1653), so the two ways to convert make different records.
  it("is the dialog's defaults: a new account, the person as the contact, a PEO search opportunity, no target start", () => {
    expect(oneClickConvertChoice(lead(), 0)).toEqual({
      accountId: null, makeContact: true, firstName: "Lucia", lastName: "Reyes", email: "lucia@reyes.example", phone: "",
      makeOpportunity: true, opportunityName: "Reyes Bakery – PEO search", targetStart: "",
    });
  });

  // Catches: a duplicate account made unseen when the database says the lead may already be one.
  it("is null when an account may be the lead's business, so a person chooses", () => {
    expect(oneClickConvertChoice(lead(), 1)).toBeNull();
  });

  // Catches: a conversion the database must refuse (a contact needs an email or a phone), which the person could not mend with no form open.
  it("is null when the person has neither an email nor a phone, and takes either alone", () => {
    expect(oneClickConvertChoice(lead({ email: null, phone: null }), 0)).toBeNull();
    expect(oneClickConvertChoice(lead({ email: "  ", phone: "" }), 0)).toBeNull();
    expect(oneClickConvertChoice(lead({ email: null, phone: "(503) 555-0142" }), 0)).toMatchObject({ makeContact: true, phone: "(503) 555-0142" });
  });

  // Catches: a contact made for a lead whose name is its business's (no person is named), or that lead blocked for having no email or phone.
  it("makes no contact, and asks for no email or phone, when the lead's name is its business's", () => {
    expect(oneClickConvertChoice(lead({ name: "Reyes Bakery", email: null, phone: null }), 0)).toMatchObject({ makeContact: false, firstName: "", lastName: "" });
  });

  // Catches: the account named for the person when the lead has no business.
  it("names the account and opportunity for the lead when it has no business", () => {
    expect(oneClickConvertChoice(lead({ business: null }), 0)).toMatchObject({ opportunityName: "Lucia Reyes – PEO search" });
  });

  // Catches: a one-word name sent as a first name, which the database takes as the last name alone.
  it("takes a one-word name as the last name alone", () => {
    expect(oneClickConvertChoice(lead({ name: "Lucia" }), 0)).toMatchObject({ firstName: "", lastName: "Lucia" });
  });
});
