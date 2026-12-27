import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** A link shown whole, with Copy beside it. Where the browser won't copy, it says so and the link can still be selected. */
export function LinkToCopy({ url, label, children }: { url: string; label: string; children?: ReactNode }) {
  const id = useId();
  const [said, setSaid] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setSaid("Copied.");
    } catch {
      setSaid("Couldn't copy the link. Select it and copy it instead.");
    }
  };
  return (
    <div className="space-y-1 text-sm">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input id={id} readOnly value={url} onFocus={(e) => e.target.select()} className="min-w-0" />
        <Button type="button" variant="outline" onClick={() => void copy()}>Copy</Button>
      </div>
      {children && <p className="text-xs text-muted-foreground">{children}</p>}
      <p role="status" className="text-xs">{said}</p>
    </div>
  );
}
