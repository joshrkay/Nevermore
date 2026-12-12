import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { useFormContext, useWatch, type ControllerRenderProps, type FieldValues } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { IndustryMatches } from "@/components/workspace/IndustryMatches";
import { naicsTitle } from "../../../supabase/functions/_shared/naics2022.ts";

/**
 * An account's industry box (ADR 0032): the industry in words, with the official industries that match what is typed under it. Picking one puts its title
 * in the box and its NAICS code in the form's `naics_code`. The code describes the words only while they are the picked title: typing over them clears it,
 * since on an account the code has no box of its own to show it disagreeing.
 */
// The form's label, description and error reach this through its FormControl (id, aria-describedby, aria-invalid): they go on the input, not the wrapper.
export const IndustryField = forwardRef<HTMLInputElement, { field: ControllerRenderProps<FieldValues, string> } & ComponentPropsWithoutRef<"input">>(({ field, ...wiring }, ref) => {
  const { setValue, control } = useFormContext();
  const code = useWatch({ control, name: "naics_code" }) as string | undefined;
  const typed = String(field.value ?? "");
  const picked = code ? naicsTitle(code) : undefined;
  return (
    <div className="space-y-1">
      <Input
        {...wiring}
        {...field}
        ref={(el) => {
          field.ref(el);
          if (typeof ref === "function") ref(el);
          else if (ref) ref.current = el;
        }}
        autoComplete="off"
        onChange={(e) => {
          field.onChange(e);
          if (code) setValue("naics_code", "", { shouldDirty: true });
        }}
      />
      {code && picked === typed ? (
        <p className="text-xs text-muted-foreground">NAICS {code}</p>
      ) : (
        <IndustryMatches typed={typed} onPick={(c, title) => {
          setValue(field.name, title, { shouldDirty: true, shouldValidate: true });
          setValue("naics_code", c, { shouldDirty: true });
        }} />
      )}
    </div>
  );
});
IndustryField.displayName = "IndustryField";
