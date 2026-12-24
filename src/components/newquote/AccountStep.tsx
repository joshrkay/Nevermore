import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DuplicateWarning } from "@/components/accounts/DuplicateWarning";
import { useAccountDuplicates } from "@/components/accounts/useDuplicates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NewAccountFields, type NewAccountValues } from "./NewAccountFields";
import { ExistingAccount, type ExistingChoice } from "./ExistingAccount";
import { newAccountProblems, splitName } from "@/data/newQuote";
import { carryLine, type PreCheckCarry } from "@/data/preCheck";
import { createAccount } from "@/lib/accountCreateApi";
import { updateAccount, type AccountFields } from "@/lib/accountPageApi";
import { addContact } from "@/lib/contactApi";
import { startBrokerIntake } from "@/lib/brokerIntake";
import { createOpportunity } from "@/lib/opportunityCreateApi";
import { searchRecords } from "@/lib/searchApi";
import { refusedWords } from "@/lib/refusal";

// Step 1 of New quote, the account (CRM-Q2.1, screen 4): the agent types the business's name and sees the accounts that could be it, or keeps "New account".
// "Start the quote" saves it and goes straight on to step 2 in the same dialog (the founder's direction: fewer steps); for an account made here it also starts the intake, since
// a new account has no earlier certified answers to choose from. For an existing account step 2 is where that choice is offered, so it is left to step 2. "Save and close" saves and
// stops, as before.

/** Searching waits for a pause in typing (the menu's search waits the same), and the database answers nothing under two characters (D-240). */
const WAIT_MS = 300;
const MIN_CHARS = 2;

function useDebounced<T>(value: T, ms: number): T {
  const [held, setHeld] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setHeld(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return held;
}

/** Puts the picked industry's NAICS code on the account just made: making an account takes the industry's words only (ADR 0032), so the code is an edit of it. */
async function keepIndustryCode(firmId: string, a: AccountFields, naicsCode: string): Promise<void> {
  // Answered with a conflict, someone changed the account within the second: theirs stands, and the industry's words are on it already.
  await updateAccount(firmId, a.id, {
    name: a.name, tradeName: a.tradeName ?? "", website: a.website ?? "", phone: a.phone ?? "", street: a.street ?? "", city: a.city ?? "", state: a.state ?? "", postalCode: a.postalCode ?? "",
    industry: a.industry ?? "", naicsCode, employees: a.employees, statesOfOperation: a.statesOfOperation, currentProvider: a.currentProvider ?? "",
  }, a.version);
}

export function AccountStep({ firmId, preCheck = null, onSaved, onContinue }: {
  firmId: string;
  /** The pre-check's answers (L-2.4), for a new account only: an account the firm already has keeps its own. */
  preCheck?: PreCheckCarry | null;
  /** Save and close: the opportunity is saved and the flow ends. */
  onSaved: (done: { opportunityId: string }) => void;
  /** Start the quote: the opportunity is saved and the flow goes on to step 2 on it. */
  onContinue: (opportunityId: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [making, setMaking] = useState<NewAccountValues | null>(null);
  const [problems, setProblems] = useState<Partial<Record<string, string>>>({});
  const [choice, setChoice] = useState<ExistingChoice | null>(null);
  const words = useDebounced(typed.trim(), WAIT_MS);
  const found = useQuery({ queryKey: ["new-quote", firmId, "accounts", words], queryFn: () => searchRecords(firmId, words), enabled: words.length >= MIN_CHARS, retry: false, gcTime: 0 });
  const accounts = found.data?.accounts.rows ?? [];
  // While a new account is typed, the database says which of the firm's accounts may be the same business (CRM-S4.2, D-193). It is advice and never stops the save.
  const duplicates = useAccountDuplicates(firmId, { name: making?.name ?? "", website: "", state: making?.state ?? "" });
  // What step 1 has already made, kept across a refused save: Save and close again goes on from here and never makes a second account or contact.
  const made = useRef<{ name?: string; accountId?: string; contactId?: string; codeOwed?: AccountFields }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const makeAll = async (v: NewAccountValues): Promise<string> => {
    if (!made.current.accountId) {
      const account = await createAccount(firmId, {
        name: v.name, tradeName: "", website: "", phone: "", street: "", city: "", state: v.state, postalCode: "", industry: preCheck?.industry ?? "",
        employees: v.employees.trim() === "" ? null : Number(v.employees), statesOfOperation: preCheck?.states ?? [], currentProvider: "", ownerId: null, source: "new_quote",
      });
      made.current = { name: typed.trim(), accountId: account.id, ...(preCheck?.naicsCode ? { codeOwed: account } : {}) };
    }
    if (made.current.codeOwed && preCheck) {
      await keepIndustryCode(firmId, made.current.codeOwed, preCheck.naicsCode);
      delete made.current.codeOwed;
    }
    if (!made.current.contactId) {
      const { firstName, lastName } = splitName(v.contactName);
      const added = await addContact(firmId, made.current.accountId, { firstName, lastName, title: "", email: v.contactEmail.trim(), phone: v.contactPhone.trim(), mobile: "", ownerId: null, isMain: true, doNotEmail: false });
      made.current.contactId = added.contact.id;
    }
    const opportunity = await createOpportunity(firmId, made.current.accountId, {
      name: "PEO search", targetStart: "", employees: v.employees.trim() === "" ? null : Number(v.employees), mainContactId: made.current.contactId, expectedClose: "", value: null, source: "",
      referralPartnerCode: null, nextStep: "", ownerId: null, renewalId: null,
    });
    return opportunity.id;
  };

  const save = async (thenStart: boolean) => {
    setFailure(null);
    if (making) {
      const found = newAccountProblems(making);
      setProblems(found);
      if (Object.keys(found).length > 0) return;
    } else if (!choice) {
      // Said, not ignored: the buttons are there before an account is.
      setFailure(picked ? "The account is still loading. Try again in a moment." : "Choose the account, or choose New account.");
      return;
    }
    setSaving(true);
    // Where the flow goes once the opportunity is saved. A new account's intake is started first; if that is refused the opportunity is still saved, and step 2 offers Start the
    // intake again and says why it was refused, so nothing is lost and no second account is made.
    const done = async (opportunityId: string, startIntake: boolean) => {
      if (!thenStart) return onSaved({ opportunityId });
      if (startIntake) await startBrokerIntake(opportunityId, firmId).catch(() => undefined);
      onContinue(opportunityId);
    };
    try {
      if (making) return await done(await makeAll(making), true);
      if (choice && choice.opportunityId !== "new") return await done(choice.opportunityId, false);
      const opportunity = await createOpportunity(firmId, picked as string, {
        name: (choice as ExistingChoice).newName, targetStart: "", employees: (choice as ExistingChoice).employees, mainContactId: (choice as ExistingChoice).contactId || null, expectedClose: "", value: null, source: "",
        referralPartnerCode: null, nextStep: "", ownerId: null, renewalId: null,
      });
      await done(opportunity.id, false);
    } catch (e) {
      setFailure(refusedWords(e, true) ?? "Couldn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <section aria-label="The account" className="space-y-4">
      {preCheck && <p role="note" className="rounded-md bg-muted p-3 text-sm">{`From your pre-check: ${carryLine(preCheck)}. These go on a new account; an account you already have keeps its own.`}</p>}
      <div className="space-y-1">
        <Label htmlFor="new-quote-business">Business name</Label>
        <Input id="new-quote-business" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      </div>
      {accounts.length > 0 && (
        <ul role="listbox" aria-label="Accounts that could be this business" className="divide-y rounded-md border">
          {accounts.map((a) => (
            <li key={a.id} role="option" aria-selected={picked === a.id} tabIndex={0} onClick={() => { setMaking(null); setFailure(null); setPicked(a.id); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMaking(null); setFailure(null); setPicked(a.id); } }} className="cursor-pointer px-3 py-2">
              <span className="block font-medium">{a.name}</span>
              <span className="block text-xs text-muted-foreground">{a.city && a.state ? `${a.city}, ${a.state}` : a.city ?? a.state}</span>
            </li>
          ))}
        </ul>
      )}
      {/* Keyed by the account: what was chosen on one (its contact, its open opportunity) must never be carried to the next one picked. */}
      {picked && <ExistingAccount key={picked} firmId={firmId} accountId={picked} onChoose={setChoice} />}
      {making && <><NewAccountFields value={making} onChange={setMaking} problems={problems} /><DuplicateWarning found={duplicates} kind="account" /></>}
      <Button type="button" variant="outline" onClick={() => {
        // Another business typed after a refused save is another account: what the first one made isn't its.
        if (made.current.name !== typed.trim()) made.current = {};
        setPicked(null); setChoice(null); setFailure(null); setProblems({}); setMaking({ name: typed.trim(), state: preCheck?.states.length === 1 ? preCheck.states[0] : "", employees: preCheck?.employees ?? "", contactName: "", contactEmail: "", contactPhone: "" });
      }}>New account</Button>
      {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={saving} onClick={() => void save(true)}>Start the quote</Button>
        <Button type="button" variant="outline" disabled={saving} onClick={() => void save(false)}>Save and close</Button>
      </div>
    </section>
  );
}
