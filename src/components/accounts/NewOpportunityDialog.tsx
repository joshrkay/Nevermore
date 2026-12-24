import { useEffect, useRef, type MutableRefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Field, FormActions, SaveRefused, SelectInput, useAlternateFlag, useAlternateSave, useWorkspaceForm, WorkspaceForm } from "@/components/workspace/form";
import { LINE_LABELS, lineOf, QUOTE_LINES } from "@/data/lines";
import { dollarsOf, newOpportunitySchema, OPPORTUNITY_SOURCES, suggestedOpportunityName, suggestedRenewalName } from "@/data/opportunityFields";
import { useAuth } from "@/hooks/useAuth";
import { createOpportunity, getNewOpportunityContext, type MadeOpportunity, type NewOpportunityContext } from "@/lib/opportunityCreateApi";
import { Refusal, isRefused } from "@/lib/refusal";

// New opportunity (story CRM-A2.3, screen 25): a form over an account's page, opened from its header and its Opportunities tab (D-436). The account is filled in and
// is not a choice (an opportunity is moved to another account by a move, CRM-A2.2). The database decides who may add one, an archived account, a closing firm,
// Nevermore support, the owner (the level rule, D-209), the source and every field (D-29); this form says what it can itself and shows the database's own words
// for the rest. The stage is Qualifying and cannot be changed (D-409): with no intake it is the only stage there is. Saving hands the new opportunity to the page,
// which opens its own page (D-442).
//
// "Save and start the quote" (D-441, #242) saves the same way and has the page open New quote at the new opportunity's step 2 instead. Opened from an account's
// "Start a quote" (`startQuote`), it is the form's one save. "Start from last year's certified answers" is offered at that step 2, where every way into New quote
// lands, not here (docs/BROKER_CRM_BUILD.md "Ways into New quote").

/**
 * "Start the renewal" (CRM-A2.4b, D-449): the renewal this form starts. The form opens filled in (name "<Month YYYY> renewal", target start the renewal's date,
 * source Renewal, employees and main contact from the account) and the save links the opportunity to the renewal in the same step.
 */
export interface StartingRenewal {
  id: string;
  /** The renewal's day, YYYY-MM-DD. */
  renewsOn: string;
}

/**
 * The form in a dialog over an account. `onCreated` runs once the opportunity is made (the page opens it, or New quote at it when `startQuote`); `onClose` closes
 * the form. `renewal` opens it as Start the renewal; `startQuote` as an account's Start a quote, whose one save is "Save and start the quote".
 */
export function NewOpportunityDialog({ firmId, accountId, person = "You", renewal, startQuote = false, toSend = false, onClose, onCreated, onRenewalTaken }: {
  firmId: string;
  accountId: string;
  renewal?: StartingRenewal;
  startQuote?: boolean;
  /** Opened from Send to client (D-2671): its one save is "Save and send to client". */
  toSend?: boolean;
  /** The person's own name, for the owner choice if the firm's people are not in the answer. */
  person?: string;
  onClose: () => void;
  /** `startQuote` is true after "Save and start the quote": the page opens New quote at the opportunity. */
  onCreated: (made: MadeOpportunity, startQuote: boolean) => void;
  /** The database says the renewal is done or already worked (someone else started it first): the page asks for its renewals again so the stale link goes. */
  onRenewalTaken?: () => void;
}) {
  const context = useQuery({ queryKey: ["new-opportunity", firmId, accountId, "context"], queryFn: () => getNewOpportunityContext(firmId, accountId), retry: false, gcTime: 0 });
  const data = context.data;
  const closer = useRef<(() => void) | null>(null);
  return (
    // Closing the dialog any way but Cancel (its close button, a click outside, Escape) goes through the form's own question when the form is open.
    <Dialog open onOpenChange={(next) => { if (!next) (closer.current ?? onClose)(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">{renewal ? "Start the renewal" : startQuote ? "Start a quote" : toSend ? "Send to client" : "New opportunity"}</DialogTitle>
          <DialogDescription>
            {data ? (startQuote ? `On ${data.account.name}: the opportunity first, then New quote opens at its intake.` : toSend ? `On ${data.account.name}: the opportunity first, then your client's link.` : `On ${data.account.name}`)
              : renewal ? "Start the renewal on this account." : "Start a search on this account."}
          </DialogDescription>
        </DialogHeader>
        {context.isError && !data ? (
          <div role="alert" className="space-y-3 text-sm">
            <p>{(context.error as Error).message || "Couldn't load the account."}</p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => void context.refetch()}>Try again</Button>
              <Button type="button" variant="outline" onClick={onClose}>Close</Button>
            </div>
          </div>
        ) : !data ? (
          <p role="status" className="text-sm text-muted-foreground">Loading the account…</p>
        ) : data.account.archived ? (
          <div className="space-y-3 text-sm">
            <p role="alert">This account is archived. Nothing can be added to it.</p>
            <Button type="button" variant="outline" onClick={onClose}>Close</Button>
          </div>
        ) : (
          <NewOpportunityForm firmId={firmId} accountId={accountId} person={person} renewal={renewal} startQuote={startQuote} toSend={toSend} context={data} onClose={onClose} onCreated={onCreated} onRenewalTaken={onRenewalTaken} closer={closer} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The owner rule's words (opportunity_create's 42501 for an owner the person may not give it to). Any other 42501, such as a removed member's "not a member", is about the whole form. */
const OWNER_RULE = /only for yourself/i;

/** The field a refusal's words are about, so they show under it; none for words about the whole form. */
const fieldOf = (message: string): string | undefined => {
  if (/the owner\b|for yourself|someone who can see/i.test(message)) return "owner";
  if (/source/i.test(message)) return "source";
  if (/referral partner/i.test(message)) return "referral_partner";
  if (/contact of this account/i.test(message)) return "main_contact";
  if (/opportunity's name|a name/i.test(message)) return "name";
  if (/value/i.test(message)) return "value";
  if (/employees/i.test(message)) return "employees";
  if (/next step/i.test(message)) return "next_step";
  return undefined;
};

function NewOpportunityForm({ firmId, accountId, person, renewal, startQuote, toSend, context, onClose, onCreated, onRenewalTaken, closer }: {
  firmId: string; accountId: string; person: string; renewal?: StartingRenewal; startQuote: boolean; toSend: boolean; context: NewOpportunityContext; onClose: () => void;
  onCreated: (made: MadeOpportunity, startQuote: boolean) => void; onRenewalTaken?: () => void;
  closer: MutableRefObject<(() => void) | null>;
}) {
  // Set for the length of "Save and start the quote" only (see useAlternateSave); any other save leaves it false.
  const thenQuote = useAlternateFlag();
  const { user } = useAuth();
  const me = user?.id ?? "";
  // The people the database lets this person give the opportunity to, the person first. If they are not among them (the answer should always hold them), they are
  // offered by name, which is always allowed.
  const mine = context.owners.find((o) => o.id === me) ?? { id: me, name: person };
  const owners = [mine, ...context.owners.filter((o) => o.id !== me)];
  // The name follows the target start until the person types in it (D-438).
  const nameTyped = useRef(false);

  const api = useWorkspaceForm({
    schema: newOpportunitySchema,
    defaultValues: {
      name: renewal ? suggestedRenewalName(renewal.renewsOn) : suggestedOpportunityName(""), target_start: renewal ? renewal.renewsOn : "", employees: context.account.employees === null ? "" : String(context.account.employees),
      main_contact: context.mainContact?.id ?? "", expected_close: "", value: "", source: renewal ? "Renewal" : "", referral_partner: "", owner: me, next_step: "",
      line: "peo",
    },
    save: async (values) => {
      const v = values as Record<string, string>;
      const andQuote = startQuote || thenQuote.current;
      try {
        return { andQuote, made: await createOpportunity(firmId, accountId, {
          name: v.name,
          targetStart: v.target_start,
          employees: v.employees === "" ? null : Number(v.employees),
          mainContactId: v.main_contact || null,
          expectedClose: v.expected_close,
          value: dollarsOf(v.value),
          source: v.source,
          // A partner goes only with Referral (the database refuses it with any other source).
          referralPartnerCode: v.source === "Referral" && v.referral_partner !== "" ? v.referral_partner : null,
          nextStep: v.next_step,
          ownerId: v.owner || null,
          renewalId: renewal?.id ?? null,
          line: lineOf(v.line),
        }) };
      } catch (e) {
        if (e instanceof Refusal && e.kind === "renewalTaken") onRenewalTaken?.();
        if (isRefused(e)) throw new SaveRefused(e.message, e.kind === "notAllowed" ? (OWNER_RULE.test(e.message) ? "owner" : undefined) : e.kind === "invalid" ? fieldOf(e.message) : undefined);
        throw e;
      }
    },
    onSaved: ({ made, andQuote }) => {
      toast.success("Opportunity created");
      onCreated(made, andQuote);
    },
    failureMessage: "Couldn't save the opportunity. Check your connection and try again.",
    onCancel: onClose,
  });
  useEffect(() => {
    closer.current = () => api.requestClose(onClose);
    return () => { closer.current = null; };
  });
  const runThenQuote = useAlternateSave(thenQuote, api);

  const source = api.form.watch("source");
  return (
    <WorkspaceForm
      api={api}
      aria-label={renewal ? "Start the renewal" : startQuote ? "Start a quote" : toSend ? "Send to client" : "New opportunity"}
      actions={startQuote ? <FormActions submitLabel="Save and start the quote" savingLabel="Saving…" /> : toSend ? <FormActions submitLabel="Save and send to client" savingLabel="Saving…" /> : (
        <FormActions
          submitLabel="Save opportunity"
          savingLabel="Saving…"
          between={(
            <Button type="button" variant="outline" className="h-11 rounded-md" disabled={api.saving} aria-disabled={api.offline || undefined} onClick={() => void runThenQuote()}>
              Save and start the quote
            </Button>
          )}
        />
      )}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="name" label="Opportunity name" required>
          {(field) => <Input {...field} autoFocus onChange={(e) => { nameTyped.current = true; field.onChange(e); }} />}
        </Field>
        <div className="space-y-1">
          <Label htmlFor="new-opportunity-account">Account</Label>
          <Input id="new-opportunity-account" value={context.account.name} disabled readOnly />
        </div>
        <Field name="line" label="What is being quoted">
          {(field) => (
            // What the search is for (ADR 0029): chosen here and never changed, since what is sent and what is quoted follow it.
            <SelectInput
              {...field}
              onChange={(e) => {
                field.onChange(e);
                // The offered name says what the search is for, until the person types a name of their own (D-438). A renewal's name is its own.
                if (!nameTyped.current && !renewal) api.form.setValue("name", suggestedOpportunityName(api.form.getValues("target_start"), lineOf(e.target.value)));
              }}
            >
              {QUOTE_LINES.map((l) => <option key={l} value={l}>{LINE_LABELS[l]}</option>)}
            </SelectInput>
          )}
        </Field>
        <Field name="target_start" label="Target start date">
          {(field) => (
            <Input
              {...field}
              type="date"
              onChange={(e) => {
                field.onChange(e);
                if (!nameTyped.current) api.form.setValue("name", renewal ? suggestedRenewalName(e.target.value) : suggestedOpportunityName(e.target.value, lineOf(api.form.getValues("line"))));
              }}
            />
          )}
        </Field>
        <Field name="employees" label="Employees in this search">{(field) => <Input {...field} inputMode="numeric" />}</Field>
        <Field name="main_contact" label="Main contact">
          {(field) => (
            <SelectInput {...field}>
              <option value="">No main contact</option>
              {context.contacts.map((c) => <option key={c.id} value={c.id}>{c.title ? `${c.name}, ${c.title}` : c.name}</option>)}
            </SelectInput>
          )}
        </Field>
        <Field name="expected_close" label="Expected close date">{(field) => <Input {...field} type="date" />}</Field>
        <Field name="value" label="Value, a year">{(field) => <Input {...field} inputMode="decimal" />}</Field>
        <Field name="source" label="Source">
          {(field) => (
            // Start the renewal holds the source to Renewal (D-439, D-449): the database refuses any other, so it is not offered as a choice.
            <SelectInput {...field} disabled={renewal !== undefined}>
              <option value="">No source</option>
              {OPPORTUNITY_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
            </SelectInput>
          )}
        </Field>
        {source === "Referral" && context.partners.length > 0 && (
          <Field name="referral_partner" label="Referral partner">
            {(field) => (
              <SelectInput {...field}>
                <option value="">Not named</option>
                {context.partners.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
              </SelectInput>
            )}
          </Field>
        )}
        <div className="space-y-1">
          <Label htmlFor="new-opportunity-stage">Stage</Label>
          <SelectInput id="new-opportunity-stage" disabled value="qualifying"><option value="qualifying">Qualifying</option></SelectInput>
        </div>
        <Field name="owner" label="Owner">
          {(field) => (
            <SelectInput {...field}>
              {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </SelectInput>
          )}
        </Field>
      </div>
      <Field name="next_step" label="Next step">{(field) => <Textarea {...field} rows={3} />}</Field>
    </WorkspaceForm>
  );
}
