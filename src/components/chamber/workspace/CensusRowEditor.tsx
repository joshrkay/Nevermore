import { useState, type FormEvent } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CensusEmployee } from "@/data/census";
import { CENSUS_CELLS, censusDraft, censusRowFrom } from "@/data/censusEdit";

interface CensusRowEditorProps {
  row: CensusEmployee;
  /** What saving does to the census as a whole, said before the button. */
  note: string;
  onSave: (row: CensusEmployee) => void;
  onClose: () => void;
}

const control = "w-full min-h-9 bg-background border border-border rounded px-2 py-1 text-sm";

/** One person on the census, corrected by hand (K-2.4). Nothing is saved while a cell can't be read. */
const CensusRowEditor = ({ row, note, onSave, onClose }: CensusRowEditorProps) => {
  const [draft, setDraft] = useState(() => censusDraft(row));
  const [problem, setProblem] = useState<string | null>(null);

  const save = (e: FormEvent) => {
    e.preventDefault();
    const read = censusRowFrom(row, draft);
    if ("problem" in read) setProblem(read.problem);
    else onSave(read.row);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{`Correct ${`${row.first_name} ${row.last_name}`.trim()}`}</DialogTitle>
          <DialogDescription>{note}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            {CENSUS_CELLS.map((cell) => (
              <label key={cell.key} className="text-xs space-y-1">
                <span className="text-muted-foreground">{cell.label}</span>
                {cell.choices ? (
                  <select value={draft[cell.key]} onChange={(e) => setDraft((d) => ({ ...d, [cell.key]: e.target.value }))} className={control}>
                    {cell.blank && <option value="">Not given</option>}
                    {cell.choices.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                ) : (
                  <input value={draft[cell.key]} placeholder={cell.placeholder} autoComplete="off" onChange={(e) => setDraft((d) => ({ ...d, [cell.key]: e.target.value }))} className={control} />
                )}
              </label>
            ))}
          </div>
          {(row.dependents?.length ?? 0) > 0 && <p className="text-xs text-muted-foreground">Dependents stay as the file lists them.</p>}
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          <div className="flex gap-2">
            <button type="submit" className="min-h-11 px-4 rounded-md bg-primary text-primary-foreground text-sm font-medium">Save</button>
            <button type="button" onClick={onClose} className="min-h-11 px-4 rounded-md border border-border text-sm">Cancel</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CensusRowEditor;
