import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, FormActions, SaveRefused, useAlternateFlag, useAlternateSave, useWorkspaceForm, WorkspaceForm } from "@/components/workspace/form";
import { accountFieldsSchema } from "@/data/accountFields";
import { createAccount } from "@/lib/accountCreateApi";
import { AccountError, type AccountFields } from "@/lib/accountPageApi";

// New account (story CRM-A1.2, screen 23): a form over the Accounts page. Saving makes the account and hands it to the page, which opens it. The database
// decides who may make an account and for whom (the level rule, D-209), the closing firm, Nevermore support and every field (D-29); this form says what it can
// itself and shows the database's own words for the rest. It asks for a name and nothing else: the owner is the person making it (D-214) and every other field
// is filled in on the account's page, where the owner can also be changed.
//
// "Save and add a contact" (CRM-A1.2, built with CRM-A2.2) saves the same way and then opens the new account with the Add a contact form already open on it.
//
// No duplicate warning here (CRM-S4.2, D-193): the database matches exactly, on a website or on a name and a state, so with only a name typed there is nothing
// to ask. New quote's first step still asks, with the state; Merge (CRM-S4.3) is how two accounts made one are put right.
//
// Not here, and where it goes: merging (CRM-S4.3), the renewal date and the firm's own fields (D-186, CRM-X3.1).

const schema = accountFieldsSchema.pick({ name: true });

export function NewAccountDialog({ firmId, initialName = "", onClose, onCreated }: {
  firmId: string;
  /** The name the form opens with (the menu's search offers New account with what was typed). */
  initialName?: string;
  onClose: () => void;
  /** `thenContact` is true after "Save and add a contact": the page of the new account opens with the contact form open on it. */
  onCreated: (account: AccountFields, thenContact: boolean) => void;
}) {
  // Set for the length of "Save and add a contact" only (see useAlternateSave); any other save leaves it false.
  const thenContact = useAlternateFlag();
  const api = useWorkspaceForm({
    schema,
    defaultValues: { name: initialName },
    save: async (values) => {
      const v = values as { name: string };
      const andContact = thenContact.current;
      try {
        // Only the name is asked for; no owner is sent, so the database makes the person saving it the owner (D-214).
        return { andContact, account: await createAccount(firmId, {
          name: v.name, tradeName: "", website: "", phone: "", street: "", city: "", state: "", postalCode: "", industry: "", employees: null, statesOfOperation: [], currentProvider: "", ownerId: null,
        }) };
      } catch (e) {
        if (e instanceof AccountError && e.kind !== "failed") throw new SaveRefused(e.message);
        throw e;
      }
    },
    onSaved: ({ account, andContact }) => {
      toast.success("Account created");
      onCreated(account, andContact);
    },
    failureMessage: "Couldn't save the account. Check your connection and try again.",
    onCancel: onClose,
  });

  const runThenContact = useAlternateSave(thenContact, api);

  return (
    <Dialog open onOpenChange={(next) => { if (!next) api.requestClose(onClose); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogTitle className="font-display text-xl font-bold">New account</DialogTitle>
        <DialogDescription>Just the name for now. Add the rest on the account's page.</DialogDescription>
        <WorkspaceForm
          api={api}
          aria-label="New account"
          actions={(
            <div>
              <FormActions
                submitLabel="Save account"
                savingLabel="Saving…"
                between={(
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-md"
                    disabled={api.saving}
                    aria-disabled={api.offline || undefined}
                    onClick={() => void runThenContact()}
                  >
                    Save and add a contact
                  </Button>
                )}
              />
            </div>
          )}
        >
          <Field name="name" label="Account name" required>{(field) => <Input {...field} autoFocus />}</Field>
        </WorkspaceForm>
      </DialogContent>
    </Dialog>
  );
}
