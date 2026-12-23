import { X } from "lucide-react";
import { answerLabel, REQUESTABLE_FIELDS } from "@/data/advisor";
import type { FieldKey } from "@/data/provenance";

interface AnswerPickerProps {
  /** Unique on the page: the select's id. */
  id: string;
  /** What the list of chosen answers is, for a screen reader. */
  listLabel: string;
  fields: readonly FieldKey[];
  onAdd: (field: FieldKey) => void;
  onRemove: (field: FieldKey) => void;
  /** Said when none is chosen. */
  none: string;
}

/** The answers a request or an underwriter's question is about: the ones chosen, each with a remove, and the rest to add from. */
const AnswerPicker = ({ id, listLabel, fields, onAdd, onRemove, none }: AnswerPickerProps) => {
  const others = REQUESTABLE_FIELDS.filter((f) => !fields.includes(f));
  return (
    <>
      {fields.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label={listLabel}>
          {fields.map((f) => (
            <li key={f} className="inline-flex items-center gap-1 text-xs rounded-full bg-muted px-2 py-0.5">
              {answerLabel(f)}
              <button type="button" onClick={() => onRemove(f)} aria-label={`Remove ${answerLabel(f)}`} className="rounded-full p-0.5 hover:bg-background">
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">{none}</p>
      )}
      {others.length > 0 && (
        <>
          <label htmlFor={id} className="sr-only">Add an answer</label>
          <select
            id={id}
            value=""
            onChange={(e) => {
              const f = e.target.value as FieldKey;
              if (f) onAdd(f);
            }}
            className="w-full bg-muted border border-border rounded-md px-3 py-2 text-sm"
          >
            <option value="">Add an answer…</option>
            {others.map((f) => (
              <option key={f} value={f}>{answerLabel(f)}</option>
            ))}
          </select>
        </>
      )}
    </>
  );
};

export default AnswerPicker;
