import { describe, expect, it } from "vitest";
import { parseChamberData } from "./chamberValidation";
import { createChatMessage } from "./chat";
import { mergeIntake, type IntakeContent } from "./mergeIntake";
import type { FieldProvenance, ProvenanceMap } from "./provenance";

// Two people in one intake (D-2675): what each changed since both were level is kept, and who wins where both changed one answer.

const at = "2026-12-24T10:00:00.000Z";
const client: FieldProvenance = { status: "confirmed", source: { kind: "prospect_edit" }, updated_at: at };
const broker: FieldProvenance = { status: "inferred", source: { kind: "broker_entry", member_id: "m1" }, updated_at: at };
const content = (data: Record<string, unknown> = {}, provenance: ProvenanceMap = {}, over: Partial<IntakeContent> = {}): IntakeContent =>
  ({ data: parseChamberData(data), provenance, messages: [], chosenPeo: null, extraAnswers: {}, ...over });
const person = (id: string, first_name: string) => ({ id, first_name, last_name: "Quill", classification: "W2" });
const base = content({ company_name: "Acme" });

describe("mergeIntake", () => {
  it("keeps what each side changed", () => {
    const merged = mergeIntake({ base, mine: content({ company_name: "Acme", industry: "Bakery" }, { industry: client }), theirs: content({ company_name: "Acme", hris_system: "Rippling" }, { hris_system: broker }), asBroker: false });
    expect(merged.data).toMatchObject({ company_name: "Acme", industry: "Bakery", hris_system: "Rippling" });
    expect(merged.provenance).toEqual({ industry: client, hris_system: broker });
    expect(merged.changed).toEqual(["hris_system"]);
    expect(merged.clashes).toEqual([]);
  });

  // Break caught: an answer the other side cleared comes back.
  it("takes an answer the other side cleared", () => {
    const merged = mergeIntake({ base, mine: content({ company_name: "Acme", industry: "Bakery" }), theirs: content({}), asBroker: false });
    expect(merged.data.company_name).toBeNull();
  });

  // Break caught: the broker's guess replaces, or is asked about against, what the client says of their own company (D-1710), or each screen settles it differently.
  it("lets the client's answer stand over the firm's on both screens", () => {
    const [clients, firms] = [content({ company_name: "Acme", industry: "Bakery" }, { industry: client }), content({ company_name: "Acme", industry: "Retail" }, { industry: broker })];
    for (const merged of [mergeIntake({ base, mine: clients, theirs: firms, asBroker: false }), mergeIntake({ base, mine: firms, theirs: clients, asBroker: true })]) {
      expect(merged.data.industry).toBe("Bakery");
      expect(merged.provenance.industry).toEqual(client);
      expect(merged.clashes).toEqual([]);
    }
  });

  // Break caught: the firm saved the same new answer first, so the client's is stored as the firm's and the firm can change it afterwards.
  it("counts an answer both gave the same as the client's, on both screens", () => {
    const [clients, firms] = [content({ company_name: "Acme", industry: "Bakery" }, { industry: client }), content({ company_name: "Acme", industry: "Bakery" }, { industry: broker })];
    expect(mergeIntake({ base, mine: clients, theirs: firms, asBroker: false }).provenance.industry).toEqual(client);
    expect(mergeIntake({ base, mine: firms, theirs: clients, asBroker: true }).provenance.industry).toEqual(client);
  });

  it.each([[true, broker], [false, client]])("asks about an answer two people on one side changed differently (the firm's: %s)", (asBroker, entry) => {
    const mine = content({ industry: "Bakery" }, { industry: entry });
    const theirs = content({ industry: "Retail" }, { industry: entry });
    expect(mergeIntake({ base, mine, theirs, asBroker })).toMatchObject({ clashes: ["Industry"], data: { industry: "Bakery" } });
    expect(mergeIntake({ base, mine, theirs, asBroker, prefer: "theirs" }).data.industry).toBe("Retail");
  });

  // Break caught: the client confirms a value while the firm corrects it, and the new value is stored as one the client confirmed.
  it("doesn't carry a confirmation over to a value it wasn't given for", () => {
    const was = content({ industry: "Bakery" }, { industry: broker });
    const merged = mergeIntake({ base: was, mine: content({ industry: "Bakery" }, { industry: client }), theirs: content({ industry: "Retail" }, { industry: broker }), asBroker: false });
    expect(merged.data.industry).toBe("Retail");
    expect(merged.provenance.industry).toEqual(broker);
  });

  it("joins people both added to the census, drops one the other side removed, and asks when both changed one person", () => {
    const was = content({ census: [person("a", "Ada"), person("b", "Ben")] });
    const mine = content({ census: [person("a", "Ada"), person("b", "Ben"), person("c", "Cy")] }, { census: client });
    const theirs = content({ census: [person("a", "Adah"), person("d", "Dee")] }, { census: client });
    expect(mergeIntake({ base: was, mine, theirs, asBroker: false }).data.census.map((e) => e.first_name)).toEqual(["Adah", "Dee", "Cy"]);
    const other = content({ census: [person("a", "Adam"), person("b", "Ben")] }, { census: client });
    expect(mergeIntake({ base: was, mine: other, theirs, asBroker: false }).clashes).toHaveLength(1);
  });

  it("keeps both sides' messages, each once", () => {
    const [first, mineSaid, theySaid] = ["Hello", "From me", "From them"].map((text) => createChatMessage("user", text));
    const merged = mergeIntake({ base: content({}, {}, { messages: [first] }), mine: content({}, {}, { messages: [first, mineSaid] }), theirs: content({}, {}, { messages: [first, theySaid] }), asBroker: false });
    expect(merged.messages.map((m) => m.text)).toEqual(["Hello", "From them", "From me"]);
  });

  // Break caught: a broker whose screen is behind sends back the client's old PEO choice or extra answers, which the database refuses with the whole save.
  it("takes the client's PEO and extra answers on the broker's screen", () => {
    const answer = { ...client, question: "How many shifts?", kind: "number" as const, value: 2 };
    const theirs = content({}, {}, { chosenPeo: "PEO A", extraAnswers: { "7": { shifts: answer } } });
    const merged = mergeIntake({ base, mine: base, theirs, asBroker: true });
    expect(merged.chosenPeo).toBe("PEO A");
    expect(merged.extraAnswers).toEqual({ "7": { shifts: answer } });
  });
});
