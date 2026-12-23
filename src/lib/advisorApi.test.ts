import { Blob as NodeBlob } from "node:buffer";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const upload = vi.fn();
const remove = vi.fn();
const download = vi.fn();
const buckets: string[] = [];
const createSignedUrl = vi.fn();
const invoke = vi.fn();
/** Rows each table returns to the detail page's queries, which are all select/eq/order chains. */
const tables: Record<string, unknown[]> = {};
/** Each `.in(column, values)` filter a query asked for, by table. */
const inFilters: { table: string; column: string; values: unknown[] }[] = [];
/** Each `.eq(column, value)` filter a query asked for, by table. */
const eqFilters: { table: string; column: string; value: unknown }[] = [];
/** Each `.select(columns)` and `.order(column)` a query asked for, by table. */
const selects: { table: string; columns: unknown }[] = [];
const orders: { table: string; column: string }[] = [];
const query = (table: string) => {
  /** `.eq(column, value)` filters of a referral-partner lookup, applied as the database does (the other tables' rows are returned whole). */
  const eqs: [string, unknown][] = [];
  let rows = () => tables[table] ?? [];
  const result = () => ({ data: rows(), error: null });
  const chain: Record<string, unknown> = {
    select: (columns?: unknown) => {
      selects.push({ table, columns });
      return chain;
    },
    eq: (column: string, value: unknown) => {
      eqs.push([column, value]);
      eqFilters.push({ table, column, value });
      return chain;
    },
    is: () => chain,
    in: (column: string, values: unknown[]) => {
      inFilters.push({ table, column, values });
      const before = rows;
      rows = () => before().filter((r) => values.includes((r as Record<string, unknown>)[column]));
      return chain;
    },
    order: (column: string) => {
      orders.push({ table, column });
      return chain;
    },
    limit: () => chain,
    maybeSingle: async () => {
      // Like PostgREST: more than one row where at most one is expected is an error.
      const found = table === "referral_partners" ? rows().filter((r) => eqs.every(([c, v]) => (r as Record<string, unknown>)[c] === v)) : rows();
      if (table === "referral_partners" && found.length > 1) return { data: null, error: { code: "PGRST116", message: "multiple rows" } };
      return { data: found[0] ?? null, error: null };
    },
    then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, ko),
  };
  return chain;
};
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => query(table),
    rpc: (...args: unknown[]) => rpc(...args),
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    storage: { from: (bucket: string) => {
      buckets.push(bucket);
      return {
        upload: (...a: unknown[]) => upload(...a),
        remove: (...a: unknown[]) => remove(...a),
        download: (...a: unknown[]) => download(...a),
        createSignedUrl: (...a: unknown[]) => createSignedUrl(bucket, ...a),
      };
    } },
  },
}));

const {
  AdvisorApiError,
  fetchMyFirms,
  fetchNeedsSecondFactor,
  listEmailProblems,
  listOutboxEvents,
  loadSubmission,
  outboxSummary,
  requeueOutboxEvent,
  reviewField,
  saveManuscriptVersion,
  setNeedsAction,
  setStatus,
  recordQuoteSend,
  setQuoteRequestStatus,
  decideReplySuggestion,
  askAboutQuestion,
  updateQuoteRequest,
  recordQuote,
  fetchIsAdmin,
  loadPeoDirectory,
  addPeo,
  loadPeoCatalogDirectory,
  fetchHasPlatformRole,
  loadVersionContacts,
  publishPeoDraft,
  savePeoDraft,
  recheckPeoProfile,
  documentFile,
  addQuoteRequestNote,
  correctQuoteRequestNote,
  reissueQuoteRequestAddress,
  openQuoteRequestThread,
  mailAttachmentUrl,
  attachQuoteDocument,
  loadQuotes,
  uploadQuoteDocument,
  readQuoteDocument,
  readQuoteDocuments,
  recordActivity,
  fetchOwnedFirms,
  listMyFirms,
  loadIntakeSources,
  loadIntakeSourcesOfMyFirms,
  listReferralPartners,
  addReferralPartner,
  updateReferralPartner,
  listFirmActivity,
  listFirmActivityPeople,
  NEVERMORE_FILTER,
  FIRM_ACTIVITY_PAGE_SIZE,
} = await import("./advisorApi");

const failWith = (error: { message: string; code?: string }) => rpc.mockResolvedValue({ data: null, error });
const caught = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (err) {
    return err as InstanceType<typeof AdvisorApiError>;
  }
  throw new Error("expected the call to fail");
};

describe("advisor API errors", () => {
  beforeEach(() => rpc.mockReset());

  it("asks which firms the caller currently belongs to, and their role in each, never whether they hold a platform role", async () => {
    const firms = [{ firm_id: "firm-1", name: "Alpha", address: "alpha", role: "agent" }];
    rpc.mockResolvedValueOnce({ data: firms, error: null });
    await expect(fetchMyFirms()).resolves.toEqual(firms);
    expect(rpc).toHaveBeenCalledWith("my_firms");
    expect(rpc).not.toHaveBeenCalledWith("is_advisor");
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(fetchMyFirms()).resolves.toEqual([]);
    rpc.mockResolvedValueOnce({ data: null, error: { message: "JWT expired", code: "PGRST301" } });
    expect((await caught(() => fetchMyFirms())).unauthenticated).toBe(true);
  });

  it("reports whether only a second factor holds an advisor back, and says nothing is wrong when the answer is empty", async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    await expect(fetchNeedsSecondFactor()).resolves.toBe(true);
    rpc.mockResolvedValueOnce({ data: false, error: null });
    await expect(fetchNeedsSecondFactor()).resolves.toBe(false);
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(fetchNeedsSecondFactor()).resolves.toBe(false);
    expect(rpc).toHaveBeenLastCalledWith("advisor_needs_second_factor");
  });

  it("calls a database refusal a lack of access to the firm's records", async () => {
    failWith({ code: "42501", message: "Advisor access required" });
    const err = await caught(() => listEmailProblems());
    expect(err).toBeInstanceOf(AdvisorApiError);
    expect(err.forbidden).toBe(true);
    expect(err.unauthenticated).toBe(false);
    expect(err.message).toBe("You don't have access to this firm's records.");
  });

  it.each([
    ["PostgREST's expired-token code", { code: "PGRST301", message: "JWT expired" }],
    ["an expired token reported without a code", { message: "JWT expired" }],
    ["an invalid token", { code: "PGRST303", message: "JWT cryptographic operation failed" }],
    ["storage's wording for an expired token", { message: "exp claim timestamp check failed" }],
    ["PostgREST's no-suitable-key code, whatever its wording", { code: "PGRST301", message: "No suitable key or wrong key type" }],
    ["PostgREST's anonymous-access code, whatever its wording", { code: "PGRST302", message: "Anonymous access is disabled" }],
  ])("calls %s an ended session", async (_label, error) => {
    failWith(error);
    const err = await caught(() => listEmailProblems());
    expect(err.unauthenticated).toBe(true);
    expect(err.forbidden).toBe(false);
    expect(err.message).toBe("Your session has expired. Sign in again to continue.");
  });

  it("leaves any other failure as it was reported", async () => {
    failWith({ code: "57014", message: "canceling statement due to statement timeout" });
    const err = await caught(() => listEmailProblems());
    expect(err.forbidden).toBe(false);
    expect(err.unauthenticated).toBe(false);
    expect(err.message).toBe("canceling statement due to statement timeout");
  });

  it("falls back to a plain message when the failure has none", async () => {
    failWith({ message: "" });
    const err = await caught(() => listEmailProblems());
    expect(err.message).toBe("Couldn't check for bounced emails.");
  });
});

describe("outbox API", () => {
  beforeEach(() => rpc.mockReset());

  it("lists the queue, all of it or one status, through the advisor-only function", async () => {
    rpc.mockResolvedValue({ data: [{ id: "e1" }], error: null });
    await expect(listOutboxEvents(null)).resolves.toEqual([{ id: "e1" }]);
    expect(rpc).toHaveBeenLastCalledWith("advisor_list_outbox_events", {});
    await listOutboxEvents("dead");
    expect(rpc).toHaveBeenLastCalledWith("advisor_list_outbox_events", { p_status: "dead" });
  });

  it("treats an empty answer as an empty queue", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(listOutboxEvents(null)).resolves.toEqual([]);
    await expect(outboxSummary()).resolves.toEqual([]);
  });

  it("reads the counts", async () => {
    rpc.mockResolvedValue({ data: [{ status: "dead", events: 2, oldest_due_at: null }], error: null });
    await expect(outboxSummary()).resolves.toEqual([{ status: "dead", events: 2, oldest_due_at: null }]);
    expect(rpc).toHaveBeenLastCalledWith("advisor_outbox_summary");
  });

  it("requeues by event id, with or without a rebuild, and reports whether it did", async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    await expect(requeueOutboxEvent("e1", false)).resolves.toBe(true);
    expect(rpc).toHaveBeenLastCalledWith("advisor_requeue_outbox_event", { event_id: "e1", rebuild_payload: false });
    rpc.mockResolvedValueOnce({ data: false, error: null });
    await expect(requeueOutboxEvent("e1", true)).resolves.toBe(false);
    expect(rpc).toHaveBeenLastCalledWith("advisor_requeue_outbox_event", { event_id: "e1", rebuild_payload: true });
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(requeueOutboxEvent("e1", false)).resolves.toBe(false);
  });

  // The database answers a non-advisor with 42501, which PostgREST sends as HTTP 403.
  it.each([
    ["listing", () => listOutboxEvents(null)],
    ["counting", () => outboxSummary()],
    ["retrying", () => requeueOutboxEvent("e1", false)],
  ])("calls the database's refusal of a non-advisor %s a lack of access to the firm's records", async (_what, run) => {
    failWith({ code: "42501", message: "Advisor access required" });
    const err = await caught(run);
    expect(err).toBeInstanceOf(AdvisorApiError);
    expect(err.forbidden).toBe(true);
    expect(err.message).toBe("You don't have access to this firm's records.");
  });

  it("says the session ended, for a lapsed token, so the page can send the advisor to sign in", async () => {
    failWith({ code: "PGRST301", message: "JWT expired" });
    expect((await caught(() => requeueOutboxEvent("e1", false))).unauthenticated).toBe(true);
  });

  it("falls back to a specific message when a failure has none", async () => {
    failWith({ message: "" });
    expect((await caught(() => listOutboxEvents(null))).message).toBe("Couldn't load the outbox.");
    expect((await caught(() => outboxSummary())).message).toBe("Couldn't load the outbox counts.");
    expect((await caught(() => requeueOutboxEvent("e1", false))).message).toBe("Couldn't retry this notification.");
  });
});

describe("email problems API", () => {
  beforeEach(() => rpc.mockReset());

  it("reads the flagged submissions through the advisor-only function", async () => {
    rpc.mockResolvedValue({ data: [{ session_id: "s1", reason: "bounced", since: "2026-10-28T12:00:00Z" }], error: null });
    await expect(listEmailProblems()).resolves.toEqual([{ session_id: "s1", reason: "bounced", since: "2026-10-28T12:00:00Z" }]);
    expect(rpc).toHaveBeenLastCalledWith("advisor_email_problems");
  });

  it("treats an empty answer as none flagged", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(listEmailProblems()).resolves.toEqual([]);
  });

  it("calls the database's refusal of a non-advisor a lack of access to the firm's records (HTTP 403)", async () => {
    failWith({ code: "42501", message: "Advisor access required" });
    const err = await caught(() => listEmailProblems());
    expect(err.forbidden).toBe(true);
    expect(err.message).toBe("You don't have access to this firm's records.");
  });
});


describe("needs advisor action", () => {
  beforeEach(() => rpc.mockReset().mockResolvedValue({ data: {}, error: null }));

  it("raises it with a trimmed note, and clears it with none", async () => {
    await setNeedsAction("s1", true, "  Call the CFO  ");
    expect(rpc).toHaveBeenCalledWith("set_submission_needs_action", { p_session_id: "s1", p_needs_action: true, p_note: "Call the CFO" });
    await setNeedsAction("s1", false, "   ");
    expect(rpc).toHaveBeenCalledWith("set_submission_needs_action", { p_session_id: "s1", p_needs_action: false, p_note: null });
  });

  it("reports a refusal", async () => {
    failWith({ message: "A needs-advisor-action note is limited to 500 characters", code: "22023" });
    const err = await caught(() => setNeedsAction("s1", true, "x"));
    expect(err.message).toMatch(/500 characters/);
  });
});

describe("reviews name the answer they were made on", () => {
  beforeEach(() => rpc.mockReset().mockResolvedValue({ data: {}, error: null }));

  it("sends the stored answer the advisor saw", async () => {
    await reviewField("s1", "states", "verified", { kind: "keep" }, "", ["CA", "NY"]);
    expect(rpc).toHaveBeenCalledWith("review_submission_field", {
      p_session_id: "s1",
      p_field: "states",
      p_review_state: "verified",
      p_correction: "keep",
      p_value: null,
      p_reason: null,
      p_answer: { value: ["CA", "NY"] },
    });
  });

  it("tells a missing answer from a null one", async () => {
    await reviewField("s1", "industry", "follow_up", { kind: "keep" }, "", undefined);
    expect(rpc.mock.calls[0][1].p_answer).toEqual({});
    await reviewField("s1", "industry", "follow_up", { kind: "keep" }, "", null);
    expect(rpc.mock.calls[1][1].p_answer).toEqual({ value: null });
  });

  it("passes on the database's refusal of a stale review with its code, so the page can reload", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "The prospect changed this answer after the page was loaded; review the current answer", code: "PT409" } });
    const err = await caught(() => reviewField("s1", "company_name", "verified", { kind: "keep" }, "", "Acme"));
    expect(err.code).toBe("PT409");
    expect(err.message).toMatch(/changed this answer/);
  });
});

describe("a Manuscript version names the certification it was built from", () => {
  const opts = {
    sessionId: "s1",
    version: 2,
    // jsdom's Blob can't be read back; Node's can, as a browser's can.
    pdf: new NodeBlob(["%PDF-1.4"]) as unknown as Blob,
    reviewEventId: 9,
    correctionsApplied: 1,
    sensitiveRevealed: false,
    certifiedDataHash: "c".repeat(64),
    certifiedAt: "2026-10-01T12:00:05.123456+00:00",
  };
  beforeEach(() => {
    rpc.mockReset();
    upload.mockReset().mockResolvedValue({ data: {}, error: null });
    remove.mockReset().mockResolvedValue({ data: [], error: null });
  });

  it("sends the certification's hash and time with the version", async () => {
    rpc.mockResolvedValue({ data: { id: "v2" }, error: null });
    await saveManuscriptVersion(opts);
    const [fn, args] = rpc.mock.calls[0];
    expect(fn).toBe("record_manuscript_version");
    expect(args).toMatchObject({
      p_session_id: "s1",
      p_version: 2,
      p_review_event_id: 9,
      p_certified_data_hash: "c".repeat(64),
      p_certified_at: "2026-10-01T12:00:05.123456+00:00",
    });
    expect(args.p_storage_path).toMatch(/^s1\/v2-/);
    expect(args.p_pdf_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(remove).not.toHaveBeenCalled();
  });

  it("sends null, not nothing, for a certification from before the database stamped one", async () => {
    rpc.mockResolvedValue({ data: { id: "v2" }, error: null });
    await saveManuscriptVersion({ ...opts, certifiedDataHash: null, certifiedAt: null });
    const args = rpc.mock.calls[0][1];
    expect(args).toHaveProperty("p_certified_data_hash", null);
    expect(args).toHaveProperty("p_certified_at", null);
  });

  it("removes the uploaded file when the database refuses the version, and reports the refusal's code", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { message: "The prospect certified their intake again while this packet was being generated; generate it again", code: "PT409" },
    });
    const err = await caught(() => saveManuscriptVersion(opts));
    expect(err.code).toBe("PT409");
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]]);
  });
});

describe("loadSubmission", () => {
  const live = { company_name: "Live Co", employee_count: 30 };
  const certifiedData = { company_name: "  Signed Co  ", employee_count: 12 };
  const doc = (id: string) => ({
    id, file_name: `${id}.pdf`, file_size: "1 KB", category: "other", status: "uploaded",
    storage_path: `p/s1/${id}.pdf`, created_at: `2026-10-0${id.slice(-1)}T00:00:00Z`,
  });
  const row = (over: Record<string, unknown> = {}) => ({
    id: "s1", user_id: "p", chamber_data: live, field_provenance: {}, status: "submitted",
    transcript: [{ id: "m1", sender: "user", text: "rewritten later" }],
    created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-05T00:00:00Z",
    submission: {
      signer_name: "Jo", signer_title: "CEO", signed_at: "2026-10-02T00:00:00Z", file_id: "EAA-1",
      chamber_data: certifiedData, field_provenance: {},
      transcript: [{ id: "m1", sender: "user", text: "as certified" }],
      documents: [doc("d1"), doc("d2")],
    },
    ...over,
  });
  beforeEach(() => {
    for (const k of Object.keys(tables)) delete tables[k];
    tables.submission_workflow = [{ status: "under_review" }];
    tables.documents = [doc("d1"), doc("d3")];
  });

  // CRM-P2.3: a submission opened is written by the database where it hands the submission over, never reported.
  it("opens a submission through the database function that records the opening, and refreshing does not", async () => {
    tables.chamber_sessions = [row()];
    rpc.mockReset();
    rpc.mockResolvedValue({ data: [row()], error: null });
    const d = (await loadSubmission("s1", true))!;
    expect(rpc).toHaveBeenCalledWith("open_submission", { p_session_id: "s1" });
    expect(d.certified).toBe(true);
    rpc.mockClear();
    await loadSubmission("s1");
    expect(rpc).not.toHaveBeenCalled();
  });

  // ADR 0029. Break caught: the submission's page not knowing a workers' comp intake from a PEO intake, so it offers PEOs to send it to; or failing on a
  // database that has no lines yet, where the row has no line.
  it("says what the intake is for: its line, and a PEO intake when the row has none", async () => {
    tables.chamber_sessions = [row({ line: "workers_comp" })];
    expect((await loadSubmission("s1"))!.line).toBe("workers_comp");
    tables.chamber_sessions = [row()];
    expect((await loadSubmission("s1"))!.line).toBe("peo");
  });

  // The partner key is (firm, code): two firms may use the same code, and a member of both opens either one's submissions.
  it("names the referral partner of the submission's own firm when two of the caller's firms use the same code", async () => {
    tables.chamber_sessions = [row({ firm_id: "firm-b", referral_code: "acme" })];
    tables.referral_partners = [
      { firm_id: "firm-a", code: "acme", name: "Acme of A" },
      { firm_id: "firm-b", code: "acme", name: "Acme of B" },
    ];
    const d = (await loadSubmission("s1"))!;
    expect(d.sourcePartnerName).toBe("Acme of B");
  });

  it("finds nothing when the database hands over no row on opening", async () => {
    tables.chamber_sessions = [row()];
    rpc.mockReset();
    rpc.mockResolvedValue({ data: [], error: null });
    expect(await loadSubmission("s1", true)).toBeNull();
  });

  it("shows a certified intake as certified: its answers, its stored answers, its conversation and its documents", async () => {
    tables.chamber_sessions = [row()];
    const d = (await loadSubmission("s1"))!;
    expect(d.certified).toBe(true);
    expect(d.data.company_name).toBe("Signed Co");
    // Exactly as stored, untidied: a review names this to the database.
    expect(d.storedAnswers).toEqual(certifiedData);
    expect(d.transcript.map((m) => m.text)).toEqual(["as certified"]);
    expect(d.transcriptChangedSinceCertified).toBe(true);
    expect(d.documents.map((x) => [x.id, x.certification])).toEqual([["d3", "added"], ["d2", "removed"], ["d1", "certified"]]);
    expect(d.pipelineStatus).toBe("under_review");
    expect(d.needsAction).toEqual({ on: false, note: null, at: null, by: null, byEmail: null });
  });

  it("reads whether the submission needs advisor action, and who said so", async () => {
    tables.chamber_sessions = [row()];
    tables.submission_workflow = [{
      status: "under_review", needs_action: true, needs_action_note: "Call the CFO",
      needs_action_at: "2026-11-04T10:00:00Z", needs_action_by: "a1", needs_action_by_email: "adv@example.com",
    }];
    const d = (await loadSubmission("s1"))!;
    expect(d.needsAction).toEqual({ on: true, note: "Call the CFO", at: "2026-11-04T10:00:00Z", by: "a1", byEmail: "adv@example.com" });
  });

  it("shows an intake whose certification was withdrawn as it stands now", async () => {
    tables.chamber_sessions = [row({ status: "in_progress" })];
    const d = (await loadSubmission("s1"))!;
    expect(d.certified).toBe(false);
    expect(d.storedAnswers).toEqual(live);
    expect(d.transcript.map((m) => m.text)).toEqual(["rewritten later"]);
    expect(d.transcriptChangedSinceCertified).toBe(false);
    expect(d.documents.map((x) => x.certification)).toEqual([undefined, undefined]);
  });

  it("shows a withdrawn certification as the database recorded it, not as the intake's submission now says", async () => {
    // A submission rewritten after the certification was withdrawn (possible before 20261106090000).
    tables.chamber_sessions = [row({
      status: "in_progress",
      file_id: null,
      submission: { signer_name: "Somebody Else", certified_at: "2025-11-01T00:00:00Z", file_id: "EAA-FORGED", chamber_data: { company_name: "Forged", employee_count: 500 } },
    })];
    tables.chamber_certifications = [{
      file_id: "EAA-1", signer_name: "Jo", signed_at: "2026-10-02T00:00:00Z", recorded_at: "2026-10-02T00:00:05Z", chamber_data: certifiedData,
    }];
    const d = (await loadSubmission("s1"))!;
    expect(d.certified).toBe(false);
    expect(d.signed).toEqual({ data: expect.objectContaining({ company_name: "Signed Co", employee_count: 12 }), signedAt: "2026-10-02T00:00:05Z", provenance: {}, documents: expect.any(Array), extraAnswers: null });
    expect(d.fileId).toBe("EAA-1");
  });

  it("keeps what a withdrawn certification covered: its field status and its documents, set against the documents now", async () => {
    tables.chamber_sessions = [row({ status: "in_progress" })];
    const inferred = { status: "inferred", source: { kind: "prospect_edit" }, updated_at: "2026-10-02T00:00:00Z" };
    tables.chamber_certifications = [{
      file_id: "EAA-1", version: 2, signed_at: "2026-10-02T00:00:00Z", recorded_at: "2026-10-02T00:00:05Z", chamber_data: certifiedData,
      field_provenance: { employee_count: inferred }, documents: [doc("d1"), doc("d2")],
    }];
    const d = (await loadSubmission("s1"))!;
    expect(d.signed?.provenance).toEqual({ employee_count: inferred });
    expect(d.signed?.documents.map((x) => [x.id, x.certification])).toEqual([["d3", "added"], ["d2", "removed"], ["d1", "certified"]]);
    expect(d.currentVersion).toBe(2);
  });

  it("reads the extra answers of the last certified version: the submission's while it stands, else the certification record's", async () => {
    const drives = (value: boolean) => ({ "7": { vehicles: { question: "Do employees drive for work?", kind: "yes_no", value, status: "confirmed", source: { kind: "prospect_edit" }, updated_at: "2026-10-02T00:00:00Z" } } });
    tables.chamber_sessions = [row({ extra_answers: drives(false), submission: { ...row().submission, extra_answers: drives(true) } })];
    expect((await loadSubmission("s1"))!.extraAnswers).toEqual(drives(true));
    tables.chamber_sessions = [row({ status: "in_progress", extra_answers: drives(false) })];
    tables.chamber_certifications = [{ file_id: "EAA-1", version: 2, signed_at: "2026-10-02T00:00:00Z", recorded_at: "2026-10-02T00:00:05Z", chamber_data: certifiedData,
      field_provenance: {}, documents: [], extra_answers: drives(true) }];
    const withdrawn = (await loadSubmission("s1"))!;
    expect(withdrawn.extraAnswers).toEqual(drives(false));
    expect(withdrawn.signed?.extraAnswers).toEqual(drives(true));
    // A certification from before extra answers were kept: what it held of them can't be told (null), never "none".
    tables.chamber_certifications = [{ ...tables.chamber_certifications[0] as object, extra_answers: null }];
    expect((await loadSubmission("s1"))!.signed?.extraAnswers).toBeNull();
    tables.chamber_sessions = [row({ extra_answers: drives(false) })];
    expect((await loadSubmission("s1"))!.extraAnswers).toBeNull();
  });

  it("says when the certification on record kept no field status or no document list, so nothing can be told from it", async () => {
    const withdrawn = (over: object) => {
      tables.chamber_sessions = [row({ status: "in_progress" })];
      tables.chamber_certifications = [{ file_id: "EAA-1", version: 2, signed_at: "2026-10-02T00:00:00Z", recorded_at: "2026-10-02T00:00:05Z", chamber_data: certifiedData, ...over }];
      return loadSubmission("s1").then((d) => d!.certificationLacksSnapshot);
    };
    expect(await withdrawn({ field_provenance: {}, documents: [] })).toBe(false);
    expect(await withdrawn({ field_provenance: null, documents: [] })).toBe(true);
    expect(await withdrawn({ field_provenance: {}, documents: null })).toBe(true);
    // A certification that stands is read from the submission, which can be as old.
    tables.chamber_sessions = [row()];
    expect((await loadSubmission("s1"))!.certificationLacksSnapshot).toBe(false);
    tables.chamber_sessions = [row({ submission: { ...row().submission, documents: undefined } })];
    expect((await loadSubmission("s1"))!.certificationLacksSnapshot).toBe(true);
    tables.chamber_sessions = [row({ submission: { ...row().submission, field_provenance: undefined } })];
    expect((await loadSubmission("s1"))!.certificationLacksSnapshot).toBe(true);
  });

  it("shows nothing as signed for an intake that was never certified, whatever its submission says", async () => {
    tables.chamber_sessions = [row({ status: "in_progress", file_id: null })];
    tables.chamber_certifications = [];
    const d = (await loadSubmission("s1"))!;
    expect(d.signed).toBeNull();
    expect(d.fileId).toBeNull();
  });

  it("uses the live conversation and documents for a certification from before they were kept", async () => {
    const r = row();
    const { transcript: _t, documents: _d, ...older } = r.submission;
    tables.chamber_sessions = [{ ...r, submission: older }];
    const d = (await loadSubmission("s1"))!;
    expect(d.transcript.map((m) => m.text)).toEqual(["rewritten later"]);
    expect(d.transcriptChangedSinceCertified).toBe(false);
    expect(d.documents.map((x) => x.id)).toEqual(["d1", "d3"]);
  });

  it("is nothing for an intake the caller can't see", async () => {
    tables.chamber_sessions = [];
    expect(await loadSubmission("s1")).toBeNull();
  });

describe("quote requests", () => {
  beforeEach(() => {
    rpc.mockReset().mockResolvedValue({ data: {}, error: null });
    for (const k of Object.keys(tables)) delete tables[k];
  });

  it("loads the submission's quote requests, their history and the latest certified version with the detail", async () => {
    tables.chamber_sessions = [{ id: "s1", user_id: "p1", chamber_data: {}, field_provenance: {}, transcript: [], status: "submitted",
      submission: null, created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-01T00:00:00Z", file_id: "EAA-2026-0001" }];
    tables.submission_workflow = [{ status: "quoted", won_quote_request_id: null }];
    tables.quote_requests = [{ id: 7, peo_name: "TriNet", status: "quoted" }];
    tables.quote_request_events = [{ id: 3, quote_request_id: 7, field: "status" }];
    tables.quote_request_notes = [{ id: 21, quote_request_id: 7, kind: "call" }];
    tables.quote_request_messages = [{ id: 41, quote_request_id: 7, direction: "received" }];
    tables.quote_request_message_attachments = [{ id: 51, message_id: 41, status: "stored" }];
    tables.quote_request_thread_reads = [{ quote_request_id: 7, last_opened_at: "2026-11-10T16:00:00+00:00" }];
    tables.quote_request_addresses = [{ id: 31, quote_request_id: 7, local_part: "eaa-2026-0001.trinet.0123456789abcdef", revoked_at: null }];
    tables.chamber_certifications = [{ file_id: "EAA-2026-0001", version: 3, signed_at: null, recorded_at: null, chamber_data: null }];
    const d = (await loadSubmission("s1"))!;
    expect(d.quoteRequests).toEqual([{ id: 7, peo_name: "TriNet", status: "quoted" }]);
    expect(d.quoteRequestEvents).toEqual([{ id: 3, quote_request_id: 7, field: "status" }]);
    expect(d.quoteRequestNotes).toEqual([{ id: 21, quote_request_id: 7, kind: "call" }]);
    expect(d.quoteRequestMessages).toEqual([{ id: 41, quote_request_id: 7, direction: "received" }]);
    expect(d.quoteRequestMailAttachments).toEqual([{ id: 51, message_id: 41, status: "stored" }]);
    expect(d.quoteRequestThreadReads).toEqual([{ quote_request_id: 7, last_opened_at: "2026-11-10T16:00:00+00:00" }]);
    expect(d.quoteRequestAddresses).toEqual([{ id: 31, quote_request_id: 7, local_part: "eaa-2026-0001.trinet.0123456789abcdef", revoked_at: null }]);
    expect(d.currentVersion).toBe(3);
  });

  it("records a send, an answer and a note through the advisor functions", async () => {
    await recordQuoteSend("s1", "TriNet", "2026-11-10");
    expect(rpc).toHaveBeenLastCalledWith("advisor_record_quote_send", { p_session_id: "s1", p_peo: "TriNet", p_sent_on: "2026-11-10" });
    await updateQuoteRequest(7, { status: "quoted", receivedOn: "2026-11-14", expiresOn: "2026-12-14", startOn: null, adminFeePepm: 145.5, note: null });
    expect(rpc).toHaveBeenLastCalledWith("advisor_update_quote_request", {
      p_quote_request_id: 7, p_status: "quoted", p_received_on: "2026-11-14", p_expires_on: "2026-12-14", p_start_on: null,
      p_admin_fee_pepm: 145.5, p_note: null, p_decline_reason: null, p_decline_words: null,
    });
    await addQuoteRequestNote(7, { kind: "underwriter_question", notedOn: "2026-11-12", body: "  Loss runs?  " });
    expect(rpc).toHaveBeenLastCalledWith("advisor_add_quote_request_note", {
      p_quote_request_id: 7, p_kind: "underwriter_question", p_noted_on: "2026-11-12", p_body: "Loss runs?",
    });
    // The answers a question is about go with it; a call has none to send.
    await addQuoteRequestNote(7, { kind: "underwriter_question", notedOn: "2026-11-12", body: "Part time?", fields: ["census"] });
    expect(rpc).toHaveBeenLastCalledWith("advisor_add_quote_request_note", {
      p_quote_request_id: 7, p_kind: "underwriter_question", p_noted_on: "2026-11-12", p_body: "Part time?", p_fields: ["census"],
    });
    await openQuoteRequestThread(7, "2026-11-10T16:30:00.654321+00:00");
    expect(rpc).toHaveBeenLastCalledWith("advisor_open_quote_request_thread", { p_quote_request_id: 7, p_seen_through: "2026-11-10T16:30:00.654321+00:00" });
    await reissueQuoteRequestAddress(7);
    expect(rpc).toHaveBeenLastCalledWith("advisor_reissue_quote_request_address", { p_quote_request_id: 7 });
    await correctQuoteRequestNote(21, { kind: "call", notedOn: "2026-11-11", body: "Loss runs, three years." });
    expect(rpc).toHaveBeenLastCalledWith("advisor_correct_quote_request_note", {
      p_note_id: 21, p_kind: "call", p_noted_on: "2026-11-11", p_body: "Loss runs, three years.",
    });
  });

  // N-2.1. Break caught: a cost area sent as an empty list or zero instead of left out (which would read as quoted, not "Not quoted"), or under the wrong parameter names.
  it("records a whole quote through record_quote, leaving out each cost area it doesn't hold", async () => {
    rpc.mockResolvedValueOnce({ data: { id: 3, kind: "firm_offer" }, error: null });
    await recordQuote(7, { kind: "firm_offer", receivedOn: "2026-11-14", expiresOn: "2026-12-14", startOn: "2027-01-01", adminFee: 42.5, adminFeeBasis: "per_employee_per_month", note: "By phone" });
    expect(rpc).toHaveBeenLastCalledWith("record_quote", {
      p_quote_request_id: 7, p_kind: "firm_offer", p_received_on: "2026-11-14", p_expires_on: "2026-12-14", p_start_on: "2027-01-01",
      p_admin_fee: 42.5, p_admin_fee_basis: "per_employee_per_month", p_one_off_fees: null, p_workers_comp: null, p_unemployment: null, p_medical: null, p_note: "By phone",
    });
  });

  // ADR 0029. Break caught: a carrier's premium, experience modification or minimum premium dropped on the way to the database, so the quote is recorded holding nothing.
  it("sends a workers' comp quote's premium, experience modification and minimum premium", async () => {
    rpc.mockResolvedValueOnce({ data: { id: 5, kind: "firm_offer" }, error: null });
    await recordQuote(7, { kind: "firm_offer", annualPremium: 18450, experienceMod: 0.92, minimumPremium: 0, workersComp: [{ state: "OR", class_code: "2003", rate: 4.12 }] });
    expect(rpc).toHaveBeenLastCalledWith("record_quote", expect.objectContaining({
      p_annual_premium: 18450, p_experience_mod: 0.92, p_minimum_premium: 0, p_workers_comp: [{ state: "OR", class_code: "2003", rate: 4.12 }], p_admin_fee: null,
    }));
  });

  // The site is deployed apart from the database (docs/SUPABASE_SETUP.md). Break caught: every PEO quote refused ("function not found") on a database that has no
  // lines yet, because the call named three arguments a PEO's quote never uses.
  it("names none of the workers' comp figures for a quote that holds none", async () => {
    rpc.mockResolvedValueOnce({ data: { id: 6, kind: "estimate" }, error: null });
    await recordQuote(7, { kind: "estimate", adminFee: 45, adminFeeBasis: "per_employee_per_month" });
    const sent = Object.keys(rpc.mock.calls.at(-1)![1] as object);
    expect(sent.filter((k) => /premium|experience_mod/.test(k))).toEqual([]);
  });

  // ADR 0029. Break caught: a carrier's quote that gives only one of the three figures (a premium with no modification stated, or a minimum alone) saved without it,
  // because the figures were only named when another of them was there.
  it.each([
    [{ annualPremium: 18450 }, { p_annual_premium: 18450, p_experience_mod: null, p_minimum_premium: null }],
    [{ experienceMod: 1.05 }, { p_annual_premium: null, p_experience_mod: 1.05, p_minimum_premium: null }],
    [{ minimumPremium: 0 }, { p_annual_premium: null, p_experience_mod: null, p_minimum_premium: 0 }],
  ])("sends a workers' comp quote that holds only %j", async (figures, sent) => {
    rpc.mockResolvedValueOnce({ data: { id: 5, kind: "estimate" }, error: null });
    await recordQuote(7, { kind: "estimate", ...figures });
    expect(rpc).toHaveBeenLastCalledWith("record_quote", expect.objectContaining(sent));
  });

  // N-2.1. Break caught: a form that has no one-off fees sending [] (the database refuses it, so the agent can't save), or a quote with no workers' comp stored as quoted.
  it("sends an empty cost area as left out, not as an empty list", async () => {
    rpc.mockResolvedValueOnce({ data: { id: 4, kind: "estimate" }, error: null });
    await recordQuote(7, { kind: "estimate", oneOffFees: [], workersComp: [], unemployment: [], medical: [{ plan: "Gold PPO", tier: "family", monthly: 1840 }] });
    expect(rpc).toHaveBeenLastCalledWith("record_quote", expect.objectContaining({
      p_one_off_fees: null, p_workers_comp: null, p_unemployment: null, p_medical: [{ plan: "Gold PPO", tier: "family", monthly: 1840 }],
    }));
  });

  // N-2.2. Break caught: the document named with the wrong parameter names, or the database's refusal (a file that isn't this quote request's, or isn't scanned clean) swallowed as a success.
  it("names a stored mail file as a quote's document through attach_quote_document, and says why the database refused one", async () => {
    rpc.mockResolvedValueOnce({ data: { id: 3, document_attachment_id: 51 }, error: null });
    await attachQuoteDocument(3, 51);
    expect(rpc).toHaveBeenLastCalledWith("attach_quote_document", { p_quote_id: 3, p_attachment_id: 51 });
    rpc.mockResolvedValueOnce({ data: null, error: { code: "22023", message: "That file isn't stored: it was blocked, not kept, or is still being checked" } });
    await expect(attachQuoteDocument(3, 52)).rejects.toThrow(/blocked, not kept, or is still being checked/);
  });

  // N-2.2, N-2.4. Break caught: the quotes read for another quote request, or the document left out so the page can't show or open it, or a quote's document row reshaped so a signed link can't be made from it.
  it("reads the quotes of one quote request, each with its document's name, size and place", async () => {
    tables.quotes = [{ id: 3, quote_request_id: 7, kind: "estimate", document: { id: 51, file_name: "proposal.pdf", size_bytes: 412000, storage_path: "s1/41/51-proposal.pdf" } }, { id: 2, quote_request_id: 7, kind: "estimate", document: null }];
    const quotes = await loadQuotes(7);
    expect(eqFilters).toContainEqual({ table: "quotes", column: "quote_request_id", value: 7 });
    expect(String(selects.filter((s) => s.table === "quotes").at(-1)?.columns)).toMatch(/document:quote_request_message_attachments\(id, file_name, size_bytes, storage_path\)/);
    expect(quotes.map((q) => q.id)).toEqual([3, 2]);
    expect(quotes[0].document?.file_name).toBe("proposal.pdf");
  });

  // N-2.2. Break caught: the file sent to another function or without its quote, the function's answer (stored, or blocked by the virus check) lost, or its refusal shown as a generic failure.
  it("uploads a quote document to quote-document-upload with its quote, and says what became of it or why it was refused", async () => {
    invoke.mockResolvedValueOnce({ data: { document: { attachment_id: 51, file_name: "quote.pdf", status: "stored" } }, error: null });
    const file = new File(["%PDF-1.4"], "quote.pdf", { type: "application/pdf" });
    await expect(uploadQuoteDocument(3, file)).resolves.toEqual({ attachmentId: 51, fileName: "quote.pdf", status: "stored" });
    const [name, options] = invoke.mock.calls.at(-1)!;
    expect(name).toBe("quote-document-upload");
    expect((options.body as FormData).get("quote_id")).toBe("3");
    expect(((options.body as FormData).get("file") as File).name).toBe("quote.pdf");
    invoke.mockResolvedValueOnce({ data: null, error: { context: new Response(JSON.stringify({ error: "This file isn't what its name says.", code: "mismatch" }), { status: 415 }) } });
    await expect(uploadQuoteDocument(3, file)).rejects.toThrow("This file isn't what its name says.");
  });

  // N-2.3. Break caught: the proposal asked of the wrong function or quote, its figures or their pages dropped or renamed, or a refusal shown as a generic failure.
  it("asks read-quote-document to read a quote's document and returns a draft in recordQuote's shape with the page of each figure, or the refusal's words", async () => {
    invoke.mockResolvedValueOnce({
      data: {
        status: "proposed",
        proposal: { draft: { adminFee: 40, adminFeeBasis: "per_employee_per_month", startOn: "2027-01-01" }, sources: { adminFee: "Page 1", startOn: "Page 2" } },
        request_id: "r1",
      },
      error: null,
    });
    await expect(readQuoteDocument(3)).resolves.toEqual({
      status: "proposed",
      message: null,
      draft: { adminFee: 40, adminFeeBasis: "per_employee_per_month", startOn: "2027-01-01" },
      sources: { adminFee: "Page 1", startOn: "Page 2" },
    });
    expect(invoke).toHaveBeenLastCalledWith("read-quote-document", { body: { quote_id: 3 } });
    invoke.mockResolvedValueOnce({ data: null, error: { context: new Response(JSON.stringify({ error: "This quote has no document to read.", code: "no_document" }), { status: 422 }) } });
    await expect(readQuoteDocument(3)).rejects.toThrow("This quote has no document to read.");
  });

  // ADR 0030. Break caught: several files asked of the wrong quote request, the files or the disagreements dropped, or a refusal shown as a generic failure.
  it("asks read-quote-document to read several files of one quote request together and returns one draft, where the files disagree, and how each file went", async () => {
    const conflicts = [{ figure: "startOn", line: null, values: [{ value: { startOn: "2027-01-01" }, source: "a.pdf, Page 1" }, { value: { startOn: "2027-02-01" }, source: "b.pdf, Page 1" }] }];
    const files = [{ attachment_id: 61, file_name: "a.pdf", status: "extracted" }, { attachment_id: 62, file_name: "b.pdf", status: "encrypted" }, { attachment_id: 63, file_name: "c.pdf", status: "another_peo", peo_named: "Insperity" }];
    invoke.mockResolvedValueOnce({
      data: { status: "proposed", proposal: { draft: { adminFee: 85, adminFeeBasis: "per_employee_per_month" }, sources: { adminFee: "a.pdf, Page 1" }, conflicts }, files, request_id: "r1" },
      error: null,
    });
    await expect(readQuoteDocuments(7, [61, 62])).resolves.toEqual({
      status: "proposed",
      message: null,
      draft: { adminFee: 85, adminFeeBasis: "per_employee_per_month" },
      sources: { adminFee: "a.pdf, Page 1" },
      conflicts,
      files: [{ attachmentId: 61, fileName: "a.pdf", status: "extracted" }, { attachmentId: 62, fileName: "b.pdf", status: "encrypted" }, { attachmentId: 63, fileName: "c.pdf", status: "another_peo", peoNamed: "Insperity" }],
    });
    expect(invoke).toHaveBeenLastCalledWith("read-quote-document", { body: { quote_request_id: 7, attachment_ids: [61, 62] } });
    invoke.mockResolvedValueOnce({ data: null, error: { context: new Response(JSON.stringify({ error: "A file isn't on this quote request's own emails.", code: "not_on_this_quote_request" }), { status: 422 }) } });
    await expect(readQuoteDocuments(7, [61])).rejects.toThrow("A file isn't on this quote request's own emails.");
  });

  // N-2.3. Break caught: a draft whose keys or line shapes recordQuote does not take, so confirming a proposal loses or renames a figure.
  it("a read draft is exactly what recordQuote takes: once the broker adds the kind, it is recorded with every proposed figure and nothing else", async () => {
    invoke.mockResolvedValueOnce({
      data: {
        status: "proposed",
        proposal: {
          draft: {
            adminFee: 3.5, adminFeeBasis: "percent_of_payroll", expiresOn: "2026-12-01",
            oneOffFees: [{ name: "Setup", amount: 500 }],
            workersComp: [{ state: "TX", class_code: "8810", rate: 0.4 }],
            unemployment: [{ state: "TX", charge: "peo_rate", rate: 2.7 }],
            medical: [{ plan: "Gold", tier: "family", monthly: 1800 }],
          },
          sources: {},
        },
      },
      error: null,
    });
    const reading = await readQuoteDocument(3);
    rpc.mockResolvedValueOnce({ data: { id: 9 }, error: null });
    await recordQuote(5, { kind: "firm_offer", ...reading.draft });
    expect(rpc).toHaveBeenLastCalledWith("record_quote", {
      p_quote_request_id: 5, p_kind: "firm_offer", p_received_on: null, p_expires_on: "2026-12-01", p_start_on: null,
      p_admin_fee: 3.5, p_admin_fee_basis: "percent_of_payroll",
      p_one_off_fees: [{ name: "Setup", amount: 500 }], p_workers_comp: [{ state: "TX", class_code: "8810", rate: 0.4 }],
      p_unemployment: [{ state: "TX", charge: "peo_rate", rate: 2.7 }], p_medical: [{ plan: "Gold", tier: "family", monthly: 1800 }], p_note: null,
    });
  });

  // N-1.4. Break caught: a decline sent without its reason and the PEO's words, so the database refuses it or keeps nothing.
  it("records a decline with its reason and the PEO's words", async () => {
    await updateQuoteRequest(7, { status: "declined", receivedOn: null, expiresOn: null, startOn: null, adminFeePepm: null, note: null, declineReason: "pricing", declineWords: "Below our floor" });
    expect(rpc).toHaveBeenLastCalledWith("advisor_update_quote_request", {
      p_quote_request_id: 7, p_status: "declined", p_received_on: null, p_expires_on: null, p_start_on: null,
      p_admin_fee_pepm: null, p_note: null, p_decline_reason: "pricing", p_decline_words: "Below our floor",
    });
  });

  // N-1.2. Break caught: a status sent through the answer function (which refuses the open statuses), or under the wrong parameter names.
  it("records an open status through advisor_set_quote_request_status", async () => {
    rpc.mockResolvedValueOnce({ data: { id: 7, status: "question_open" }, error: null });
    await setQuoteRequestStatus(7, "question_open");
    expect(rpc).toHaveBeenLastCalledWith("advisor_set_quote_request_status", { p_quote_request_id: 7, p_status: "question_open" });
  });

  // N-1.2. Break caught: a refused status that looks recorded, or shown as a generic failure instead of the database's words.
  it("says why the database refused an open status, in its words", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "22023", message: "TriNet is already Acknowledged." } });
    await expect(setQuoteRequestStatus(7, "acknowledged")).rejects.toThrow("TriNet is already Acknowledged.");
  });

  // N-1.1. Break caught: Accept or Dismiss sent to the status function (which would write around the suggestion's record), or under the wrong parameter names.
  it("settles a reply's suggestion through advisor_decide_reply_suggestion", async () => {
    rpc.mockResolvedValueOnce({ data: { message_id: 41, suggestion_outcome: "accepted" }, error: null });
    await decideReplySuggestion(41, "accept");
    expect(rpc).toHaveBeenLastCalledWith("advisor_decide_reply_suggestion", { p_message_id: 41, p_decision: "accept" });
  });

  // N-1.3. Break caught: the quote request, the agent's words or the answers it names lost on the way (a request that asks the employer nothing, or about no question).
  it("asks the employer about a question through advisor_ask_about_question, with the quote request, the trimmed words, the answers and the PEO's own questions", async () => {
    rpc.mockResolvedValueOnce({ data: { request_id: 5 }, error: null });
    await askAboutQuestion(7, "  How many work part time?  ", ["census"], [{ peo_id: 3, key: "k", question: "Q?" }]);
    expect(rpc).toHaveBeenLastCalledWith("advisor_ask_about_question", {
      p_quote_request_id: 7, p_message: "How many work part time?", p_fields: ["census"], p_extra_questions: [{ peo_id: 3, key: "k", question: "Q?" }],
    });
  });

  it("opens a PEO mail attachment through a signed link from the peo-mail bucket, as a download under its own name", async () => {
    createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://files.example/signed" }, error: null });
    await expect(mailAttachmentUrl({ storage_path: "s1/41/51-proposal.pdf", file_name: "proposal.pdf" })).resolves.toBe("https://files.example/signed");
    expect(createSignedUrl).toHaveBeenCalledWith("peo-mail", "s1/41/51-proposal.pdf", expect.any(Number), { download: "proposal.pdf" });
  });

  it("won't try to open an attachment with no stored file", () => {
    createSignedUrl.mockReset();
    expect(() => mailAttachmentUrl({ storage_path: null, file_name: "invoice.pdf" })).toThrow(/blocked, not kept, or is still being checked/);
    expect(createSignedUrl).not.toHaveBeenCalled();
  });

  it("names the winning quote when marking a submission won, and nothing otherwise", async () => {
    await setStatus("s1", "won", " Signed ", 7);
    expect(rpc).toHaveBeenLastCalledWith("set_submission_status", { p_session_id: "s1", p_status: "won", p_note: "Signed", p_won_quote_request_id: 7 });
    await setStatus("s1", "lost", "", 7);
    expect(rpc).toHaveBeenLastCalledWith("set_submission_status", { p_session_id: "s1", p_status: "lost", p_note: null, p_won_quote_request_id: null });
  });

});
});

describe("the PEOs page's reads and writes", () => {
  beforeEach(() => {
    rpc.mockReset();
    for (const t of Object.keys(tables)) delete tables[t];
  });

  it("learns whether the signed-in advisor is an admin from the database's own role check", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    expect(await fetchIsAdmin()).toBe(true);
    expect(rpc).toHaveBeenCalledWith("has_role", { _role: "admin" });
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await fetchIsAdmin()).toBe(false);
  });

  it("learns whether the signed-in person holds a platform role from the database's own check", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    expect(await fetchHasPlatformRole()).toBe(true);
    expect(rpc).toHaveBeenCalledWith("is_advisor");
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await fetchHasPlatformRole()).toBe(false);
  });

  it("reads the catalogue a member with no platform role may read, through peo_catalog and no table, as the version in use", async () => {
    rpc.mockResolvedValue({
      data: [
        { id: 2, name: "Justworks", listed: false, profile: null },
        { id: 1, name: "TriNet", listed: true, profile: { id: 10, version: 3, published_at: "2026-11-01T00:00:00Z", min_headcount: 5, sources: { min_headcount: { kind: "document", name: "Guide", checked_on: "2026-10-30" } } } },
      ],
      error: null,
    });
    const [justworks, trinet] = await loadPeoCatalogDirectory();
    expect(rpc).toHaveBeenCalledWith("peo_catalog");
    expect(justworks).toMatchObject({ id: 2, name: "Justworks", listed: false, versions: [] });
    expect(trinet.versions.map((v) => [v.id, v.version, v.status, v.profile.rules.minHeadcount, v.profile.contacts])).toEqual([[10, 3, "published", 5, []]]);
  });

  it("says why when the catalogue can't be read", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(loadPeoCatalogDirectory()).rejects.toThrow();
  });

  // ADR 0029. Break caught: a carrier in the admin's directory read as a PEO; or a carrier added as a PEO because its line never reached the database; or, on a
  // database that has no lines yet, every PEO refused because the call named an argument it does not have.
  it("reads each market's line, adds a carrier with its line, and names no line when it adds a PEO", async () => {
    tables.peos = [{ id: 1, name: "TriNet", listed: true }, { id: 9, name: "Granite Ridge Mutual", listed: true, line: "workers_comp" }];
    tables.peo_profile_versions = [];
    tables.peo_contacts = [];
    selects.length = 0;
    expect((await loadPeoDirectory()).map((p) => [p.name, p.line])).toEqual([["Granite Ridge Mutual", "workers_comp"], ["TriNet", "peo"]]);
    // Every column is asked for, never the line by name: a database that has no lines yet has no such column, and naming it would fail the whole directory.
    expect(selects.find((q) => q.table === "peos")?.columns).toBe("*");
    rpc.mockResolvedValue({ data: { id: 10 }, error: null });
    await addPeo("Tidewater Casualty", "workers_comp");
    expect(rpc).toHaveBeenLastCalledWith("admin_add_peo", { p_name: "Tidewater Casualty", p_line: "workers_comp" });
    await addPeo("Harbor PEO");
    expect(rpc).toHaveBeenLastCalledWith("admin_add_peo", { p_name: "Harbor PEO" });
  });

  it("reads each PEO with its versions, newest first, and each version's contacts", async () => {
    tables.peos = [{ id: 1, name: "TriNet", listed: true }, { id: 2, name: "Justworks", listed: false }];
    tables.peo_profile_versions = [
      { id: 10, peo_id: 1, version: 1, status: "published", published_at: "2026-11-01T00:00:00Z", created_at: "2026-10-30T00:00:00Z", min_headcount: 5,
        sources: { min_headcount: { kind: "document", name: "Guide", checked_on: "2026-10-30" } } },
      { id: 11, peo_id: 1, version: 2, status: "draft", published_at: null, created_at: "2026-11-05T00:00:00Z", min_headcount: 10, sources: {} },
    ];
    tables.peo_contacts = [{ profile_version_id: 10, position: 1, name: "Dana Reyes", role: "Broker desk", email: null, phone: null }];
    // Alphabetical, whatever order the rows come in.
    const [justworks, trinet] = await loadPeoDirectory();
    expect(trinet).toMatchObject({ id: 1, name: "TriNet", listed: true });
    expect(trinet.versions.map((v) => [v.version, v.status, v.profile.rules.minHeadcount, v.profile.contacts.map((c) => c.name)])).toEqual([
      [2, "draft", 10, []],
      [1, "published", 5, ["Dana Reyes"]],
    ]);
    expect(justworks).toMatchObject({ id: 2, name: "Justworks", listed: false, versions: [] });
  });

  it("reads only the contacts of each PEO's version in use and its draft; an older version's on request, for its history", async () => {
    inFilters.length = 0;
    tables.peos = [{ id: 1, name: "TriNet", listed: true }];
    const published = (id: number, version: number) => ({ id, peo_id: 1, version, status: "published", published_at: "2026-11-01T00:00:00Z", created_at: "2026-10-30T00:00:00Z", sources: {} });
    tables.peo_profile_versions = [published(10, 1), published(11, 2), { id: 12, peo_id: 1, version: 3, status: "draft", revision: "r3", published_at: null, created_at: "2026-11-05T00:00:00Z", sources: {} }];
    tables.peo_contacts = [10, 11, 12].map((id) => ({ profile_version_id: id, position: 1, name: `Contact of ${id}`, role: null, email: null, phone: null }));
    const [trinet] = await loadPeoDirectory();
    expect(inFilters).toEqual([{ table: "peo_contacts", column: "profile_version_id", values: [12, 11] }]);
    expect(trinet.versions.map((v) => [v.version, v.revision, v.profile.contacts.map((c) => c.name)])).toEqual([
      [3, "r3", ["Contact of 12"]], [2, null, ["Contact of 11"]], [1, null, []],
    ]);
    const history = await loadVersionContacts([11, 10]);
    expect(history.get(10)).toEqual([{ name: "Contact of 10", role: null, email: null, phone: null }]);
    expect(history.get(11)).toEqual([{ name: "Contact of 11", role: null, email: null, phone: null }]);
  });

  it("asks for contacts a bounded number of versions at a time", async () => {
    inFilters.length = 0;
    tables.peo_contacts = [];
    await loadVersionContacts(Array.from({ length: 45 }, (_, i) => i + 1));
    expect(inFilters.map((f) => f.values.length)).toEqual([40, 5]);
    inFilters.length = 0;
    expect(await loadVersionContacts([])).toEqual(new Map());
    expect(inFilters).toEqual([]);
  });

  it("saves the whole draft, and records a re-check with the new sources, as the database takes them", async () => {
    rpc.mockResolvedValue({ data: {}, error: null });
    await savePeoDraft(1, { neededToQuote: [], neededBeforeSigning: [], censusLayout: null, documents: [], extraQuestions: [], contacts: [],
      rules: { minHeadcount: 5, statesServed: null, excludedIndustries: null, excludedClassCodes: null, minEnrolmentPercent: null, maxExperienceMod: null, excludedNaics: null },
      sources: { min_headcount: { kind: "document", name: "Guide", checkedOn: "2026-11-01" } } }, { draftRevision: "r3", inUseVersion: 2 });
    expect(rpc).toHaveBeenCalledWith("admin_save_peo_profile", { p_peo_id: 1, p_draft_revision: "r3", p_in_use_version: 2, p_profile: expect.objectContaining({
      min_headcount: 5, sources: { min_headcount: { kind: "document", name: "Guide", checked_on: "2026-11-01" } } }) });
    await publishPeoDraft(1, "r3");
    expect(rpc).toHaveBeenLastCalledWith("admin_publish_peo_profile", { p_peo_id: 1, p_draft_revision: "r3" });
    await recheckPeoProfile(1, ["min_headcount", "answers"], { kind: "person", name: "Dana Reyes", role: "Broker desk", checkedOn: "2026-11-10" });
    const source = { kind: "person", name: "Dana Reyes", role: "Broker desk", checked_on: "2026-11-10" };
    expect(rpc).toHaveBeenLastCalledWith("admin_recheck_peo_profile", { p_peo_id: 1, p_sources: { min_headcount: source, answers: source } });
  });

  it("shows the database's own words when it refuses a save", async () => {
    failWith({ message: "A census file is CSV or xlsx", code: "22023" });
    const err = await caught(() => savePeoDraft(1, { neededToQuote: [], neededBeforeSigning: [], censusLayout: null, documents: [], extraQuestions: [], contacts: [],
      rules: { minHeadcount: null, statesServed: null, excludedIndustries: null, excludedClassCodes: null, minEnrolmentPercent: null, maxExperienceMod: null, excludedNaics: null }, sources: {} }, { draftRevision: null, inUseVersion: null }));
    expect(err.message).toBe("A census file is CSV or xlsx");
  });
});

describe("documentFile: an uploaded document's file, for a bundle", () => {
  beforeEach(() => {
    download.mockReset();
    buckets.length = 0;
  });

  it("reads the file from the documents bucket by its path, on the caller's own storage rights", async () => {
    const file = new Blob(["%PDF"]);
    download.mockResolvedValue({ data: file, error: null });
    expect(await documentFile({ storage_path: "u1/loss-runs.pdf" })).toBe(file);
    expect(buckets).toEqual(["documents"]);
    expect(download).toHaveBeenCalledWith("u1/loss-runs.pdf");
  });

  it("fails with a fixed message, never the path, when storage refuses it (a blocked or unscanned file)", async () => {
    download.mockResolvedValue({ data: null, error: { message: "Object not found: u1/loss-runs.pdf" } });
    const err = await caught(() => documentFile({ storage_path: "u1/loss-runs.pdf" }));
    expect(err.message).toBe("Couldn't open that file.");
  });

  it("says the session ended, for a lapsed token, so the page can send the advisor to sign in", async () => {
    download.mockResolvedValue({ data: null, error: { message: "jwt expired" } });
    const err = await caught(() => documentFile({ storage_path: "u1/loss-runs.pdf" }));
    expect(err.message).toBe("Your session has expired. Sign in again to continue.");
    expect(err.unauthenticated).toBe(true);
  });
});

describe("the firm's record of who did what", () => {
  beforeEach(() => rpc.mockReset());

  it("reports a file downloaded by the kind and the record's id alone", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await recordActivity("document_downloaded", "document", "d1");
    expect(rpc).toHaveBeenCalledWith("record_member_activity", { p_kind: "document_downloaded", p_record_type: "document", p_record_id: "d1" });
  });

  it("never fails the caller when the record can't be written", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "You are not a member of that record's firm", code: "42501" } });
    await expect(recordActivity("document_downloaded", "document", "d1")).resolves.toBeUndefined();
    rpc.mockRejectedValueOnce(new Error("offline"));
    await expect(recordActivity("packet_downloaded", "manuscript", "v1")).resolves.toBeUndefined();
  });

  it("asks which firms the caller currently owns, by name, so the page can say which one it wants", async () => {
    rpc.mockResolvedValueOnce({ data: [{ firm_id: "firm-1", name: "Alpha" }, { firm_id: "firm-2", name: "Beta" }], error: null });
    await expect(fetchOwnedFirms()).resolves.toEqual([{ firm_id: "firm-1", name: "Alpha" }, { firm_id: "firm-2", name: "Beta" }]);
    expect(rpc).toHaveBeenCalledWith("my_owner_firms");
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(fetchOwnedFirms()).resolves.toEqual([]);
  });

  const row = (id: number) => ({ entry_key: `k${id}`, at: `2026-11-12T10:00:${String(id % 60).padStart(2, "0")}Z`, actor_id: "u1", actor_email: "a@x.test", kind: "submission_viewed", record_type: "submission", record_id: `s${id}`, subject_user_id: null, subject_email: null, role: null });

  it("asks for the first page with the filters it was given, and one more row to know whether another page follows", async () => {
    rpc.mockResolvedValue({ data: [row(3), row(2), row(1)], error: null });
    const page = await listFirmActivity("firm-1", { person: "u1", kind: "send_recorded", after: null });
    expect(rpc).toHaveBeenCalledWith("firm_activity_list", {
      p_firm_id: "firm-1", p_person: "u1", p_kind: "send_recorded", p_limit: FIRM_ACTIVITY_PAGE_SIZE + 1, p_before_at: null, p_before_key: null, p_nevermore: false,
    });
    expect(page.entries.map((e) => e.entry_key)).toEqual(["k3", "k2", "k1"]);
    expect(page.hasMore).toBe(false);
  });

  it("asks for the page after the last entry the reader saw, by its time and key, never by a count of rows", async () => {
    rpc.mockResolvedValue({ data: Array.from({ length: FIRM_ACTIVITY_PAGE_SIZE + 1 }, (_, i) => row(100 - i)), error: null });
    const page = await listFirmActivity("firm-1", { person: null, kind: null, after: { at: "2026-11-12T09:00:00Z", key: "k77" } });
    expect(rpc).toHaveBeenCalledWith("firm_activity_list", {
      p_firm_id: "firm-1", p_person: null, p_kind: null, p_limit: FIRM_ACTIVITY_PAGE_SIZE + 1, p_before_at: "2026-11-12T09:00:00Z", p_before_key: "k77", p_nevermore: false,
    });
    expect(page.entries).toHaveLength(FIRM_ACTIVITY_PAGE_SIZE);
    expect(page.hasMore).toBe(true);
    expect(page.entries.at(-1)?.entry_key).toBe(`k${100 - (FIRM_ACTIVITY_PAGE_SIZE - 1)}`);
  });

  it("says no page follows when the record ends exactly at the end of a page", async () => {
    rpc.mockResolvedValue({ data: Array.from({ length: FIRM_ACTIVITY_PAGE_SIZE }, (_, i) => row(100 - i)), error: null });
    const page = await listFirmActivity("firm-1", { person: null, kind: null, after: null });
    expect(page.entries).toHaveLength(FIRM_ACTIVITY_PAGE_SIZE);
    expect(page.hasMore).toBe(false);
  });

  it("is refused for anyone who isn't an owner of the firm, and says so as a refusal", async () => {
    failWith({ message: "Only a firm's owners can read its record", code: "42501" });
    expect((await caught(() => listFirmActivity("firm-1", { person: null, kind: null, after: null }))).forbidden).toBe(true);
  });

  it("filters by Nevermore with the filter's own flag, never by an id, and by a person with their id and no flag", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await listFirmActivity("firm-1", { person: NEVERMORE_FILTER, kind: null, after: null });
    expect(rpc).toHaveBeenLastCalledWith("firm_activity_list", expect.objectContaining({ p_person: null, p_nevermore: true }));
    await listFirmActivity("firm-1", { person: "u1", kind: null, after: null });
    expect(rpc).toHaveBeenLastCalledWith("firm_activity_list", expect.objectContaining({ p_person: "u1", p_nevermore: false }));
  });

  it("lists the people who appear in the record", async () => {
    rpc.mockResolvedValue({ data: [{ user_id: "u1", email: "a@x.test", is_nevermore: false }], error: null });
    await expect(listFirmActivityPeople("firm-1")).resolves.toEqual([{ user_id: "u1", email: "a@x.test", is_nevermore: false }]);
    expect(rpc).toHaveBeenCalledWith("firm_activity_people", { p_firm_id: "firm-1" });
  });
});

describe("referral partners belong to a firm", () => {
  beforeEach(() => {
    rpc.mockReset();
    eqFilters.length = 0;
    for (const k of Object.keys(tables)) delete tables[k];
  });

  it("reads one firm's partners", async () => {
    tables.referral_partners = [{ firm_id: "firm-a", code: "x", name: "X" }];
    await listReferralPartners("firm-a");
    expect(eqFilters).toContainEqual({ table: "referral_partners", column: "firm_id", value: "firm-a" });
  });

  it("adds and renames a partner for the firm named", async () => {
    rpc.mockResolvedValue({ data: { firm_id: "firm-b", code: "x" }, error: null });
    await addReferralPartner("firm-b", "x", "X", "other");
    expect(rpc).toHaveBeenCalledWith("advisor_add_referral_partner", { p_firm_id: "firm-b", p_code: "x", p_name: "X", p_kind: "other" });
    rpc.mockResolvedValue({ data: { conflict: false, record: { firm_id: "firm-b", code: "x", name: "Y", kind: "other", version: 2 } }, error: null });
    await expect(updateReferralPartner("firm-b", "x", "Y", "other", 1)).resolves.toEqual({ conflict: false, partner: { firm_id: "firm-b", code: "x", name: "Y", kind: "other", version: 2 } });
    expect(rpc).toHaveBeenCalledWith("advisor_update_referral_partner", { p_firm_id: "firm-b", p_code: "x", p_name: "Y", p_kind: "other", p_version: 1 });
  });

  // Catches: a conflict read as a saved partner (so a stale save looks as if it worked), or its who and when dropped.
  it("reads a conflict: the current version and values, and who changed which field and when", async () => {
    rpc.mockResolvedValue({
      data: { conflict: true, currentVersion: 4, current: { name: "N", kind: "other" }, changed: [{ field: "name", value: "N", who: "Nevermore", at: "2026-11-14T10:00:00+00:00" }] },
      error: null,
    });
    await expect(updateReferralPartner("firm-b", "x", "Y", "other", 2)).resolves.toEqual({
      conflict: true,
      currentVersion: 4,
      current: { name: "N", kind: "other" },
      changed: [{ field: "name", value: "N", who: "Nevermore", at: "2026-11-14T10:00:00+00:00" }],
    });
  });

  // Catches: an answer with a missing or malformed part being taken as a saved partner or as an empty conflict, so a failed save looks like a success.
  it.each([
    ["a conflict whose changed entry has no who", { conflict: true, currentVersion: 4, current: { name: "N", kind: "other" }, changed: [{ field: "name", value: "N", at: "2026-11-14T10:00:00+00:00" }] }],
    ["a conflict with a changed entry that is not an object", { conflict: true, currentVersion: 4, current: { name: "N", kind: "other" }, changed: ["name"] }],
    ["a conflict with no current values", { conflict: true, currentVersion: 4, changed: [] }],
    ["a conflict with no current version", { conflict: true, current: { name: "N", kind: "other" }, changed: [] }],
    ["a saved partner with no version", { conflict: false, record: { firm_id: "firm-b", code: "x", name: "Y", kind: "other" } }],
    ["a saved answer with no partner", { conflict: false }],
    ["neither shape", { ok: true }],
  ])("treats %s as a failed save, never a success or an empty conflict", async (_, data) => {
    rpc.mockResolvedValue({ data, error: null });
    await expect(updateReferralPartner("firm-b", "x", "Y", "other", 2)).rejects.toThrow("Couldn't save the partner.");
  });

  it("lists the firms the caller belongs to, by name", async () => {
    tables.firms = [{ id: "firm-a", name: "Alpha", address: "alpha" }];
    selects.length = 0;
    orders.length = 0;
    await expect(listMyFirms()).resolves.toEqual([{ id: "firm-a", name: "Alpha", address: "alpha" }]);
    expect(selects).toContainEqual({ table: "firms", columns: "id, name, address" });
    expect(orders).toContainEqual({ table: "firms", column: "name" });
  });

  it("asks for one firm's funnel by source, so another membership's volume cannot push its rows out", async () => {
    rpc.mockResolvedValue({ data: [{ referral_code: "x", firm_id: "firm-b" }], error: null });
    const from = new Date("2026-10-01T00:00:00Z");
    const to = new Date("2026-11-01T00:00:00Z");
    await expect(loadIntakeSources(from, to, "firm-b")).resolves.toEqual([{ referral_code: "x", firm_id: "firm-b" }]);
    expect(rpc).toHaveBeenCalledWith("advisor_intake_sources", { p_from: from.toISOString(), p_to: to.toISOString(), p_firm_id: "firm-b" });
  });

  it("asks once for each of the caller's firms when no single firm is the page's, and joins the answers with the firms, the busiest source first", async () => {
    tables.firms = [{ id: "firm-a", name: "Alpha", address: "alpha" }, { id: "firm-b", name: "Beta", address: "beta" }];
    const started: Record<string, number> = { "firm-a": 2, "firm-b": 7 };
    rpc.mockImplementation(async (_fn: string, args: { p_firm_id: string }) => ({ data: [{ referral_code: "x", firm_id: args.p_firm_id, started: started[args.p_firm_id] }], error: null }));
    const { firms, rows } = await loadIntakeSourcesOfMyFirms(new Date("2026-10-01T00:00:00Z"), new Date("2026-11-01T00:00:00Z"));
    expect(firms.map((f) => f.name)).toEqual(["Alpha", "Beta"]);
    expect(rows.map((r) => r.firm_id)).toEqual(["firm-b", "firm-a"]);
    expect(rpc.mock.calls.map((c) => (c[1] as { p_firm_id: string }).p_firm_id)).toEqual(["firm-a", "firm-b"]);
  });
});
