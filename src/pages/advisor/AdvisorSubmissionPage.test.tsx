import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EMPTY_CHAMBER_DATA } from "@/data/chamberTypes";
import { CARRIER_SEND_NOTICE } from "@/data/legalWording";
import type { Manuscript } from "@/data/manuscript";
import type { Supplement } from "@/data/peoSupplement";
import { workersCompFilename, type WorkersCompApplication } from "@/data/workersCompApplication";
import type { SubmissionDetail } from "@/lib/advisorApi";
import { toast } from "sonner";
import { goOffline, goOnline, restoreConnection } from "@/test/connection";
import { blobBytes, blobText } from "@/test/blob";
import { allStatuses, expectStatusesOutsideBusy, spoken, watchSlowTimers } from "@/test/loading";
import { unzip } from "@/test/zip";

const signOut = vi.fn();
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { email: "adv@example.com" }, signOut }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const api = {
  loadSubmission: vi.fn(),
  listEmailProblems: vi.fn(),
  setStatus: vi.fn(),
  setNeedsAction: vi.fn(),
  requestInformation: vi.fn(),
  askAboutQuestion: vi.fn(),
  addNote: vi.fn(),
  reviewField: vi.fn(),
  saveManuscriptVersion: vi.fn(),
  manuscriptUrl: vi.fn(),
  documentUrl: vi.fn(),
  recordQuoteSend: vi.fn(),
  updateQuoteRequest: vi.fn(),
  documentFile: vi.fn(),
  addQuoteRequestNote: vi.fn(),
  openQuoteRequestThread: vi.fn(),
  mailAttachmentUrl: vi.fn(),
  correctQuoteRequestNote: vi.fn(),
  reissueQuoteRequestAddress: vi.fn(),
  recordActivity: vi.fn(),
  fetchMyMailbox: vi.fn(),
};
vi.mock("@/lib/advisorApi", () => api);
// Sending the bundle to a PEO (M-2.1): the send's steps and the composer's read, and the bundle link the send issues (6.6b).
const peoSend = { loadPeoSendContext: vi.fn(), sendToPeo: vi.fn() };
vi.mock("@/lib/peoSendApi", () => peoSend);
// Following up and withdrawing (M-2.4), and the withdrawal offered with Won, Lost or Archived.
const peoFollowUp = { followUpPeo: vi.fn(), withdrawFromPeo: vi.fn(), closeSubmissionAndWithdraw: vi.fn() };
vi.mock("@/lib/peoFollowUpApi", () => peoFollowUp);
const issueBundleLink = vi.fn();
vi.mock("@/lib/bundleLink", () => ({ issueBundleLink: (...a: unknown[]) => issueBundleLink(...a), supabaseBundleLinkDeps: async () => ({}) }));
vi.mock("@/lib/brokerAuth", () => ({ startBrokerSignIn: vi.fn() }));
// Which PEOs the employer authorized (M-1.1): TriNet may receive the packet, Insperity was never authorized.
const loadPeoAuthorizations = vi.fn(async (..._a: unknown[]) => [] as unknown[]);
vi.mock("@/lib/peoAuthorizationsApi", () => ({ loadPeoAuthorizations: (...a: unknown[]) => loadPeoAuthorizations(...a) }));
// The account that holds the submission (D-213), as the database answers it: its id and name, or null.
const submissionAccount = vi.fn();
vi.mock("@/lib/accountPageApi", async () => ({ ...(await vi.importActual<object>("@/lib/accountPageApi")), getSubmissionAccount: (...a: unknown[]) => submissionAccount(...a) }));
// The intake as the database holds it at a download's click: what the page loaded, unless a test changes it since.
let intakeNow: { status: string; data_sha256: string | null; version: string | null } | null = null;
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => {
      const loaded = (await api.loadSubmission.mock.results.at(-1)?.value) as SubmissionDetail;
      const v = loaded.submission?.version;
      return { data: intakeNow ?? { status: loaded.intakeStatus, data_sha256: loaded.submission?.data_sha256 ?? null, version: v === undefined ? null : String(v) }, error: null };
    } }) }) }),
  },
}));
const downloadBlob = vi.fn();
vi.mock("@/lib/downloadFile", () => ({ downloadBlob: (...a: unknown[]) => downloadBlob(...a) }));
const buildManuscriptPdf = vi.fn((m: Manuscript, _opts?: unknown) => ({ blob: new Blob(["%PDF"]), filename: `${m.fileId}.pdf`, pageCount: 1 }));
vi.mock("@/lib/manuscriptPdf", () => ({ buildManuscriptPdf: (m: Manuscript, o: unknown) => buildManuscriptPdf(m, o) }));
const buildSupplementPdf = vi.fn((s: Supplement) => ({ blob: new Blob(["%PDF"]), filename: `${s.fileId}-${s.peo}.pdf`, pageCount: 1 }));
vi.mock("@/lib/supplementPdf", () => ({ buildSupplementPdf: (s: Supplement) => buildSupplementPdf(s) }));
const buildWorkersCompPdf = vi.fn((a: WorkersCompApplication) => ({ blob: new Blob(["%PDF"]), filename: workersCompFilename(a), pageCount: 1 }));
vi.mock("@/lib/workersCompPdf", () => ({ buildWorkersCompPdf: (a: WorkersCompApplication) => buildWorkersCompPdf(a) }));

// The PEOs the database lists (public.peo_catalog()), as src/lib/peoCatalog.ts reads them.
let peoCatalogRows: unknown = [];
// Set to make the next reads hang or fail; each read takes the next one, then the rows above are read.
const peoCatalogReads: (() => Promise<unknown>)[] = [];
vi.mock("@/lib/peoCatalog", async () => {
  const { parsePeoCatalog } = await import("@/data/peoProfiles");
  return { readPeoCatalog: async () => parsePeoCatalog(await (peoCatalogReads.shift()?.() ?? peoCatalogRows)) };
});

const { default: AdvisorSubmissionPage } = await import("./AdvisorSubmissionPage");

const signedData = { ...EMPTY_CHAMBER_DATA, company_name: "Signed Co", employee_count: 12, pay_frequency: "Bi-weekly" };

const detail = (over: Partial<SubmissionDetail> = {}): SubmissionDetail => ({
  id: "s1",
  line: "peo",
  userId: "prospect-1",
  fileId: "EAA-2026-S1",
  intakeStatus: "submitted",
  pipelineStatus: "submitted",
  needsAction: { on: false, note: null, at: null, by: null, byEmail: null },
  createdAt: "2026-10-01T00:00:00Z",
  updatedAt: "2026-10-01T00:00:00Z",
  source: { referral_code: null, utm_source: null, utm_medium: null, utm_campaign: null },
  sourcePartnerName: null,
  data: signedData,
  // As stored: only what the prospect gave, before the browser fills in empty fields.
  storedAnswers: { company_name: "Signed Co", employee_count: 12, pay_frequency: "Bi-weekly" },
  provenance: {
    employee_count: {
      status: "inferred",
      source: { kind: "transcript", message_id: "m2", quote: "about a dozen people" },
      updated_at: "2026-10-01T00:00:00Z",
    },
  },
  certified: true,
  signed: null,
  submission: {
    signer_name: "Jo Doe",
    signer_title: "CEO",
    signed_at: "2026-10-01T12:00:00Z",
    certified_at: "2026-10-01T12:00:05Z",
    data_sha256: "c".repeat(64),
    file_id: "EAA-2026-S1",
    chamber_data: signedData,
  },
  transcript: [
    { id: "m1", sender: "lenore", text: "How many people work for you?", timestamp: "9:00" },
    { id: "m2", sender: "user", text: "We're about a dozen people.", timestamp: "9:01" },
  ],
  contactName: "Pat Prospect",
  phone: null,
  history: [
    { id: 2, session_id: "s1", from_status: "draft", to_status: "submitted", note: "Prospect certified the intake", changed_by: "prospect-1", changed_by_email: null, changed_at: "2026-10-01T12:00:05Z" },
    { id: 1, session_id: "s1", from_status: null, to_status: "draft", note: "Intake started", changed_by: "prospect-1", changed_by_email: null, changed_at: "2026-10-01T00:00:00Z" },
  ],
  notes: [],
  reviews: {},
  reviewEvents: [],
  versions: [],
  transcriptChangedSinceCertified: false,
  documents: [
    { id: "d1", file_name: "census.xlsx", file_size: "12 KB", category: "employee_census", status: "uploaded", storage_path: "prospect-1/x_census.xlsx", created_at: "2026-10-01T00:00:00Z" },
  ],
  documentEvents: [],
  informationRequests: [],
  quoteRequests: [],
  quoteRequestEvents: [],
  quoteRequestNotes: [],
  quoteRequestAddresses: [],
  quoteRequestMessages: [],
  quoteRequestMailAttachments: [],
  quoteRequestThreadReads: [],
  currentVersion: 1,
  certificationLacksSnapshot: false,
  extraAnswers: {},
  wonQuoteRequestId: null,
  ...over,
});

// The page tells the menu's counts when it marks a thread read (story CRM-S1.1c), so it needs the app's query client.
const queryClient = new QueryClient();
// A panel's heading is on screen from the first draw (CRM-S2.1 draws each panel's frame at once, with grey lines inside), so a test that
// wants the panel's real content first waits for the submission's own title, which only the loaded page has.
const panelOf = async (heading: string) => {
  await screen.findByRole("heading", { level: 1 });
  return screen.getByRole("heading", { name: heading }).closest("section")!;
};

const renderPage = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/advisor/submissions/s1"]}>
        <Routes>
          <Route path="/advisor/submissions/:id" element={<AdvisorSubmissionPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

// The workspace as a platform admin on a support session sees it (CRM-P2.4): read only, and no file leaves the product.
const supportWorkspace = (isSupport: boolean) => ({
  firm: { id: "f1", name: "Acme", address: "acme" }, role: isSupport ? "Nevermore support" : "Owner", isOwner: !isSupport, isSupport,
  supportEndsAt: null, supportSessionId: null, isPlatformAdmin: isSupport, person: "Sam",
}) as const;
const renderAs = async (isSupport: boolean) => {
  const { WorkspaceContext } = await import("@/components/workspace/useWorkspace");
  return render(
    <QueryClientProvider client={queryClient}>
      <WorkspaceContext.Provider value={supportWorkspace(isSupport)}>
        <MemoryRouter initialEntries={["/advisor/submissions/s1"]}>
          <Routes>
            <Route path="/advisor/submissions/:id" element={<AdvisorSubmissionPage />} />
          </Routes>
        </MemoryRouter>
      </WorkspaceContext.Provider>
    </QueryClientProvider>,
  );
};

const GoTo = ({ id }: { id: string }) => {
  const navigate = useNavigate();
  return <button onClick={() => navigate(`/advisor/submissions/${id}`)}>go to {id}</button>;
};
const renderWithNavigation = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/advisor/submissions/s1"]}>
        <GoTo id="s2" />
        <GoTo id="s1" />
        <Routes>
          <Route path="/advisor/submissions/:id" element={<AdvisorSubmissionPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

// The request being drafted lives in Ask the prospect. Role queries over the whole page cost seconds each in a page this
// large (every button and list is checked for being visible), and a full run under load crossed the 5 second limit on
// them; asked of the one section, each takes milliseconds.
const ask = () => screen.getByRole("heading", { name: "Ask the prospect", hidden: true }).closest("section")!;

describe("AdvisorSubmissionPage", () => {
  // A test that fakes the clock gets the real one back even when it fails.
  afterEach(() => vi.useRealTimers());

  beforeEach(() => {
    peoCatalogRows = [];
    peoCatalogReads.length = 0;
    for (const fn of Object.values(api)) fn.mockReset();
    vi.mocked(toast.error).mockReset();
    downloadBlob.mockReset();
    buildManuscriptPdf.mockClear();
    api.loadSubmission.mockResolvedValue(detail());
    api.listEmailProblems.mockResolvedValue([]);
    intakeNow = null;
  });

  // Catches: New quote's step 3 not being able to draw this page for the intake of an opportunity (CRM-Q2.4, D-1770): the page reading only its address's id, so it cannot be placed in the overlay.
  it("shows the submission it is given by prop, with no address naming one", async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/new-quote/o1"]}>
          <AdvisorSubmissionPage submissionId="s7" embedded />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByRole("heading", { name: "Signed Co" });
    expect(api.loadSubmission).toHaveBeenCalledWith("s7", true);
  });

  // Catches: an address that names another submission (the route's :id) winning over the one New quote asked for, so the overlay shows the wrong intake. Found by mutation, not by a red test.
  it("shows the submission it is given even when the address names another", async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/advisor/submissions/s1"]}>
          <Routes><Route path="/advisor/submissions/:id" element={<AdvisorSubmissionPage submissionId="s7" embedded />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByRole("heading", { name: "Signed Co" });
    expect(api.loadSubmission).toHaveBeenCalledWith("s7", true);
    expect(api.loadSubmission).not.toHaveBeenCalledWith("s1", expect.anything());
  });

  // Catches: the overlay showing a link to the all-submissions queue inside New quote, which would leave the flow (its own Back and Save and close are the way out).
  it("embedded in New quote, shows no link back to all submissions, while loading and loaded", async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/new-quote/o1"]}>
          <AdvisorSubmissionPage submissionId="s7" embedded />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.queryByRole("link", { name: /All submissions/ })).not.toBeInTheDocument();
    await screen.findByRole("heading", { name: "Signed Co" });
    expect(screen.queryByRole("link", { name: /All submissions/ })).not.toBeInTheDocument();
  });

  // Catches: the certified line naming who and when but not which version, so a later certification (version 2) cannot be told from the first (CRM-Q2.4: "the version").
  it("names the certified version on the certified line", async () => {
    api.loadSubmission.mockResolvedValue(detail({ currentVersion: 2 }));
    renderPage();
    expect(await screen.findByText(/Certified by Jo Doe, CEO · .* · version 2/)).toBeInTheDocument();
  });

  // CRM-P2.3: a submission opened is written by the database when it hands the submission over, so the page asks for it
  // as an opening once per submission on screen and never reports a view itself.
  it("opens the submission as an opening once, and never reports a view itself", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "Signed Co" });
    expect(api.loadSubmission).toHaveBeenCalledWith("s1", true);
    expect(api.recordActivity).not.toHaveBeenCalledWith("submission_viewed", expect.anything(), expect.anything());
  });

  it("opens a second submission as an opening too", async () => {
    renderWithNavigation();
    await screen.findByRole("heading", { name: "Signed Co" });
    api.loadSubmission.mockImplementation((id: string) => Promise.resolve(detail({ id })));
    fireEvent.click(screen.getByRole("button", { name: "go to s2" }));
    await waitFor(() => expect(api.loadSubmission).toHaveBeenCalledWith("s2", true));
  });

  describe("its account (D-213, CRM-A2.1b)", () => {
    const inWorkspace = async (path = "/advisor/submissions/s1") => {
      const { WorkspaceContext } = await import("@/components/workspace/useWorkspace");
      return render(
        <QueryClientProvider client={queryClient}>
          <WorkspaceContext.Provider value={supportWorkspace(false)}>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route path="/advisor/submissions/:id" element={<AdvisorSubmissionPage />} />
              </Routes>
            </MemoryRouter>
          </WorkspaceContext.Provider>
        </QueryClientProvider>,
      );
    };
    // Braces: a function a beforeEach returns is called afterwards as its cleanup, and the mock is one.
    beforeEach(() => { submissionAccount.mockReset(); });

    // Catches: no line, a line that links somewhere else, a line asked of the wrong firm or submission.
    it("shows \"Account: <name>\", linking to the account, when the submission is on one", async () => {
      submissionAccount.mockResolvedValue({ id: "a1", name: "Harborview Dental Group" });
      await inWorkspace();
      const link = await screen.findByRole("link", { name: "Harborview Dental Group" }, { timeout: 4000 });
      expect(link).toHaveAttribute("href", "/accounts/a1");
      expect(link.closest("p")).toHaveTextContent("Account: Harborview Dental Group");
      expect(submissionAccount).toHaveBeenCalledWith("f1", "s1");
    });

    // Catches: a refresh clearing the account before asking again, so a failed lookup leaves the link gone.
    it("keeps the line when a refresh of the same submission cannot read its account", async () => {
      submissionAccount.mockResolvedValueOnce({ id: "a1", name: "Harborview Dental Group" }).mockRejectedValue(new Error("Couldn't load the account. Try again."));
      await inWorkspace();
      await screen.findByRole("link", { name: "Harborview Dental Group" }, { timeout: 4000 });
      api.addNote.mockResolvedValue(undefined);
      fireEvent.change(screen.getByLabelText("New note"), { target: { value: "Called the CFO" } });
      fireEvent.click(screen.getByRole("button", { name: "Add note" }));
      await waitFor(() => expect(submissionAccount).toHaveBeenCalledTimes(2), { timeout: 4000 });
      await new Promise((r) => setTimeout(r, 50));
      expect(screen.getByRole("link", { name: "Harborview Dental Group" })).toBeInTheDocument();
    });

    // Catches: the previous submission's account shown under the next submission while its own is read.
    it("shows nothing of one submission's account under another", async () => {
      const { WorkspaceContext } = await import("@/components/workspace/useWorkspace");
      submissionAccount.mockImplementation((_firm: string, id: string) => (id === "s1" ? Promise.resolve({ id: "a1", name: "Harborview Dental Group" }) : new Promise(() => {})));
      api.loadSubmission.mockImplementation((id: string) => Promise.resolve(detail({ id })));
      render(
        <QueryClientProvider client={queryClient}>
          <WorkspaceContext.Provider value={supportWorkspace(false)}>
            <MemoryRouter initialEntries={["/advisor/submissions/s1"]}>
              <GoTo id="s2" />
              <Routes>
                <Route path="/advisor/submissions/:id" element={<AdvisorSubmissionPage />} />
              </Routes>
            </MemoryRouter>
          </WorkspaceContext.Provider>
        </QueryClientProvider>,
      );
      await screen.findByRole("link", { name: "Harborview Dental Group" }, { timeout: 4000 });
      fireEvent.click(screen.getByRole("button", { name: "go to s2" }));
      await waitFor(() => expect(submissionAccount).toHaveBeenCalledWith("f1", "s2"));
      await screen.findByRole("heading", { name: "Signed Co" }, { timeout: 4000 });
      expect(screen.queryByRole("link", { name: "Harborview Dental Group" })).toBeNull();
    });

    it("replaces the line only by a successful answer, and drops it when the submission has none", async () => {
      submissionAccount.mockResolvedValueOnce({ id: "a1", name: "Harborview Dental Group" }).mockResolvedValue(null);
      await inWorkspace();
      await screen.findByRole("link", { name: "Harborview Dental Group" }, { timeout: 4000 });
      api.addNote.mockResolvedValue(undefined);
      fireEvent.change(screen.getByLabelText("New note"), { target: { value: "Called the CFO" } });
      fireEvent.click(screen.getByRole("button", { name: "Add note" }));
      await waitFor(() => expect(screen.queryByRole("link", { name: "Harborview Dental Group" })).toBeNull(), { timeout: 4000 });
    });

    // Catches: an "Account:" line with nothing after it, for a submission on no account or an account the person may not see (the database answers null for both).
    it("shows no line when there is no account to show", async () => {
      submissionAccount.mockResolvedValue(null);
      await inWorkspace();
      await screen.findByRole("heading", { level: 1, name: "Signed Co" }, { timeout: 4000 });
      await waitFor(() => expect(submissionAccount).toHaveBeenCalled());
      expect(screen.queryByText(/^Account:/)).toBeNull();
    });

    // Catches: the submission failing to load because its account could not be read.
    it("still shows the submission when its account could not be read, and no line", async () => {
      submissionAccount.mockRejectedValue(new Error("Couldn't load the account. Try again."));
      await inWorkspace();
      await screen.findByRole("heading", { level: 1, name: "Signed Co" }, { timeout: 4000 });
      await waitFor(() => expect(submissionAccount).toHaveBeenCalled());
      expect(screen.queryByText(/^Account:/)).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
    });

    // Catches: the account asked for before the workspace names a firm (the database never guesses one).
    it("asks nothing outside a workspace that names a firm", async () => {
      renderPage();
      await screen.findByRole("heading", { level: 1, name: "Signed Co" }, { timeout: 4000 });
      expect(submissionAccount).not.toHaveBeenCalled();
      expect(screen.queryByText(/^Account:/)).toBeNull();
    });
  });

  describe("loading (CRM-S2.1)", () => {
    // The panels every submission has. "PEO threads" and "Changed since signing" appear only for a submission that has them, so they
    // are not drawn in advance.
    const PANELS = [
      "What each PEO still needs", "Captured fields", "Transcript",
      "Needs advisor action", "Ask the prospect", "Quote requests", "Status", "Advisor packet", "Uploaded documents", "Internal notes", "Review audit trail",
    ];
    const slowLine = () => screen.queryByText("This is taking longer than usual.");
    const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    const pending = () => {
      let arrive!: (v: unknown) => void;
      api.loadSubmission.mockReturnValue(new Promise((r) => { arrive = r; }));
      return (v: unknown) => act(async () => arrive(v));
    };

    // Catches: the back link and the panels' headings waiting behind a spinner, or grey lines read out one by one, or no single status.
    it("shows the back link and each panel's heading at once, grey lines in the data areas, and one status", () => {
      pending();
      const { container } = renderPage();
      expect(screen.getByRole("link", { name: /All submissions/ })).toHaveAttribute("href", "/advisor");
      expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(PANELS);
      expect(spoken()).toHaveLength(1);
      expect(spoken()[0]).toHaveTextContent("Loading submission");
      // Both statuses are on the page already (the slow line's still empty) and neither sits inside an element marked busy.
      expect(allStatuses()).toHaveLength(2);
      expectStatusesOutsideBusy();
      expect(container.querySelectorAll(".animate-pulse, [class*='animate-pulse']").length).toBeGreaterThan(10);
      // Nothing from a submission yet, and the grey lines are hidden from a screen reader.
      expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
      for (const bar of Array.from(container.querySelectorAll("[class*='animate-pulse']"))) expect(bar.closest("[aria-hidden=true]")).not.toBeNull();
    });

    // Catches: the real page keeping the placeholders' panels as well (headings twice), or the status staying after the data is there.
    it("is replaced by the same panels with their content once the submission arrives", async () => {
      const arrive = pending();
      const { container } = renderPage();
      await arrive(detail());
      expect(await screen.findByRole("heading", { name: "Signed Co" })).toBeInTheDocument();
      expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(expect.arrayContaining(PANELS));
      expect(screen.getAllByRole("heading", { name: "Status" })).toHaveLength(1);
      expect(screen.getAllByRole("heading", { name: "Internal notes" })).toHaveLength(1);
      expect(container.querySelector("[class*='animate-pulse']")).toBeNull();
      expect(screen.queryByText(/Loading submission/)).not.toBeInTheDocument();
    });

    // Catches: the slow line arriving at nine seconds or not at all, or not as a status, or without a Try again that asks again.
    it("says it is taking longer than usual at ten seconds, not nine, and Try again asks for the submission again", async () => {
      vi.useFakeTimers();
      pending();
      renderPage();
      const container = allStatuses().find((e) => !e.textContent)!;
      expect(container).toBeDefined();
      await tick(9_000);
      expect(slowLine()).not.toBeInTheDocument();
      await tick(1_000);
      // The words arrive inside the container that was already there, which is outside any busy element.
      expect(slowLine()).toBe(container);
      expect(slowLine()).toHaveAttribute("role", "status");
      expectStatusesOutsideBusy();
      expect(spoken()).toHaveLength(2);
      const asked = api.loadSubmission.mock.calls.length;
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      await tick(0);
      expect(api.loadSubmission.mock.calls.length).toBe(asked + 1);
      expect(slowLine()).not.toBeInTheDocument();
      await tick(9_000);
      expect(slowLine()).not.toBeInTheDocument();
      await tick(1_000);
      expect(slowLine()).toBeInTheDocument();
    });

    // Catches: the line staying once the submission is there; and a ten-second timer left after the page is closed.
    it("takes the line away when the submission arrives, and leaves no timer behind when closed", async () => {
      vi.useFakeTimers();
      const arrive = pending();
      const { unmount } = renderPage();
      await tick(10_000);
      expect(slowLine()).toBeInTheDocument();
      await arrive(detail());
      await tick(0);
      expect(screen.getByRole("heading", { name: "Signed Co" })).toBeInTheDocument();
      expect(slowLine()).not.toBeInTheDocument();
      await tick(30_000);
      expect(slowLine()).not.toBeInTheDocument();
      unmount();
    });

    // Catches: a ten-second timer left running after the person leaves while waiting (it would set state on a page that is gone).
    it("leaves no timer behind when the page is closed while waiting", async () => {
      vi.useFakeTimers();
      pending();
      const timers = watchSlowTimers();
      const { unmount } = renderPage();
      await tick(3_000);
      unmount();
      timers.expectAllCleared();
      timers.restore();
    });

    // Catches: "Try again" on a slow first answer sending a second opening: the database records an opening when it handles the call, and a
    // second one more than half a minute later is a second "opened a submission" entry in the firm's record.
    it("asks for the submission again without another opening when the first answer is only slow", async () => {
      vi.useFakeTimers();
      pending();
      renderPage();
      await tick(10_000);
      expect(api.loadSubmission).toHaveBeenCalledTimes(1);
      expect(api.loadSubmission).toHaveBeenLastCalledWith("s1", true);
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      await tick(0);
      expect(api.loadSubmission).toHaveBeenCalledTimes(2);
      expect(api.loadSubmission).toHaveBeenLastCalledWith("s1", false);
    });

    // Catches: a failed opening (which recorded nothing) being retried as a plain read, so the opening is never recorded at all.
    it("retries as an opening after a failed one", async () => {
      api.loadSubmission.mockRejectedValueOnce(new Error("Network request failed"));
      renderPage();
      expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load this submission.");
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(await screen.findByRole("heading", { name: "Signed Co" })).toBeInTheDocument();
      expect(api.loadSubmission).toHaveBeenNthCalledWith(1, "s1", true);
      expect(api.loadSubmission).toHaveBeenNthCalledWith(2, "s1", true);
    });

    // Catches: the line staying beside the error panel when the load fails.
    it("takes the line away when the load fails", async () => {
      vi.useFakeTimers();
      let fail!: (e: Error) => void;
      api.loadSubmission.mockReturnValue(new Promise((_, r) => { fail = r; }));
      renderPage();
      await tick(10_000);
      expect(slowLine()).toBeInTheDocument();
      await act(async () => fail(new Error("Network request failed")));
      await tick(0);
      expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load this submission.");
      expect(slowLine()).not.toBeInTheDocument();
      expect(screen.queryByText(/Loading submission/)).not.toBeInTheDocument();
    });

    // Catches (D-49): a reload after a change (a note added) putting grey lines over the submission a person is reading.
    it("shows no placeholders and no slow line while a reload after a change is on its way", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      renderPage();
      await tick(0);
      expect(screen.getByRole("heading", { name: "Signed Co" })).toBeInTheDocument();
      api.addNote.mockResolvedValue(undefined);
      api.loadSubmission.mockReturnValue(new Promise(() => {}));
      fireEvent.change(screen.getByLabelText("New note"), { target: { value: "Called the CFO" } });
      fireEvent.click(screen.getByRole("button", { name: "Add note" }));
      await tick(0);
      await tick(25_000);
      expect(api.loadSubmission).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("heading", { name: "Signed Co" })).toBeInTheDocument();
      expect(slowLine()).not.toBeInTheDocument();
      expect(screen.queryByText(/Loading submission/)).not.toBeInTheDocument();
    });
  });

  // Without a connection (CRM-S2.4a, D-182, D-143): a panel that saves from a button of its own says why the button can't be used, as a form's Save does.
  describe("without a connection", () => {
    afterEach(() => { restoreConnection(); });
    const reasonOf = (b: HTMLElement) => expect(b).toHaveAccessibleDescription("You're offline. Saving is back when you are.");

    it("makes Add note and Mark as needing advisor action aria-disabled with the reason, sends nothing, and gives them back when the connection is", async () => {
      renderPage();
      const notes = await panelOf("Internal notes");
      fireEvent.change(within(notes).getByLabelText("New note"), { target: { value: "Called the CFO" } });
      const needs = await panelOf("Needs advisor action");
      goOffline();
      const add = within(notes).getByRole("button", { name: "Add note" });
      expect(add).toHaveAttribute("aria-disabled", "true");
      reasonOf(add);
      fireEvent.click(add);
      const mark = within(needs).getByRole("button", { name: "Mark as needing advisor action" });
      expect(mark).toHaveAttribute("aria-disabled", "true");
      reasonOf(mark);
      fireEvent.click(mark);
      expect(api.addNote).not.toHaveBeenCalled();
      expect(api.setNeedsAction).not.toHaveBeenCalled();
      expect(within(notes).getByLabelText("New note")).toHaveValue("Called the CFO");
      goOnline();
      expect(within(notes).getByRole("button", { name: "Add note" })).not.toHaveAttribute("aria-disabled");
      expect(within(needs).getByRole("button", { name: "Mark as needing advisor action" })).not.toHaveAttribute("aria-disabled");
    });

    it("does the same for Send request to the prospect and for the packet's Generate", async () => {
      renderPage();
      const panel = await panelOf("Ask the prospect");
      fireEvent.change(within(panel).getByLabelText("What do you need from them?"), { target: { value: "Which payroll vendor?" } });
      goOffline();
      const send = within(panel).getByRole("button", { name: "Send request" });
      expect(send).toHaveAttribute("aria-disabled", "true");
      reasonOf(send);
      fireEvent.click(send);
      expect(api.requestInformation).not.toHaveBeenCalled();
    });

    it("does the same for the packet's Regenerate and a field's review buttons, and generates nothing", async () => {
      api.loadSubmission.mockResolvedValue(detail({
        versions: [{
          id: "v1", session_id: "s1", version: 1, file_id: "EAA-2026-S1", storage_path: "s1/v1-a.pdf", pdf_sha256: "a".repeat(64),
          certified_data_hash: "c".repeat(64), certified_signed_at: "2026-10-01T12:00:00Z", certified_at: "2026-10-01T12:00:05Z", review_event_id: 0, corrections_applied: 0,
          sensitive_revealed: false, generated_by: "a1", generated_by_email: "adv@example.com", generated_at: "2026-10-01T13:00:00Z",
        }],
      }));
      renderPage();
      const generate = await screen.findByRole("button", { name: /Regenerate as new version|Generate packet/ });
      goOffline();
      expect(generate).toHaveAttribute("aria-disabled", "true");
      reasonOf(generate);
      fireEvent.click(generate);
      expect(api.saveManuscriptVersion).not.toHaveBeenCalled();
      const review = screen.getAllByRole("group", { name: /^Review / })[0];
      const verify = within(review).getAllByRole("button")[0];
      expect(verify).toHaveAttribute("aria-disabled", "true");
      reasonOf(verify);
      fireEvent.click(verify);
      expect(api.reviewField).not.toHaveBeenCalled();
    });
  });

  // Catches: "Submission not found" and an error page for what is one case to a person (gone, or not theirs), no way back to the list, and focus left on the
  // page behind a heading nobody is told about.
  it("says 'This submission isn't available.' for a submission it can't find, with a way back to the list, focus on it, and asks for it once as an opening", async () => {
    api.loadSubmission.mockResolvedValue(null);
    renderPage();
    const heading = await screen.findByRole("heading", { name: "This submission isn't available." });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole("link", { name: "Back to all submissions" })).toHaveAttribute("href", "/advisor");
    // The same words for a submission that was removed and one the person may not see: the page cannot tell them apart, and says nothing that would.
    expect(heading.closest("section")).toHaveTextContent(/removed, or you may not be able to open it/);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(api.loadSubmission).toHaveBeenCalledTimes(1);
    expect(api.loadSubmission).toHaveBeenCalledWith("s1", true);
  });

  // Catches: a link with an id that is no id at all (the database refuses it, 22P02) reading as a failed load that "Try again" can never fix.
  it("says the same for an address whose id is not a submission's, and offers no Try again", async () => {
    api.loadSubmission.mockRejectedValue(Object.assign(new Error('invalid input syntax for type uuid: "nonsense"'), { code: "22P02" }));
    renderPage();
    expect(await screen.findByRole("heading", { name: "This submission isn't available." })).toBeInTheDocument();
    expect(screen.queryByText(/invalid input syntax/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("records a document opened", async () => {
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign }, writable: true });
    api.documentUrl.mockResolvedValue("https://storage.example/doc");
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Open census.xlsx" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://storage.example/doc"));
    expect(api.recordActivity).toHaveBeenCalledWith("document_downloaded", "document", "d1");
  });

  it("records no document opened when its link can't be signed", async () => {
    api.documentUrl.mockRejectedValue(new Error("Couldn't open that file."));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Open census.xlsx" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't open that file."));
    expect(api.recordActivity).not.toHaveBeenCalledWith("document_downloaded", "document", "d1");
  });

  it("shows every captured field with its source, the transcript and the documents", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Signed Co" })).toBeInTheDocument();
    expect(api.loadSubmission).toHaveBeenCalledWith("s1", true);
    expect(screen.getByText(/Certified by Jo Doe, CEO/)).toBeInTheDocument();
    const count = screen.getByTestId("field-employee_count");
    expect(within(count).getByText("12")).toBeInTheDocument();
    expect(within(count).getByText(/about a dozen people/)).toBeInTheDocument();
    expect(screen.getByTestId("field-hris_system")).toHaveTextContent("No source recorded");
    expect(screen.getByText("census.xlsx")).toBeInTheDocument();
    expect(screen.getByText(/Employee census · 12 KB/)).toBeInTheDocument();

    fireEvent.click(within(count).getByRole("button", { name: "View in transcript" }));
    expect(screen.getByText("We're about a dozen people.").closest("li")).toHaveAttribute("aria-current", "true");
  });

  it("says where the intake came from: the partner who referred it and the campaign tags, or that it had no tagged link", async () => {
    api.loadSubmission.mockResolvedValue(
      detail({
        source: { referral_code: "acme-cfo", utm_source: "partner", utm_medium: null, utm_campaign: null },
        sourcePartnerName: "Acme CFO Partners",
      }),
    );
    const { unmount } = renderPage();
    expect(await screen.findByText("Source: Referred by Acme CFO Partners · Campaign: partner")).toBeInTheDocument();
    unmount();

    api.loadSubmission.mockResolvedValue(detail());
    renderPage();
    expect(await screen.findByText("Source: No tagged link")).toBeInTheDocument();
  });

  it("groups the fields into The Manuscript's seven sections, the census table in Workforce", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "Signed Co" });
    const fields = screen.getByRole("region", { name: "Captured fields" });
    const sections = within(fields).getAllByRole("region").filter((r) => r.dataset.testid?.startsWith("section-"));
    expect(sections.map((r) => within(r).getAllByRole("heading")[0].textContent)).toEqual([
      "Company", "Workforce", "Locations", "Payroll", "Benefits", "Workers' comp", "Operations & HR",
    ]);
    expect(within(screen.getByTestId("section-company")).getByTestId("field-company_name")).toBeInTheDocument();
    expect(within(screen.getByTestId("section-payroll")).getByTestId("field-pay_frequency")).toBeInTheDocument();
    const workforce = screen.getByTestId("section-workforce");
    expect(within(workforce).getByTestId("field-employee_count")).toBeInTheDocument();
    expect(within(workforce).getByTestId("field-census")).toBeInTheDocument();
    expect(within(workforce).getByRole("heading", { name: "Employee census" })).toBeInTheDocument();
    // Every field is in exactly one section.
    const rows = within(fields).getAllByTestId(/^field-/);
    expect(new Set(rows.map((r) => r.dataset.testid)).size).toBe(rows.length);
    expect(within(fields).getByRole("navigation", { name: "Field sections" })).toHaveTextContent("CompanyWorkforceLocations");
  });

  it("badges the prospect's confirmed answers and the advisor's overrides, with totals at the top", async () => {
    api.loadSubmission.mockResolvedValue(
      detail({
        provenance: {
          company_name: { status: "confirmed", source: { kind: "prospect_edit" }, updated_at: "2026-10-01T00:00:00Z" },
          pay_frequency: { status: "confirmed", source: { kind: "prospect_edit" }, updated_at: "2026-10-01T00:00:00Z" },
          employee_count: { status: "inferred", source: { kind: "transcript", message_id: "m2" }, updated_at: "2026-10-01T00:00:00Z" },
        },
        reviews: {
          pay_frequency: {
            field: "pay_frequency", review_state: "verified", has_correction: true, corrected_value: "Weekly",
            reason: "Payroll register", updated_by_email: "adv@example.com", updated_at: "2026-10-02T00:00:00Z",
          },
          employee_count: {
            field: "employee_count", review_state: "follow_up", has_correction: true, corrected_value: 14,
            reason: "Payroll", updated_by_email: "adv@example.com", updated_at: "2026-10-02T00:00:00Z",
          },
        },
      }),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Signed Co" });
    expect(screen.getByTestId("audit-summary-prospect_confirmed")).toHaveTextContent("Prospect confirmed· 1");
    expect(screen.getByTestId("audit-summary-advisor_overridden")).toHaveTextContent("Advisor overridden· 1");
    expect(within(screen.getByTestId("field-company_name")).getByTestId("audit-prospect_confirmed")).toBeInTheDocument();
    // The override replaces the prospect's confirmed answer, so it shows as overridden, not confirmed.
    const pay = screen.getByTestId("field-pay_frequency");
    expect(within(pay).getByTestId("audit-advisor_overridden")).toHaveTextContent("Advisor overridden");
    expect(within(pay).queryByTestId("audit-prospect_confirmed")).not.toBeInTheDocument();
    // A correction not yet verified overrides nothing, and an inferred answer isn't the prospect's confirmation.
    expect(within(screen.getByTestId("field-employee_count")).queryByTestId(/^audit-/)).not.toBeInTheDocument();
    expect(screen.getByTestId("section-summary-payroll")).toHaveTextContent("1 of 6 verified · 1 advisor overridden");
    expect(screen.getByTestId("section-summary-company")).toHaveTextContent("0 of 16 verified · 1 prospect confirmed");
  });

  it("changes the status with a note and shows who changed it before", async () => {
    renderPage();
    const panel = await panelOf("Status");
    expect(within(panel).getAllByText(/^Prospect ·/).length).toBe(2);
    fireEvent.change(within(panel).getByLabelText("Change status to"), { target: { value: "information_requested" } });
    expect(within(panel).getByText(/The prospect will see/)).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText("Change status to"), { target: { value: "archived" } });
    // An internal status leaves the prospect with their last shared one.
    expect(within(panel).getByText(/The prospect will see: “Received\. .*” \(the status itself stays internal\)/)).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText("Internal note (optional)"), { target: { value: "Closed it out" } });
    api.setStatus.mockResolvedValue(undefined);
    fireEvent.click(within(panel).getByRole("button", { name: "Update status" }));
    await waitFor(() => expect(api.setStatus).toHaveBeenCalledWith("s1", "archived", "Closed it out"));
    await waitFor(() => expect(api.loadSubmission).toHaveBeenCalledTimes(2));
    expect(within(panel).queryByRole("option", { name: "Draft" })).not.toBeInTheDocument();
    // Refreshing after a change is not another opening of the submission.
    expect(api.loadSubmission.mock.calls.filter((c) => c[1] === true)).toHaveLength(1);
  });

  it("asks the prospect for information about the answers marked Needs follow-up, and lists what was asked", async () => {
    const review = (field: string, state: string) => ({
      field, review_state: state, has_correction: false, corrected_value: null, reason: null, updated_by_email: "adv@example.com", updated_at: "2026-10-02T00:00:00Z",
    });
    api.loadSubmission.mockResolvedValue(detail({
      reviews: { pay_frequency: review("pay_frequency", "follow_up"), census: review("census", "follow_up"), company_name: review("company_name", "verified") } as SubmissionDetail["reviews"],
      informationRequests: [
        { id: 1, session_id: "s1", message: "Is the HQ still in New York?", fields: ["hq_state"], extra_questions: [], requested_by: "adv-1", requested_by_email: "adv@example.com", requested_at: "2026-10-03T09:00:00Z" },
      ],
    }));
    renderPage();
    const panel = await panelOf("Ask the prospect");
    // The follow-ups start selected, in Review's order (the census with Workforce, before Payroll).
    expect(within(within(panel).getByRole("list", { name: "Answers the request is about" })).getAllByRole("listitem").map((li) => li.textContent))
      .toEqual(["Employee census", "Pay frequency"]);
    expect(within(panel).getByText("Is the HQ still in New York?")).toBeInTheDocument();
    expect(within(panel).getByText("About: HQ state")).toBeInTheDocument();

    const send = within(panel).getByRole("button", { name: "Send request" });
    expect(send).toBeDisabled();
    fireEvent.click(within(panel).getByRole("button", { name: "Remove Employee census" }));
    fireEvent.change(within(panel).getByLabelText("Add an answer"), { target: { value: "payroll_vendor" } });
    fireEvent.change(within(panel).getByLabelText("What do you need from them?"), { target: { value: "Which payroll vendor, and how often do you pay?" } });
    api.requestInformation.mockResolvedValue(undefined);
    fireEvent.click(send);
    await waitFor(() => expect(api.requestInformation).toHaveBeenCalledWith("s1", "Which payroll vendor, and how often do you pay?", ["pay_frequency", "payroll_vendor"], []));
    await waitFor(() => expect(api.loadSubmission).toHaveBeenCalledTimes(2));
  });

  it("adds an answer marked Needs follow-up after the page loaded, keeping the advisor's own choices and message", async () => {
    const review = (field: string, state: string) => ({
      field, review_state: state, has_correction: false, corrected_value: null, reason: null, updated_by_email: "adv@example.com", updated_at: "2026-10-02T00:00:00Z",
    });
    api.loadSubmission.mockResolvedValue(detail({ reviews: { pay_frequency: review("pay_frequency", "follow_up") } as SubmissionDetail["reviews"] }));
    api.reviewField.mockResolvedValue(undefined);
    renderPage();
    const panel = await panelOf("Ask the prospect");
    const chosen = () => within(within(panel).getByRole("list", { name: "Answers the request is about" })).getAllByRole("listitem").map((li) => li.textContent);
    fireEvent.change(within(panel).getByLabelText("What do you need from them?"), { target: { value: "Two things, please." } });
    fireEvent.change(within(panel).getByLabelText("Add an answer"), { target: { value: "payroll_vendor" } });
    expect(chosen()).toEqual(["Pay frequency", "Payroll vendor"]);

    // The advisor marks HQ state for follow-up in the field review; the page reloads the submission.
    api.loadSubmission.mockResolvedValue(detail({
      reviews: { pay_frequency: review("pay_frequency", "follow_up"), hq_state: review("hq_state", "follow_up") } as SubmissionDetail["reviews"],
    }));
    fireEvent.click(within(panel).getByRole("button", { name: "Remove Pay frequency" }));
    await act(async () => {
      // Any change that reloads the page: the Status panel's update does.
      const status = (screen.getByRole("heading", { name: "Status" })).closest("section")!;
      api.setStatus.mockResolvedValue(undefined);
      fireEvent.change(within(status).getByLabelText("Change status to"), { target: { value: "under_review" } });
      fireEvent.click(within(status).getByRole("button", { name: "Update status" }));
    });
    await waitFor(() => expect(chosen()).toEqual(["HQ state", "Payroll vendor"]));
    expect(within(panel).getByLabelText("What do you need from them?")).toHaveValue("Two things, please.");
  });

  it("says why a request can't be sent, and offers no form", async () => {
    api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "won" }));
    renderPage();
    const panel = await panelOf("Ask the prospect");
    expect(within(panel).getByText("A submission at Won can't move to Information requested.")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Send request" })).not.toBeInTheDocument();
  });

  it("shows the database's refusal and keeps the message", async () => {
    api.loadSubmission.mockResolvedValue(detail());
    api.requestInformation.mockRejectedValue(new Error("The prospect's account has no email address to send this to"));
    renderPage();
    const panel = await panelOf("Ask the prospect");
    fireEvent.change(within(panel).getByLabelText("What do you need from them?"), { target: { value: "Send the register" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Send request" }));
    // Beside the button, not in a toast that is gone in seconds (CRM-S2.3, D-178).
    expect(await within(panel).findByRole("alert")).toHaveTextContent("The prospect's account has no email address to send this to");
    expect(toast.error).not.toHaveBeenCalled();
    expect(within(panel).getByLabelText("What do you need from them?")).toHaveValue("Send the register");
  });

  it("offers only Archived for an intake the prospect has never certified", async () => {
    api.loadSubmission.mockResolvedValue(detail({ certified: false, intakeStatus: "in_progress", submission: null, pipelineStatus: "draft" }));
    renderPage();
    const panel = await panelOf("Status");
    const select = within(panel).getByLabelText("Change status to");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Draft (current)", "Archived"]);
    expect(within(panel).getByText(/can only be archived\. They see no status until they certify/)).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Update status" })).toBeDisabled();
    fireEvent.change(select, { target: { value: "archived" } });
    api.setStatus.mockResolvedValue(undefined);
    fireEvent.click(within(panel).getByRole("button", { name: "Update status" }));
    await waitFor(() => expect(api.setStatus).toHaveBeenCalledWith("s1", "archived", ""));
  });

  it("offers nothing for an archived intake the prospect never certified", async () => {
    api.loadSubmission.mockResolvedValue(detail({ certified: false, intakeStatus: "in_progress", submission: null, pipelineStatus: "archived" }));
    renderPage();
    const panel = await panelOf("Status");
    expect(within(panel).getByLabelText("Change status to")).toBeDisabled();
    expect(within(panel).getByText("No status change is available.")).toBeInTheDocument();
    expect(within(panel).getByText(/returns as Submitted if they certify/)).toBeInTheDocument();
  });

  it("says the prospect sees nothing while their certification is withdrawn", async () => {
    api.loadSubmission.mockResolvedValue(detail({ certified: false, intakeStatus: "in_progress", pipelineStatus: "under_review" }));
    renderPage();
    const panel = await panelOf("Status");
    expect(within(panel).getAllByRole("option").length).toBe(5);
    expect(within(panel).getByText(/sees no status while their certification is withdrawn; once they certify again/)).toBeInTheDocument();
  });

  it("offers only the next steps from the current status, one at a time (F-4.1)", async () => {
    const reviewing = { id: 3, session_id: "s1", from_status: "submitted", to_status: "under_review", note: null, changed_by: "a1", changed_by_email: "adv@example.com", changed_at: "2026-10-02T12:00:00Z" };
    api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "under_review", history: [reviewing, ...detail().history] }));
    renderPage();
    const panel = await panelOf("Status");
    const select = within(panel).getByLabelText("Change status to");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Under review (current)", "Information requested", "Ready for market", "Lost", "Archived",
    ]);
    expect(within(panel).getByText("From Under review it can move to Information requested, Ready for market, Lost, Archived.")).toBeInTheDocument();
    // Ready for market is internal: the prospect keeps their last shared status.
    fireEvent.change(select, { target: { value: "ready_for_market" } });
    expect(within(panel).getByText(/The prospect will see: “An advisor is reviewing your submission\.” \(the status itself stays internal\)/)).toBeInTheDocument();
    api.setStatus.mockResolvedValue(undefined);
    fireEvent.click(within(panel).getByRole("button", { name: "Update status" }));
    await waitFor(() => expect(api.setStatus).toHaveBeenCalledWith("s1", "ready_for_market", ""));
  });

  it("reopens an archived file as submitted, never straight to under review", async () => {
    api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "archived" }));
    renderPage();
    const panel = await panelOf("Status");
    const select = within(panel).getByLabelText("Change status to");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Archived (current)", "Submitted (reopen)"]);
    expect(within(select).queryByRole("option", { name: "Under review" })).not.toBeInTheDocument();
  });

  it("only archives a certification the prospect withdrew at Submitted, until they certify again", async () => {
    api.loadSubmission.mockResolvedValue(detail({ certified: false, intakeStatus: "in_progress", pipelineStatus: "draft" }));
    renderPage();
    const panel = await panelOf("Status");
    expect(within(within(panel).getByLabelText("Change status to")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Draft (current)", "Archived"]);
    expect(within(panel).getByText(/withdrew their certification by changing an answer, so it can only be archived/)).toBeInTheDocument();
  });

  it("says certifying again answers an open request for information", async () => {
    api.loadSubmission.mockResolvedValue(detail({ certified: false, intakeStatus: "in_progress", pipelineStatus: "information_requested" }));
    renderPage();
    const panel = await panelOf("Status");
    expect(within(panel).getByLabelText("Change status to")).toHaveValue("information_requested");
    expect(within(panel).getByText(/once they certify again: “Received\. An advisor will review your submission\.”/)).toBeInTheDocument();
  });

  it("marks the submission as needing advisor action, with a note", async () => {
    renderPage();
    const panel = await panelOf("Needs advisor action");
    expect(within(panel).getByText(/the prospect never sees it/)).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText("What needs doing (optional)"), { target: { value: "Call the CFO" } });
    api.setNeedsAction.mockResolvedValue(undefined);
    fireEvent.click(within(panel).getByRole("button", { name: "Mark as needing advisor action" }));
    await waitFor(() => expect(api.setNeedsAction).toHaveBeenCalledWith("s1", true, "Call the CFO"));
    await waitFor(() => expect(api.loadSubmission).toHaveBeenCalledTimes(2));
  });

  it("shows who marked it and why, at the top and in its panel, and clears it", async () => {
    api.loadSubmission.mockResolvedValue(
      detail({ needsAction: { on: true, note: "Call the CFO", at: "2026-10-02T12:00:00Z", by: "a1", byEmail: "adv@example.com" } }),
    );
    renderPage();
    const heading = await screen.findByRole("heading", { level: 1, name: "Signed Co" });
    expect(heading.parentElement).toHaveTextContent("Needs advisor action");
    const panel = screen.getByRole("heading", { name: "Needs advisor action" }).closest("section")!;
    expect(within(panel).getByText("Call the CFO")).toBeInTheDocument();
    expect(within(panel).getByText(/Marked by adv@example\.com/)).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText("What was done (optional)"), { target: { value: "Spoke to the CFO" } });
    api.setNeedsAction.mockResolvedValue(undefined);
    fireEvent.click(within(panel).getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(api.setNeedsAction).toHaveBeenCalledWith("s1", false, "Spoke to the CFO"));
  });

  it("doesn't show the needs-action badge on a submission nobody marked", async () => {
    renderPage();
    const heading = await screen.findByRole("heading", { level: 1, name: "Signed Co" });
    expect(heading.parentElement).not.toHaveTextContent("Needs advisor action");
  });

  it("shows a history row that kept the status as the status and its note, not a change", async () => {
    api.loadSubmission.mockResolvedValue(
      detail({
        pipelineStatus: "quoted",
        history: [
          { id: 3, session_id: "s1", from_status: "quoted", to_status: "quoted", note: "Prospect certified the intake again", changed_by: "prospect-1", changed_by_email: null, changed_at: "2026-10-03T12:00:00Z" },
          { id: 2, session_id: "s1", from_status: "submitted", to_status: "quoted", note: null, changed_by: "a1", changed_by_email: "adv@example.com", changed_at: "2026-10-02T12:00:00Z" },
        ],
      }),
    );
    renderPage();
    const history = await screen.findByRole("list", { name: "Status history" });
    const [kept, changed] = within(history).getAllByRole("listitem");
    expect(kept).toHaveTextContent(/^Quoted/);
    expect(kept).not.toHaveTextContent("Quoted → Quoted");
    expect(kept).toHaveTextContent("Prospect certified the intake again");
    expect(changed).toHaveTextContent("Submitted → Quoted");
  });

  it("marks documents removed, added or re-categorised after certification, with who and when", async () => {
    api.loadSubmission.mockResolvedValue(
      detail({
        documents: [
          { id: "d3", file_name: "late.pdf", file_size: "1 KB", category: "other", status: "uploaded", storage_path: "p/s/late.pdf", created_at: "2026-10-04T00:00:00Z", certification: "added" },
          { id: "d2", file_name: "losses.pdf", file_size: "40 KB", category: "workers_comp_loss_runs", status: "uploaded", storage_path: "p/s/losses.pdf", created_at: "2026-10-01T00:00:00Z", certification: "removed" },
          { id: "d1", file_name: "census.xlsx", file_size: "12 KB", category: "other", status: "uploaded", storage_path: "p/s/census.xlsx", created_at: "2026-10-01T00:00:00Z", certification: "certified", certifiedCategory: "employee_census" },
        ],
        documentEvents: [
          { id: 3, session_id: "s1", document_id: "d2", kind: "removed", file_name: "losses.pdf", from_value: "workers_comp_loss_runs", to_value: null, actor_id: "prospect-1", actor_email: "p@example.com", created_at: "2026-10-03T00:00:00Z", storage_path: "p/s/losses.pdf" },
          { id: 2, session_id: "s1", document_id: "d1", kind: "recategorised", file_name: "census.xlsx", from_value: "employee_census", to_value: "other", actor_id: "prospect-1", actor_email: "p@example.com", created_at: "2026-10-02T00:00:00Z", storage_path: "p/s/census.xlsx" },
        ],
      }),
    );
    renderPage();
    const removed = await screen.findByTestId("document-d2");
    expect(removed).toHaveTextContent(/Removed after certification by Prospect · .*The certified file is kept for review/);
    expect(within(removed).getByRole("button", { name: "Open losses.pdf" })).toBeEnabled();
    expect(screen.getByTestId("document-d3")).toHaveTextContent("Added after certification. Not part of what was certified.");
    expect(screen.getByTestId("document-d1")).toHaveTextContent(/Certified as Employee census; re-categorised by Prospect · /);
  });

  it("shows each employee's dependents, the tier the Manuscript prints, and the PEO the packet is prepared for", async () => {
    const census = [
      { id: "e1", first_name: "Ann", last_name: "Lee", dob: "1980-02-03", work_state: "CA", classification: "w2" as const, compensation_type: "salary" as const, employment_type: "full_time" as const,
        dependents: [
          { first_name: "Bo", last_name: "Lee", dob: "1981-04-05", relationship: "spouse" as const },
          { first_name: "Cy", last_name: "Lee", dob: "2015-06-07", relationship: "child" as const },
        ] },
      { id: "e2", first_name: "Dee", last_name: "Ray", dob: "1990-01-01", work_state: "CA", classification: "w2" as const, compensation_type: "salary" as const, employment_type: "full_time" as const, coverage_tier: "WAIVE" as const },
      { id: "e3", first_name: "Flo", last_name: "Kay", dob: "1985-01-01", work_state: "CA", classification: "1099" as const, compensation_type: "hourly" as const, employment_type: "part_time" as const,
        dependents: [{ first_name: "Gil", last_name: "Kay", dob: "1986-01-01", relationship: "spouse" as const }] },
    ];
    const data = { ...signedData, census };
    api.loadSubmission.mockResolvedValue(detail({ data, submission: { ...detail().submission!, peo: "Acme PEO" } }));
    renderPage();
    expect(await screen.findByText(/Certified by Jo Doe, CEO · .* · Prepared for Acme PEO/)).toBeInTheDocument();
    const ann = screen.getByRole("list", { name: "Dependents of Ann Lee" });
    expect(within(ann).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Bo Lee · Spouse · 1981-04-05", "Cy Lee · Child · 2015-06-07"]);
    const rows = screen.getByRole("heading", { name: "Employee census" }).closest("section")!.querySelectorAll("tbody tr");
    expect(rows[0]).toHaveTextContent("Employee + Family");
    expect(rows[0]).toHaveTextContent("from dependents");
    expect(rows[1]).toHaveTextContent("Waived");
    expect(rows[1]).toHaveTextContent("None");
    // A contractor has no benefits tier, as the Manuscript prints it.
    expect(rows[2]).toHaveTextContent("Not applicable");
    expect(rows[2]).not.toHaveTextContent("Employee + Spouse");
  });

  it("says when the transcript shown is the certified copy of one that has changed since", async () => {
    api.loadSubmission.mockResolvedValue(detail({ transcriptChangedSinceCertified: true }));
    renderPage();
    expect(await screen.findByText(/Showing the conversation as the prospect certified it\. It has changed since\./)).toBeInTheDocument();
  });

  it("adds an internal note", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "Signed Co" });
    api.addNote.mockResolvedValue(undefined);
    fireEvent.change(screen.getByLabelText("New note"), { target: { value: "Called the CFO" } });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(() => expect(api.addNote).toHaveBeenCalledWith("s1", "Called the CFO"));
  });

  // Each renders the whole page and scans it by role: about 2 s alone, past the 5 s default under the full parallel run once each PEO card has its
  // Send button (6.6), so these have more time.
  describe("a save that fails (CRM-S2.3)", { timeout: 20_000 }, () => {
    // Catches: a failed save that says nothing beside the button (a toast that is gone in seconds), says the network's own words, clears what the person typed, or
    // leaves focus on the page where the button was.
    it("keeps a note's text, says in plain words beside its button that it was not saved, and puts focus back on the button", async () => {
      renderPage();
      await screen.findByRole("heading", { name: "Signed Co" });
      api.addNote.mockRejectedValueOnce(new Error("Network request failed"));
      fireEvent.change(screen.getByLabelText("New note"), { target: { value: "Called the CFO" } });
      const add = screen.getByRole("button", { name: "Add note" });
      fireEvent.click(add);
      const panel = screen.getByRole("heading", { name: "Internal notes" }).closest("section")!;
      const alert = await within(panel).findByRole("alert");
      expect(alert).toHaveTextContent("The note wasn't saved. Check your connection and try again. What you typed is still here.");
      expect(alert).not.toHaveTextContent("Network request failed");
      expect(toast.error).not.toHaveBeenCalled();
      expect(screen.getByLabelText("New note")).toHaveValue("Called the CFO");
      await waitFor(() => expect(add).toHaveFocus());
      // The next try starts clean, and the words go when it works.
      api.addNote.mockResolvedValue(undefined);
      fireEvent.click(add);
      await waitFor(() => expect(within(panel).queryByRole("alert")).not.toBeInTheDocument());
      expect(screen.getByLabelText("New note")).toHaveValue("");
    });

    // Catches (D-178): the rule for "is this text meant for a person" hiding a refusal the product raised on purpose (55000, P0002, P0001 and the 23xxx and 40001 it raises with
    // its own sentence) behind "check your connection", or showing the database's own text (constraint names, "invalid input syntax", the edge function's status line).
    const FALLBACK = "The note wasn't saved. Check your connection and try again. What you typed is still here.";
    it.each([
      ["55000", "This PEO has a draft. Publish or discard it before recording a re-check", "shown"],
      ["P0002", "Submission not found", "shown"],
      ["P0001", "That submission can't be changed now", "shown"],
      ["23514", "A note can't be empty.", "shown"],
      ["23505", "That code is already taken.", "shown"],
      ["40001", "Another version was generated meanwhile; generate it again", "shown"],
      ["PT409", "Someone changed this first.", "shown"],
      ["23505", 'duplicate key value violates unique constraint "advisor_notes_pkey"', "hidden"],
      ["23503", 'insert or update on table "advisor_notes" violates foreign key constraint "x"', "hidden"],
      ["23514", 'new row for relation "advisor_notes" violates check constraint "body_len"', "hidden"],
      ["23502", 'null value in column "body" of relation "advisor_notes" violates not-null constraint', "hidden"],
      ["22P02", 'invalid input syntax for type uuid: "nonsense"', "hidden"],
      ["22001", "value too long for type character varying(5)", "hidden"],
      ["40001", "could not serialize access due to concurrent update", "hidden"],
      ["40P01", "deadlock detected", "hidden"],
      ["42883", "function public.nope(uuid) does not exist", "hidden"],
      ["42P01", 'relation "advisor_notes2" does not exist', "hidden"],
      ["57014", "canceling statement due to statement timeout", "hidden"],
      ["PGRST301", "JWT expired", "hidden"],
      [undefined, "Edge Function returned a non-2xx status code", "hidden"],
      [undefined, "Failed to send a request to the Edge Function", "hidden"],
      [undefined, "TypeError: Failed to fetch", "hidden"],
    ])("a failed save with code %s says %j: %s", async (code, text, outcome) => {
      renderPage();
      await screen.findByRole("heading", { name: "Signed Co" });
      api.addNote.mockRejectedValueOnce(Object.assign(new Error(text), code ? { code } : {}));
      fireEvent.change(screen.getByLabelText("New note"), { target: { value: "x" } });
      fireEvent.click(screen.getByRole("button", { name: "Add note" }));
      const alert = await within(screen.getByRole("heading", { name: "Internal notes" }).closest("section")!).findByRole("alert");
      expect(alert).toHaveTextContent(outcome === "shown" ? text : FALLBACK);
      if (outcome === "hidden") expect(alert).not.toHaveTextContent(text);
    });

    // Catches: the database's own sentence (a rule the product raises, with its own words) being lost: it is for a person and is shown, as the form already does.
    it("shows a refusal's own words when they are meant for a person", async () => {
      renderPage();
      const panel = await panelOf("Needs advisor action");
      api.setNeedsAction.mockRejectedValueOnce(Object.assign(new Error("A firm that is closing can't be changed."), { code: "PT423" }));
      fireEvent.change(within(panel).getByLabelText("What needs doing (optional)"), { target: { value: "Call the CFO" } });
      fireEvent.click(within(panel).getByRole("button", { name: "Mark as needing advisor action" }));
      expect(await within(panel).findByRole("alert")).toHaveTextContent("A firm that is closing can't be changed.");
      expect(within(panel).getByLabelText("What needs doing (optional)")).toHaveValue("Call the CFO");
    });
  });

  it("marks a field verified, and records a correction with its reason beside the prospect's value", async () => {
    renderPage();
    const row = await screen.findByTestId("field-employee_count");
    api.reviewField.mockResolvedValue(undefined);
    fireEvent.click(within(row).getByRole("button", { name: "Verified" }));
    // The review names the stored answer the advisor was looking at.
    await waitFor(() => expect(api.reviewField).toHaveBeenCalledWith("s1", "employee_count", "verified", { kind: "keep" }, "", 12));

    fireEvent.click(within(row).getByRole("button", { name: "Correct" }));
    fireEvent.change(within(row).getByLabelText("Corrected value"), { target: { value: "lots" } });
    fireEvent.change(within(row).getByLabelText(/^Reason/), { target: { value: "Payroll register" } });
    fireEvent.click(within(row).getByRole("button", { name: "Save correction" }));
    expect(api.reviewField).toHaveBeenCalledTimes(1); // "lots" isn't a number
    expect(within(row).getByRole("alert")).toHaveTextContent("isn't a valid value");

    fireEvent.change(within(row).getByLabelText("Corrected value"), { target: { value: "14" } });
    fireEvent.click(within(row).getByRole("button", { name: "Save correction" }));
    await waitFor(() =>
      expect(api.reviewField).toHaveBeenLastCalledWith("s1", "employee_count", "follow_up", { kind: "set", value: 14 }, "Payroll register", 12),
    );
  });

  it("names a missing answer as missing, not as the empty value the page shows", async () => {
    renderPage();
    const row = await screen.findByTestId("field-hris_system");
    api.reviewField.mockResolvedValue(undefined);
    fireEvent.click(within(row).getByRole("button", { name: "Needs follow-up" }));
    await waitFor(() => expect(api.reviewField).toHaveBeenCalledWith("s1", "hris_system", "follow_up", { kind: "keep" }, "", undefined));
  });

  it("reloads when the database refuses a review because the prospect changed the answer since the page loaded", async () => {
    renderPage();
    const row = await screen.findByTestId("field-employee_count");
    api.reviewField.mockRejectedValue(
      Object.assign(new Error("The prospect changed this answer after the page was loaded; review the current answer"), { code: "PT409" }),
    );
    fireEvent.click(within(row).getByRole("button", { name: "Verified" }));
    expect(await within(row).findByRole("alert")).toHaveTextContent(/changed this answer/);
    await waitFor(() => expect(api.loadSubmission).toHaveBeenCalledTimes(2));
  });

  it("doesn't reload for a review refused for any other reason", async () => {
    renderPage();
    const row = await screen.findByTestId("field-employee_count");
    api.reviewField.mockRejectedValue(Object.assign(new Error("Network request failed"), { code: undefined }));
    fireEvent.click(within(row).getByRole("button", { name: "Verified" }));
    const alert = await within(row).findByRole("alert");
    expect(alert).toHaveTextContent("The review wasn't saved. Check your connection and try again.");
    expect(alert).not.toHaveTextContent("Network request failed");
    // Focus is back on the button that was pressed, which was disabled while the save ran.
    await waitFor(() => expect(within(row).getByRole("button", { name: "Verified" })).toHaveFocus());
    expect(api.loadSubmission).toHaveBeenCalledTimes(1);
  });

  it("shows that the prospect changed a reviewed answer: on the field, in the audit trail and beside the Manuscript", async () => {
    api.loadSubmission.mockResolvedValue(
      detail({
        reviews: {
          company_name: {
            field: "company_name", review_state: null, has_correction: true, corrected_value: "Old Co LLC",
            reason: "Per W-9", updated_by_email: "adv@example.com", updated_at: "2026-10-02T00:00:00Z",
            answer_changed_at: "2026-10-03T00:00:00Z", answer_changed_from: "Old Co",
          },
        },
        reviewEvents: [
          {
            id: 10, session_id: "s1", field: "company_name", from_state: "verified", to_state: null, correction_changed: false,
            from_value: "Old Co LLC", to_value: "Old Co LLC", had_correction: true, has_correction: true, reason: null,
            actor_id: "prospect-1", actor_email: "p@example.com", created_at: "2026-10-03T00:00:00Z",
            cause: "answer_changed", answer_from: "Old Co", answer_to: "Signed Co",
          },
        ],
      }),
    );
    renderPage();
    const row = await screen.findByTestId("field-company_name");
    expect(within(row).getByText(/The prospect changed this answer after it was reviewed/)).toHaveTextContent("(it was Old Co)");
    // The correction made against the old answer stays, but isn't applied until someone verifies it again.
    expect(within(row).getByText("Not used until verified")).toBeInTheDocument();
    const audit = screen.getByRole("heading", { name: "Review audit trail" }).closest("section")!;
    expect(within(audit).getByText("Prospect")).toBeInTheDocument();
    expect(
      within(audit).getByText(/changed Company legal name from Old Co to Signed Co, so its review was reset \(was Verified\)/),
    ).toBeInTheDocument();
    expect(screen.getByText(/The prospect changed 1 answer after it was reviewed, so its review was reset/)).toBeInTheDocument();
  });

  it("shows a pending correction as not yet used, and the review audit trail", async () => {
    api.loadSubmission.mockResolvedValue(
      detail({
        reviews: {
          employee_count: {
            field: "employee_count", review_state: "follow_up", has_correction: true, corrected_value: 14,
            reason: "Payroll register", updated_by_email: "adv@example.com", updated_at: "2026-10-02T00:00:00Z",
          },
        },
        reviewEvents: [
          {
            id: 7, session_id: "s1", field: "employee_count", from_state: null, to_state: "follow_up", correction_changed: true,
            from_value: null, to_value: 14, had_correction: false, has_correction: true, reason: "Payroll register",
            actor_id: "a1", actor_email: "adv@example.com", created_at: "2026-10-02T00:00:00Z",
            cause: "advisor", answer_from: null, answer_to: null,
          },
        ],
      }),
    );
    renderPage();
    const row = await screen.findByTestId("field-employee_count");
    expect(within(row).getByText("12")).toBeInTheDocument();
    expect(within(row).getByText("14")).toBeInTheDocument();
    expect(within(row).getByText("Not used until verified")).toBeInTheDocument();
    const audit = screen.getByRole("heading", { name: "Review audit trail" }).closest("section")!;
    expect(within(audit).getByText(/corrected Employee count to 14; marked Employee count Needs follow-up/)).toBeInTheDocument();
    expect(screen.getByText(/1 correction isn't verified yet and won't be included/)).toBeInTheDocument();
  });

  it("generates the next Manuscript version from the certified data plus verified corrections", async () => {
    api.loadSubmission.mockResolvedValue(
      detail({
        reviews: {
          company_name: {
            field: "company_name", review_state: "verified", has_correction: true, corrected_value: "Signed Co LLC",
            reason: "Per W-9", updated_by_email: "adv@example.com", updated_at: "2026-10-02T00:00:00Z",
          },
        },
        reviewEvents: [
          {
            id: 9, session_id: "s1", field: "company_name", from_state: null, to_state: "verified", correction_changed: true,
            from_value: null, to_value: "Signed Co LLC", had_correction: false, has_correction: true, reason: "Per W-9",
            actor_id: "a1", actor_email: "adv@example.com", created_at: "2026-10-02T00:00:00Z",
            cause: "advisor", answer_from: null, answer_to: null,
          },
        ],
        versions: [
          {
            id: "v1", session_id: "s1", version: 1, file_id: "EAA-2026-S1", storage_path: "s1/v1-a.pdf", pdf_sha256: "a".repeat(64),
            certified_data_hash: "c".repeat(64), certified_signed_at: "2026-10-01T12:00:00Z", certified_at: "2026-10-01T12:00:05Z", review_event_id: 0, corrections_applied: 0,
            sensitive_revealed: false, generated_by: "a1", generated_by_email: "adv@example.com", generated_at: "2026-10-01T13:00:00Z",
          },
        ],
      }),
    );
    renderPage();
    expect(await screen.findByText(/The review has changed since v1/)).toBeInTheDocument();
    api.saveManuscriptVersion.mockResolvedValue({ id: "v2" });
    fireEvent.click(screen.getByLabelText("Include full dates of birth"));
    fireEvent.click(screen.getByRole("button", { name: /Regenerate as new version/ }));

    await waitFor(() => expect(api.saveManuscriptVersion).toHaveBeenCalled());
    expect(api.saveManuscriptVersion.mock.calls[0][0]).toMatchObject({
      sessionId: "s1",
      version: 2,
      reviewEventId: 9,
      correctionsApplied: 1,
      sensitiveRevealed: true,
      // The certification the PDF is built from, so the database can refuse it if the prospect certified again.
      certifiedDataHash: "c".repeat(64),
      certifiedAt: "2026-10-01T12:00:05Z",
    });
    const [manuscript, opts] = buildManuscriptPdf.mock.calls[0] as unknown as [Manuscript, { revealSensitive: boolean }];
    expect(opts.revealSensitive).toBe(true);
    expect(manuscript.companyRows[0]).toEqual(["Legal Name", "Signed Co LLC", "company_name"]);
    expect(manuscript.advisorReview).toEqual({
      version: 2,
      corrections: [{ field: "company_name", label: "Company legal name", prospectValue: "Signed Co", advisorValue: "Signed Co LLC", reason: "Per W-9" }],
    });
    expect(manuscript.signer?.name).toBe("Jo Doe");
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "Nevermore_Packet_EAA-2026-S1_Signed_Co_20261001_advisor-v2.pdf"));
    // The packet downloaded as it is generated is the new version, recorded against its own id.
    expect(api.recordActivity).toHaveBeenCalledWith("packet_downloaded", "manuscript", "v2");
  });

  it("generates the packet with its eligibility checks against the chosen PEO's profile in the database", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 11, 12));
    peoCatalogRows = [{ id: 3, name: "Justworks", profile: { version: 1, min_headcount: 20, states_served: null, excluded_class_codes: null,
      sources: { min_headcount: { kind: "person", name: "Dana Reyes", role: "Broker desk", checked_on: "2026-11-02" } } } }];
    api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "sent_to_carrier", submission: { ...detail().submission!, peo: "Justworks" } }));
    api.saveManuscriptVersion.mockResolvedValue({});
    renderPage();
    await screen.findByRole("heading", { name: "Signed Co" });
    // Once the PEOs have been read.
    await screen.findByRole("option", { name: "Justworks" });
    fireEvent.click(screen.getByRole("button", { name: /Generate packet/ }));
    await waitFor(() => expect(buildManuscriptPdf).toHaveBeenCalled());
    const [manuscript] = buildManuscriptPdf.mock.calls[0] as unknown as [Manuscript];
    expect(manuscript.checks[0]).toEqual({ label: "Minimum headcount: Justworks takes groups of 20 or more employees; this employer has 12.", status: "fail", ofPeoRule: true, checkedOn: "2026-11-02", stale: false });
  });

  it("notes in the packet that the chosen PEO's profile is out of date as of the day it is generated", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 11, 12));
    peoCatalogRows = [{ id: 3, name: "Justworks", profile: { version: 1, min_headcount: 20,
      sources: { min_headcount: { kind: "document", name: "Broker guide", checked_on: "2026-05-01" } } } }];
    // Fresh when it was certified (1 Oct), stale by the day the packet is generated.
    api.loadSubmission.mockResolvedValue(detail({ submission: { ...detail().submission!, peo: "Justworks" } }));
    api.saveManuscriptVersion.mockResolvedValue({});
    renderPage();
    await screen.findByRole("heading", { name: "Signed Co" });
    await waitFor(() => expect(screen.getByRole("button", { name: /Generate packet/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Generate packet/ }));
    await waitFor(() => expect(buildManuscriptPdf).toHaveBeenCalled());
    const [manuscript] = buildManuscriptPdf.mock.calls[0] as unknown as [Manuscript];
    expect(manuscript.checksNote).toBe("Justworks's profile was last checked 1 May 2026 and may be out of date.");
  });

  it("won't generate a packet while the PEOs are loading: its eligibility checks would all read can't tell", async () => {
    peoCatalogReads.push(() => new Promise(() => {}));
    renderPage();
    await screen.findByRole("heading", { name: "Signed Co" });
    const generate = screen.getByRole("button", { name: /Generate packet/ });
    expect(generate).toBeDisabled();
    // The shared loading pieces: one status for a screen reader, grey lines (hidden from it) where the checks will be, and why Generate waits.
    const packet = screen.getByRole("region", { name: "Advisor packet" });
    // Two panels wait on the one read: the page says so ONCE (D-146), from the first panel; the second shows its grey lines and its reason silently.
    await waitFor(() => expect(screen.getAllByRole("status").filter((e) => /Loading the PEOs' profiles/.test(e.textContent ?? ""))).toHaveLength(1));
    expect(within(packet).queryByRole("status")).not.toBeInTheDocument();
    expect(packet.querySelector("[aria-busy='true'][aria-hidden='true']")).not.toBeNull();
    expect(within(packet).getByText("You can generate the packet once they're in.")).toBeInTheDocument();
    fireEvent.click(generate);
    expect(api.saveManuscriptVersion).not.toHaveBeenCalled();
  });

  it("says when the PEOs couldn't be read, won't generate until they are, and reads them again on request", async () => {
    peoCatalogReads.push(() => Promise.reject(new Error("network down")));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    api.saveManuscriptVersion.mockResolvedValue({});
    renderPage();
    await screen.findByRole("heading", { name: "Signed Co" });
    const panel = screen.getByRole("region", { name: "Advisor packet" });
    // One read failed for two panels: ONE alert (the first panel's), and the packet panel says the same in words that are not a live region.
    await waitFor(() => expect(screen.getAllByRole("alert").filter((e) => /load the PEOs' profiles/.test(e.textContent ?? ""))).toHaveLength(1));
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    expect(panel).toHaveTextContent("We couldn't load the PEOs' profiles, so the packet's eligibility checks can't be run. Try again before generating.");
    expect(within(panel).getByRole("button", { name: /Generate packet/ })).toBeDisabled();
    // The rest of the page is untouched by the failure: the other panels still show their content.
    expect(screen.getByRole("heading", { name: "Internal notes" })).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Try again" }));
    // The button went with the failure: focus stays with the panel (CRM-S2.3, D-177), not the page.
    await waitFor(() => expect(panel).toHaveFocus());
    await waitFor(() => expect(within(panel).getByRole("button", { name: /Generate packet/ })).toBeEnabled());
    expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: /Generate packet/ }));
    await waitFor(() => expect(api.saveManuscriptVersion).toHaveBeenCalled());
  });

  // Catches (D-175): the retry that fails again moving focus to the OTHER panel's button (both panels wait on one read), which is off screen.
  it("puts focus on the Try again of the panel that was pressed when the profiles fail again", async () => {
    peoCatalogReads.push(() => Promise.reject(new Error("down")), () => Promise.reject(new Error("down")));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    renderPage();
    await screen.findByRole("heading", { name: "Signed Co" });
    const packet = screen.getByRole("region", { name: "Advisor packet" });
    const needs = screen.getByRole("heading", { name: "What each PEO still needs" }).closest("section")!;
    fireEvent.click(await within(packet).findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(peoCatalogReads).toHaveLength(0));
    await waitFor(() => expect(within(packet).getByRole("button", { name: "Try again" })).toHaveFocus());
    expect(within(needs).getByRole("button", { name: "Try again" })).not.toHaveFocus();
  });

  it("reloads, and keeps no file, when the prospect certified again while the packet was being generated", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "Signed Co" });
    api.saveManuscriptVersion.mockRejectedValue(
      Object.assign(new Error("The prospect certified their intake again while this packet was being generated; generate it again"), {
        code: "PT409",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Generate packet/ }));
    expect(await within(screen.getByRole("region", { name: "Advisor packet" })).findByRole("alert")).toHaveTextContent(/certified their intake again.*The page now shows the latest answers/);
    await waitFor(() => expect(api.loadSubmission).toHaveBeenCalledTimes(2));
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("marks the version shared with the prospect, and one built from an earlier certification", async () => {
    const version = (n: number, over: Record<string, unknown> = {}) => ({
      id: `v${n}`, session_id: "s1", version: n, file_id: "EAA-2026-S1", storage_path: `s1/v${n}.pdf`, pdf_sha256: "a".repeat(64),
      certified_data_hash: "c".repeat(64), certified_signed_at: "2026-10-01T12:00:00Z", certified_at: "2026-10-01T12:00:05Z",
      review_event_id: 0, corrections_applied: 0, sensitive_revealed: false, generated_by: "a1", generated_by_email: "adv@example.com",
      generated_at: "2026-10-01T13:00:00Z", ...over,
    });
    api.loadSubmission.mockResolvedValue(detail({ versions: [version(2), version(1, { certified_at: "2026-09-30T12:00:05Z", certified_data_hash: "d".repeat(64) })] }));
    renderPage();
    const list = await screen.findByRole("list", { name: "Packet versions" });
    const [v2, v1] = within(list).getAllByRole("listitem");
    expect(v2).toHaveTextContent("Shared with the prospect as their final packet");
    expect(v1).toHaveTextContent("Built from an earlier certification");
    expect(v1).not.toHaveTextContent("Shared with the prospect");
    expect(screen.queryByText(/certified again after v2/)).not.toBeInTheDocument();
  });

  it("says the latest version predates the prospect's current certification and isn't offered to them", async () => {
    api.loadSubmission.mockResolvedValue(
      detail({
        versions: [{
          id: "v1", session_id: "s1", version: 1, file_id: "EAA-2026-S1", storage_path: "s1/v1.pdf", pdf_sha256: "a".repeat(64),
          certified_data_hash: "d".repeat(64), certified_signed_at: "2026-09-30T12:00:00Z", certified_at: "2026-09-30T12:00:05Z",
          review_event_id: 0, corrections_applied: 0, sensitive_revealed: false, generated_by: "a1", generated_by_email: "adv@example.com",
          generated_at: "2026-09-30T13:00:00Z",
        }],
      }),
    );
    renderPage();
    expect(await screen.findByText(/The prospect certified again after v1 was generated/)).toBeInTheDocument();
    expect(screen.queryByText("Shared with the prospect as their final packet")).not.toBeInTheDocument();
  });

  it("downloads a stored version through a short-lived link", async () => {
    const v = {
      id: "v1", session_id: "s1", version: 1, file_id: "EAA-2026-S1", storage_path: "s1/v1-a.pdf", pdf_sha256: "a".repeat(64),
      certified_data_hash: "c".repeat(64), certified_signed_at: "2026-10-01T12:00:00Z", certified_at: "2026-10-01T12:00:05Z", review_event_id: 0, corrections_applied: 0,
      sensitive_revealed: false, generated_by: "a1", generated_by_email: "adv@example.com", generated_at: "2026-10-01T13:00:00Z",
    };
    api.loadSubmission.mockResolvedValue(detail({ versions: [v] }));
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign }, writable: true });
    api.manuscriptUrl.mockResolvedValue("https://storage.example/signed");
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Download v1" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://storage.example/signed"));
    expect(api.manuscriptUrl).toHaveBeenCalledWith(v, "Nevermore_Packet_EAA-2026-S1_Signed_Co_20261001_advisor-v1.pdf");
    expect(api.recordActivity).toHaveBeenCalledWith("packet_downloaded", "manuscript", "v1");
  });

  it("records no packet download when its link can't be signed", async () => {
    const v = {
      id: "v1", session_id: "s1", version: 1, file_id: "EAA-2026-S1", storage_path: "s1/v1-a.pdf", pdf_sha256: "a".repeat(64),
      certified_data_hash: "c".repeat(64), certified_signed_at: "2026-10-01T12:00:00Z", certified_at: "2026-10-01T12:00:05Z", review_event_id: 0, corrections_applied: 0,
      sensitive_revealed: false, generated_by: "a1", generated_by_email: "adv@example.com", generated_at: "2026-10-01T13:00:00Z",
    };
    api.loadSubmission.mockResolvedValue(detail({ versions: [v] }));
    api.manuscriptUrl.mockRejectedValue(new Error("Couldn't open that file."));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Download v1" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't open that file."));
    expect(api.recordActivity).not.toHaveBeenCalledWith("packet_downloaded", "manuscript", "v1");
  });

  it("names a stored version from its own certification, never from the one on record now", async () => {
    // The prospect certified again (version 3, 2026-10-01); v1 was built from the certification of 2026-09-30.
    const v = {
      id: "v1", session_id: "s1", version: 1, file_id: "EAA-2026-S1", storage_path: "s1/v1.pdf", pdf_sha256: "a".repeat(64),
      certified_data_hash: "d".repeat(64), certified_signed_at: "2026-09-30T12:00:00Z", certified_at: "2026-09-30T12:00:05Z", review_event_id: 0, corrections_applied: 0,
      sensitive_revealed: false, generated_by: "a1", generated_by_email: "adv@example.com", generated_at: "2026-09-30T13:00:00Z",
    };
    const base = detail();
    api.loadSubmission.mockResolvedValue(detail({ versions: [v], submission: { ...base.submission!, version: 3 } }));
    Object.defineProperty(window, "location", { value: { ...window.location, assign: vi.fn() }, writable: true });
    api.manuscriptUrl.mockResolvedValue("https://storage.example/signed");
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Download v1" }));
    await waitFor(() => expect(api.manuscriptUrl).toHaveBeenCalled());
    // Its own date, and no certification number it doesn't know: the same name however many times they certify.
    expect(api.manuscriptUrl).toHaveBeenCalledWith(v, "Nevermore_Packet_EAA-2026-S1_Signed_Co_20260930_advisor-v1.pdf");
  });

  it("shows what the prospect signed beside their current answers when they changed them afterwards", async () => {
    const current = { ...signedData, employee_count: 14, pay_frequency: "Weekly" };
    api.loadSubmission.mockResolvedValue(
      detail({ certified: false, intakeStatus: "in_progress", data: current, signed: { data: signedData, signedAt: "2026-10-01T12:00:05Z", provenance: {}, documents: [], extraAnswers: {} } }),
    );
    renderPage();
    const section = await panelOf("Changed since signing");
    const rows = within(section).getAllByRole("row").slice(1).map((r) => r.textContent);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r?.includes("Bi-weekly"))).toContain("Weekly");
    expect(rows.find((r) => r?.includes("12"))).toContain("14");
    expect(screen.getByText(/what changed is listed below/)).toBeInTheDocument();
  });

  it("says when it was an answer to a PEO's own questions that changed, without showing it there", async () => {
    const drives = (value: boolean) => ({ "5": { vehicles: { question: "Do employees drive for work?", kind: "yes_no" as const, value, status: "confirmed" as const, source: { kind: "prospect_edit" as const }, updated_at: "2026-10-02T00:00:00Z" } } });
    api.loadSubmission.mockResolvedValue(detail({ certified: false, intakeStatus: "in_progress", data: signedData, extraAnswers: drives(false),
      signed: { data: signedData, signedAt: "2026-10-01T12:00:05Z", provenance: {}, documents: [], extraAnswers: drives(true) } }));
    renderPage();
    const section = await panelOf("Changed since signing");
    expect(section).toHaveTextContent("An answer to a PEO's own questions changed since signing. Each PEO's supplement keeps the certified answers.");
    expect(section).not.toHaveTextContent("No answer differs from the signed copy.");
  });

  it("has no signed-copy section while the certification holds", async () => {
    api.loadSubmission.mockResolvedValue(detail());
    renderPage();
    await screen.findByRole("heading", { name: "Signed Co" });
    expect(screen.queryByRole("heading", { name: "Changed since signing" })).not.toBeInTheDocument();
  });

  it("won't generate a Manuscript for an intake that isn't certified", async () => {
    api.loadSubmission.mockResolvedValue(detail({ certified: false, intakeStatus: "in_progress", submission: null, pipelineStatus: "draft" }));
    renderPage();
    expect(await screen.findByText(/Not certified yet. A packet can be generated once/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Generate packet/ })).not.toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    api.loadSubmission.mockRejectedValueOnce(new Error("Network request failed"));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load this submission.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Signed Co" })).toBeInTheDocument();
  });

  it("ends the session when the server says it has expired", async () => {
    signOut.mockReset().mockResolvedValue(undefined);
    api.loadSubmission.mockRejectedValueOnce(Object.assign(new Error("Your session has expired."), { unauthenticated: true }));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Your session has expired");
    expect(signOut).toHaveBeenCalledWith("expired");
  });

  it("tells an account that has lost access to the firm, and doesn't offer a retry", async () => {
    api.loadSubmission.mockRejectedValueOnce(Object.assign(new Error("You don't have access to this firm's records."), { forbidden: true }));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("You no longer have access to this firm's records");
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
  describe("when the prospect cannot be reached by email", () => {
    it("says so at the top, with what to do and the phone number on file", async () => {
      api.listEmailProblems.mockResolvedValue([{ session_id: "s1", reason: "bounced", since: "2026-10-28T12:00:00Z" }]);
      renderPage();
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Email bounced.");
      expect(alert).toHaveTextContent(/bounced for good/);
      expect(alert).toHaveTextContent(/Reach them another way/);
    });

    it("says nothing about another submission's bounce, or when none is flagged", async () => {
      api.listEmailProblems.mockResolvedValue([{ session_id: "other", reason: "complained", since: "2026-10-28T12:00:00Z" }]);
      renderPage();
      expect(await screen.findByRole("heading", { name: "Signed Co" })).toBeInTheDocument();
      expect(screen.queryByText(/Reported as spam|Email bounced/)).not.toBeInTheDocument();
    });

    it("still shows the submission when the check fails", async () => {
      api.listEmailProblems.mockRejectedValue(new Error("Couldn't check for bounced emails."));
      renderPage();
      expect(await screen.findByRole("heading", { name: "Signed Co" })).toBeInTheDocument();
      expect(screen.queryByText(/Email bounced/)).not.toBeInTheDocument();
    });
  });

  it("shows the PEOs the submission went to, flagging one that has an older version", async () => {
    api.loadSubmission.mockResolvedValue(detail({
      pipelineStatus: "sent_to_carrier",
      currentVersion: 2,
      quoteRequests: [{ id: 7, session_id: "s1", peo_name: "TriNet", status: "sent", sent_version: 1, sent_on: "2026-11-10",
        quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null }],
    }));
    renderPage();
    const panel = await screen.findByRole("region", { name: "Quote requests" });
    expect(within(within(panel).getByTestId("quote-request-7")).getByText("TriNet")).toBeInTheDocument();
    expect(within(panel).getByText("Sent v1, current v2")).toBeInTheDocument();
  });

  it("checks each PEO against the profile in use the database holds for it, and offers the PEOs it lists", async () => {
    peoCatalogRows = [
      { id: 2, name: "Insperity", profile: null },
      { id: 4, name: "Rippling", listed: false, profile: null },
      { id: 5, name: "TriNet", profile: { version: 3, min_headcount: 20, states_served: null, excluded_class_codes: null, sources: { min_headcount: { kind: "person", name: "Dana Reyes", role: "Broker desk", checked_on: "2026-11-02" } } } },
    ];
    api.loadSubmission.mockResolvedValue(detail({
      pipelineStatus: "sent_to_carrier",
      data: { ...signedData, census: [{ id: "e1", first_name: "Ana", last_name: "Lee", work_state: "CA", compensation_type: "salary", employment_type: "full_time", classification: "w2" }] },
      quoteRequests: [{ id: 7, session_id: "s1", peo_name: "TriNet", status: "sent", sent_version: 1, sent_on: "2026-11-10",
        quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null }],
    }));
    renderPage();
    const panel = await screen.findByRole("region", { name: "Quote requests" });
    expect(await within(within(panel).getByTestId("quote-request-7")).findByText("TriNet takes groups of 20 or more employees; this employer has 12.", { exact: false })).toBeInTheDocument();
    expect(within(panel).getByTestId("quote-request-7")).toHaveTextContent("A check that isn't met is a warning. It never stops you sending.");
    expect(within(within(panel).getByLabelText("PEO")).getAllByRole("option").map((o) => o.textContent).slice(1)).toEqual(["Insperity", "TriNet"]);
    // The census beside the table is in our own layout; each PEO's is on its card in What each PEO still needs.
    const census = screen.getByRole("region", { name: "Employee census" });
    expect(within(census).getByText("Our layout, every column named, as a CSV file. From certified version 1.")).toBeInTheDocument();
  });

  it("offers the certified census as a file in a PEO's layout, only while the intake is certified", async () => {
    const census = [{ id: "e1", first_name: "Ana", last_name: "Lee", work_state: "CA", compensation_type: "salary" as const, employment_type: "full_time" as const, classification: "w2" as const }];
    api.loadSubmission.mockResolvedValue(detail({ data: { ...signedData, census } }));
    const { unmount } = renderPage();
    const section = await screen.findByRole("region", { name: "Employee census" });
    expect(within(section).getByRole("button", { name: "Download the census" })).toBeInTheDocument();
    unmount();

    api.loadSubmission.mockResolvedValue(detail({ certified: false, data: { ...signedData, census } }));
    renderPage();
    const draft = await screen.findByRole("region", { name: "Employee census" });
    expect(within(draft).queryByRole("button", { name: "Download the census" })).not.toBeInTheDocument();
  });

  it("records the census downloaded from the Employee census section against the submission, in the firm's record", async () => {
    const census = [{ id: "e1", first_name: "Ana", last_name: "Lee", work_state: "CA", compensation_type: "salary" as const, employment_type: "full_time" as const, classification: "w2" as const }];
    api.loadSubmission.mockResolvedValue(detail({ data: { ...signedData, census } }));
    renderPage();
    const section = await screen.findByRole("region", { name: "Employee census" });
    fireEvent.click(within(section).getByRole("button", { name: "Download the census" }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "EAA-2026-S1-census-v1.csv"));
    expect(api.recordActivity).toHaveBeenCalledWith("document_downloaded", "submission", "s1");
  });

  it("offers the certified answers as JSON beside the packet, without a PEO's own answers or the advisor's reviews and notes", async () => {
    api.loadSubmission.mockResolvedValue(detail({
      submission: { ...detail().submission!, version: 1, data_version: 9, consent_version: "2026-04-01", extra_answers: { "3": { vehicles: { question: "Do employees drive for work?" } } } } as SubmissionDetail["submission"],
      extraAnswers: { "3": { vehicles: { question: "Do employees drive for work?", kind: "yes_no", value: true, status: "confirmed", source: { kind: "prospect_edit" }, updated_at: "2026-10-01T00:00:00Z" } } },
      notes: [{ id: 1, session_id: "s1", body: "Call the CFO on Monday", author_id: "a1", author_email: "adv@example.com", created_at: "2026-10-02T00:00:00Z" }] as unknown as SubmissionDetail["notes"],
      reviews: { employee_count: { review_state: "verified", has_correction: true, advisor_value: 14, reason: "Payroll register says 14" } } as unknown as SubmissionDetail["reviews"],
    }));
    renderPage();
    const packet = await screen.findByRole("region", { name: "Advisor packet" });
    expect(within(packet).getByText(/From certified version 1\./)).toBeInTheDocument();
    fireEvent.click(within(packet).getByRole("button", { name: "Download the answers as JSON" }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "EAA-2026-S1-answers-v1.json"));
    expect(api.recordActivity).toHaveBeenCalledWith("document_downloaded", "submission", "s1");
    const blob = downloadBlob.mock.calls.find((c) => c[1] === "EAA-2026-S1-answers-v1.json")![0] as Blob;
    const json = await blobText(blob);
    const doc = JSON.parse(json);
    // The prospect's answer and its status as certified: the advisor's correction and verification are not in it.
    expect(doc.answers.employee_count).toBe(12);
    expect(doc.answer_status.employee_count).toBe("inferred");
    expect(doc.certification).toEqual({
      signer_name: "Jo Doe", signer_title: "CEO", signed_at: "2026-10-01T12:00:00Z", certified_at: "2026-10-01T12:00:05Z",
      statement_version: "2026-04-01", data_version: 9, stored_data_sha256: "c".repeat(64),
    });
    expect(json).not.toMatch(/vehicles|drive for work|Call the CFO|Payroll register|advisor_value|verified/);
    expect(doc.answers.employee_count).not.toBe(14);
  });

  it("offers no answers as JSON while the certification is withdrawn, saying why as the packet does", async () => {
    api.loadSubmission.mockResolvedValue(detail({ certified: false, intakeStatus: "in_progress", signed: { data: signedData, signedAt: "2026-10-01T12:00:00Z", provenance: {}, documents: [], extraAnswers: null } }));
    renderPage();
    const packet = await screen.findByRole("region", { name: "Advisor packet" });
    expect(within(packet).getByText("The prospect changed their answers after certifying. A packet can be generated once they certify again.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Download the answers as JSON" })).not.toBeInTheDocument();
  });

  it("shows each PEO's thread and marks it read when opened, then reloads so the rest of the page drops the mark", async () => {
    const request = { id: 7, session_id: "s1", peo_name: "TriNet", status: "sent", sent_version: 1, sent_on: "2026-11-10",
      quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null };
    api.loadSubmission.mockResolvedValue(detail({
      pipelineStatus: "sent_to_carrier",
      quoteRequests: [request],
      quoteRequestMessages: [{ id: 1, provider_message_id: "re_1", quote_request_id: 7, session_id: "s1", address_local_part: "a.b.c", held_reason: null, held_at: null, moved_by: null, moved_by_email: null, moved_from_quote_request_id: null, moved_note: null, 
        direction: "received", is_automatic: false, new_sender: true, from_address: "dana@trinet.example", from_name: "Dana", to_addresses: [], cc_addresses: [],
        subject: "Proposal", body_text: "Proposal attached.", body_truncated: false, headers: {}, sent_at: "2026-11-10T15:00:00Z", recorded_at: "2026-11-10T15:00:05.5+00:00" }],
    }));
    api.openQuoteRequestThread.mockResolvedValue(undefined);
    renderPage();
    const threads = await screen.findByRole("region", { name: "PEO threads" });
    expect(within(threads).getByText("New PEO mail")).toBeInTheDocument();
    // The mark also shows on the quote request itself.
    expect(within(await screen.findByTestId("quote-request-7")).getByText("New PEO mail")).toBeInTheDocument();
    const loads = api.loadSubmission.mock.calls.length;
    fireEvent.click(within(threads).getByRole("button", { name: /TriNet/ }));
    expect(within(threads).getByText("Proposal attached.")).toBeInTheDocument();
    await waitFor(() => expect(api.openQuoteRequestThread).toHaveBeenCalledWith(7, "2026-11-10T15:00:05.5+00:00"));
    await waitFor(() => expect(api.loadSubmission.mock.calls.length).toBeGreaterThan(loads));
  });

  // Catches: the Quotes count in the menu keeping its old number for up to a minute after the person's own change to a quote request or status
  // (a status of Won or Lost closes the submission's other quote requests).
  it("tells the menu's counts to refresh as soon as the status is changed", async () => {
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    renderPage();
    const panel = await panelOf("Status");
    fireEvent.change(within(panel).getByLabelText("Change status to"), { target: { value: "archived" } });
    api.setStatus.mockResolvedValue(undefined);
    expect(invalidate).not.toHaveBeenCalled();
    fireEvent.click(within(panel).getByRole("button", { name: "Update status" }));
    await waitFor(() => expect(api.setStatus).toHaveBeenCalled());
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["menu-counts"] }));
    invalidate.mockRestore();
  });

  // Catches: the Inbox count in the menu staying as it was for up to a minute after the member opened the thread that cleared its mark.
  it("tells the menu's counts to refresh as soon as a thread is marked read, so Inbox and the queue's mark stay in step", async () => {
    const request = { id: 7, session_id: "s1", peo_name: "TriNet", status: "sent", sent_version: 1, sent_on: "2026-11-10",
      quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null };
    api.loadSubmission.mockResolvedValue(detail({
      pipelineStatus: "sent_to_carrier",
      quoteRequests: [request],
      quoteRequestMessages: [{ id: 1, provider_message_id: "re_1", quote_request_id: 7, session_id: "s1", address_local_part: "a.b.c", held_reason: null, held_at: null, moved_by: null, moved_by_email: null, moved_from_quote_request_id: null, moved_note: null,
        direction: "received", is_automatic: false, new_sender: true, from_address: "dana@trinet.example", from_name: "Dana", to_addresses: [], cc_addresses: [],
        subject: "Proposal", body_text: "Proposal attached.", body_truncated: false, headers: {}, sent_at: "2026-11-10T15:00:00Z", recorded_at: "2026-11-10T15:00:05.5+00:00" }],
    }));
    api.openQuoteRequestThread.mockResolvedValue(undefined);
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    renderPage();
    const threads = await screen.findByRole("region", { name: "PEO threads" });
    expect(invalidate).not.toHaveBeenCalled();
    fireEvent.click(within(threads).getByRole("button", { name: /TriNet/ }));
    await waitFor(() => expect(api.openQuoteRequestThread).toHaveBeenCalled());
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["menu-counts"] }));
    invalidate.mockRestore();
  });

  // M-1.1, D-608. Break caught: the advisor can't see who may receive the packet on the submission's page; asking the employer to add a PEO names
  // answers (so it reads as a question about the intake), or sends without the advisor reading it.
  it("shows who may receive the packet, and asks the employer to add a PEO through Ask the prospect, naming no answers", async () => {
    loadPeoAuthorizations.mockResolvedValue([
      { peo: "Insperity", state: "not_asked", signedAt: null, wordingVersion: null },
      { peo: "TriNet", state: "authorized", signedAt: "2026-11-14T10:00:00Z", wordingVersion: "2026-11-draft-1" },
    ]);
    // An answer marked Needs follow-up, which a plain request would start with: the ask to add a PEO must name none.
    api.loadSubmission.mockResolvedValue(detail({
      pipelineStatus: "ready_for_market",
      reviews: { pay_frequency: {
        field: "pay_frequency", review_state: "follow_up", has_correction: false, corrected_value: null, reason: null, updated_by_email: "adv@example.com", updated_at: "2026-10-02T00:00:00Z",
      } } as SubmissionDetail["reviews"],
    }));
    renderPage();
    const panel = await screen.findByRole("region", { name: "Who may receive the packet" });
    fireEvent.click(await within(panel).findByRole("button", { name: "Ask the employer to add Insperity" }));
    const message = within(ask()).getByLabelText(/What do you need from them/i) as HTMLTextAreaElement;
    expect(message.value).toMatch(/^We'd like to send your packet to Insperity\./);
    expect(api.requestInformation).not.toHaveBeenCalled();
    api.requestInformation.mockResolvedValue(undefined);
    fireEvent.click(within(ask()).getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(api.requestInformation).toHaveBeenCalledWith("s1", message.value, [], []));
  });

  it("puts an underwriter's question into Ask the prospect for the advisor to edit, without sending it or naming the PEO", async () => {
    api.loadSubmission.mockResolvedValue(detail({
      pipelineStatus: "sent_to_carrier",
      quoteRequests: [{ id: 7, session_id: "s1", peo_name: "TriNet", status: "sent", sent_version: 1, sent_on: "2026-11-10",
        quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null }],
      quoteRequestNotes: [{ id: 21, quote_request_id: 7, session_id: "s1", kind: "underwriter_question", noted_on: "2026-11-12",
        body: "Can they send last year's loss runs?", fields: ["wc_carrier"], created_by: "a1", created_by_email: "adv@example.com", created_at: "2026-11-12T15:00:00Z" }],
    }));
    renderPage();
    const quotes = await screen.findByRole("region", { name: "Quote requests" });
    fireEvent.click(within(quotes).getByRole("button", { name: "Ask the prospect" }));
    const message = within(ask()).getByLabelText(/What do you need from them/i) as HTMLTextAreaElement;
    expect(message.value).toBe("Can they send last year's loss runs?");
    expect(message.value).not.toMatch(/TriNet/);
    // Issue 88: the answers the question was tagged with come too, so the request names them.
    expect(within(ask()).getByRole("list", { name: "Answers the request is about" }).children).toHaveLength(1);
    expect(api.requestInformation).not.toHaveBeenCalled();
    // Once sent, the question is spent: the next request starts empty.
    api.requestInformation.mockResolvedValue(undefined);
    api.loadSubmission.mockResolvedValue({ ...(await api.loadSubmission.mock.results[0].value), informationRequests: [
      { id: 1, session_id: "s1", message: "Can they send last year's loss runs?", fields: [], extra_questions: [], requested_by: "adv-1", requested_by_email: "adv@example.com", requested_at: "2026-11-12T16:00:00Z" },
    ] });
    fireEvent.click(within(ask()).getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(api.loadSubmission).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(within(ask()).getByLabelText(/What do you need from them/i)).toHaveValue(""));
  });

  // N-1.3. Break caught: the PEO's words copied into what the employer reads, or a request about the question sent as a plain one (nothing ties it to the question).
  it("asks the employer about a PEO's open question in the agent's own words, tied to that quote request", async () => {
    api.loadSubmission.mockResolvedValue(detail({
      pipelineStatus: "sent_to_carrier",
      quoteRequests: [{ id: 7, session_id: "s1", peo_name: "TriNet", status: "question_open", sent_version: 1, sent_on: "2026-11-10",
        quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null }],
      quoteRequestMessages: [{ id: 3, quote_request_id: 7, session_id: "s1", direction: "received", is_automatic: false, new_sender: false, from_address: "dana@trinet.example", from_name: "Dana",
        to_addresses: [], cc_addresses: [], subject: "Re: Reyes", body_text: "How many are part time?", body_truncated: false, headers: {}, sent_at: "2026-11-12T15:00:00Z", recorded_at: "2026-11-12T15:00:01Z",
        held_reason: null, held_at: null, moved_by: null, moved_by_email: null, moved_from_quote_request_id: null, moved_note: null, address_local_part: "a.b", provider_message_id: "re_3" }],
    }));
    renderPage();
    const quotes = await screen.findByRole("region", { name: "Quote requests" });
    fireEvent.click(within(quotes).getByRole("button", { name: "Ask the prospect about this question" }));
    const message = within(ask()).getByLabelText(/What do you need from them/i) as HTMLTextAreaElement;
    expect(message.value).toBe("");
    fireEvent.change(message, { target: { value: "How many of your employees work part time?" } });
    api.askAboutQuestion.mockResolvedValue(undefined);
    fireEvent.click(within(ask()).getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(api.askAboutQuestion).toHaveBeenCalledWith(7, "How many of your employees work part time?", [], []));
    expect(api.requestInformation).not.toHaveBeenCalled();
  });

  // N-1.3. Break caught: the request sent and then not seen on the PEO's thread of the submission page, so the agent can't tell it waits or was answered.
  it("shows on the PEO's thread what the employer was asked about its question", async () => {
    api.loadSubmission.mockResolvedValue(detail({
      pipelineStatus: "information_requested",
      quoteRequests: [{ id: 7, session_id: "s1", peo_name: "TriNet", status: "question_open", sent_version: 1, sent_on: "2026-11-10",
        quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null }],
      quoteRequestEvents: [{ id: 9, quote_request_id: 7, session_id: "s1", note_id: null, field: "asked_employer", old_value: null, new_value: "5", changed_by: "a1", changed_by_email: "adv@example.com", changed_at: "2026-11-12T16:00:01Z" }],
      informationRequests: [{ id: 5, session_id: "s1", message: "How many of your employees work part time?", fields: [], extra_questions: [], requested_by: "adv-1", requested_by_email: "adv@example.com", requested_at: "2026-11-12T16:00:00Z" }],
    }));
    renderPage();
    const threads = await screen.findByRole("region", { name: "PEO threads" });
    fireEvent.click(within(threads).getByRole("button", { name: /TriNet/ }));
    expect(await within(threads).findByText(/You asked the employer/)).toHaveTextContent("Waiting for their answer.");
  });

  describe("What each PEO still needs", () => {
    const sourced = { kind: "document", name: "Broker guide", checked_on: "2026-11-02" };
    const catalog = () => [
      { id: 1, name: "ADP TotalSource", listed: false, profile: { version: 1, needed_to_quote: ["hris_system"], sources: { answers: sourced } } },
      { id: 2, name: "Insperity", profile: null },
      { id: 3, name: "Justworks", profile: { version: 2, needed_to_quote: ["company_name", "pay_frequency"], sources: { answers: sourced } } },
      { id: 4, name: "Oasis", profile: null },
      { id: 5, name: "TriNet", profile: {
        version: 4, needed_to_quote: ["company_name", "hris_system"], needed_before_signing: ["payroll_vendor"],
        documents: [{ category: "workers_comp_loss_runs", description: "Three years of loss runs" }],
        min_headcount: 20, sources: { answers: sourced, documents: sourced, min_headcount: sourced },
      } },
    ];
    const panel = async () => screen.findByRole("region", { name: "What each PEO still needs" });

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(2026, 10, 11, 12));
      peoCatalogRows = catalog();
    });

    // Catches: a support session is offered a download the browser builds from rows it may read (the census, the answers as JSON, a PEO's
    // files, the bundle, a stored packet) or a stored file that is refused with "Couldn't open that file", so a file leaves the product
    // and the firm's record never shows it (record_member_activity refuses support); or the fix hides them for a member too.
    describe("during Nevermore support", () => {
      const census = [{ id: "e1", first_name: "Ana", last_name: "Lee", work_state: "CA", compensation_type: "salary" as const, employment_type: "full_time" as const, classification: "w2" as const }];
      const version = {
        id: "v1", session_id: "s1", version: 1, file_id: "EAA-2026-S1", storage_path: "s1/v1-a.pdf", pdf_sha256: "a".repeat(64),
        certified_data_hash: "c".repeat(64), certified_signed_at: "2026-10-01T12:00:00Z", certified_at: "2026-10-01T12:00:05Z", review_event_id: 0, corrections_applied: 0,
        sensitive_revealed: false, generated_by: "a1", generated_by_email: "adv@example.com", generated_at: "2026-10-01T13:00:00Z",
      };
      // TriNet also has questions of its own, so its card holds a supplement PDF as well as the census and the workers' comp data.
      const withSupplement = () => {
        const drives = { key: "vehicles", text: "Do employees drive for work?", kind: "yes_no" };
        peoCatalogRows = catalog().map((p) => (p.name === "TriNet" ? { ...p, profile: { ...p.profile!, extra_questions: [drives] } } : p));
        api.loadSubmission.mockResolvedValue(detail({ data: { ...signedData, census }, versions: [version] }));
      };
      const controls = () => screen.queryAllByRole("button").filter((b) => /^(Download|Open )/.test(b.getAttribute("aria-label") ?? b.textContent ?? ""));

      it("offers no download or file link anywhere on the submission page, and says so once where the files were", async () => {
        withSupplement();
        await renderAs(true);
        await screen.findByRole("region", { name: "What each PEO still needs" });
        await screen.findByRole("heading", { name: "TriNet" });
        expect(controls().map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual([]);
        // Each place that held a group of them says so in one line: the packet, the census, each PEO's files, the documents.
        for (const name of ["Advisor packet", "Employee census", "What each PEO still needs", "Uploaded documents"]) {
          const region = screen.getByRole("region", { name });
          expect(within(region).getAllByText("Downloads are off during Nevermore support.").length, name).toBeGreaterThan(0);
        }
        expect(screen.getByRole("region", { name: "Advisor packet" })).toHaveTextContent("v1");
      });

      it("keeps every one of them for a member", async () => {
        withSupplement();
        await renderAs(false);
        await screen.findByRole("heading", { name: "TriNet" });
        const names = controls().map((b) => b.getAttribute("aria-label") ?? b.textContent);
        expect(names).toEqual(expect.arrayContaining([
          "Download the answers as JSON", "Download the census", "Download v1", "Open census.xlsx", "Download bundle anyway",
          "Download Workers' compensation application data", "Download Additional questions from TriNet",
        ]));
        expect(screen.queryByText("Downloads are off during Nevermore support.")).not.toBeInTheDocument();
      });
    });

    it("gives no file from a page left open across a withdrawal: the JSON, the census and each PEO's files check at the click", async () => {
      const census = [{ id: "e1", first_name: "Ana", last_name: "Lee", work_state: "CA", compensation_type: "salary" as const, employment_type: "full_time" as const, classification: "w2" as const }];
      api.loadSubmission.mockResolvedValue(detail({ data: { ...signedData, census } }));
      renderPage();
      const packet = await screen.findByRole("region", { name: "Advisor packet" });
      const trinet = (await within(await screen.findByRole("region", { name: "What each PEO still needs" })).findByRole("heading", { name: "TriNet" })).closest("article")!;
      // The prospect changed an answer since the page loaded: the database withdrew the certification.
      intakeNow = { status: "in_progress", data_sha256: "c".repeat(64), version: null };
      const refused = "This intake changed since you opened the page. Reload to get the certified version.";
      const clicks = [
        within(packet).getByRole("button", { name: "Download the answers as JSON" }),
        within(screen.getByRole("region", { name: "Employee census" })).getByRole("button", { name: "Download the census" }),
        within(trinet).getByRole("button", { name: "Download the census" }),
        within(trinet).getByRole("button", { name: "Download Workers' compensation application data" }),
      ];
      for (const [n, button] of clicks.entries()) {
        fireEvent.click(button);
        await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(n + 1));
      }
      expect(vi.mocked(toast.error).mock.calls.map((c) => c[0])).toEqual([refused, refused, refused, refused]);
      expect(downloadBlob).not.toHaveBeenCalled();
      expect(buildWorkersCompPdf).not.toHaveBeenCalled();
      // A refused download is not a download.
      expect(api.recordActivity).not.toHaveBeenCalledWith("document_downloaded", "submission", "s1");
    });

    it("groups every listed PEO with a profile by whether the certified version is complete for it, alphabetical and never ranked", async () => {
      renderPage();
      const needs = await panel();
      await within(needs).findByRole("heading", { name: "Complete · 1" });
      expect(within(needs).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Complete · 1", "Something missing · 1", "No profile yet · 2"]);
      expect(needs).toHaveTextContent("Alphabetical in each group. Nothing here is a ranking.");
      expect(needs).toHaveTextContent("From version 1, the prospect's last certification.");
      const complete = within(needs).getByRole("list", { name: "Complete" });
      expect(within(complete).getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual(["Justworks"]);
      expect(complete).toHaveTextContent("Everything it needs to quote is on file");
      const missing = within(needs).getByRole("list", { name: "Something missing" });
      expect(within(missing).getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual(["TriNet"]);
      expect(missing).toHaveTextContent("1 answer and 1 document missing · 1 answer needed only before signing");
      // PEOs with no profile are one sentence, and a PEO no longer listed isn't there at all.
      expect(needs).toHaveTextContent("No profile yet for Insperity and Oasis, so there's nothing to check against.");
      expect(needs).not.toHaveTextContent("ADP TotalSource");
      expect(needs).not.toHaveTextContent(/ready|best|rank(ed|ing) \d/i);
    });

    it("counts a PEO's own extra questions the certified version doesn't answer against it, by their wording", async () => {
      const drives = { key: "vehicles", text: "Do employees drive for work?", kind: "yes_no" };
      peoCatalogRows = catalog().map((p) => (p.name === "Justworks" ? { ...p, profile: { ...p.profile!, extra_questions: [drives, { key: "fleet", text: "How many vans?", kind: "number" }] } } : p));
      api.loadSubmission.mockResolvedValue(detail({ extraAnswers: { "3": { vehicles: { question: drives.text, kind: "yes_no", value: true, status: "confirmed", source: { kind: "prospect_edit" }, updated_at: "2026-10-01T00:00:00Z" } } } }));
      renderPage();
      const needs = await panel();
      const missing = await within(needs).findByRole("list", { name: "Something missing" });
      const justworks = within(missing).getByRole("heading", { name: "Justworks" }).closest("article")!;
      expect(justworks).toHaveTextContent("1 of its own questions missing");
      fireEvent.click(within(justworks).getByRole("button", { name: "Show what's missing" }));
      expect(within(within(justworks).getByRole("region", { name: "Needed to quote" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["How many vans?: not answered"]);
    });

    it("offers each PEO's own questions as its supplement, from the certified version, saying what it leaves unanswered", async () => {
      const drives = { key: "vehicles", text: "Do employees drive for work?", kind: "yes_no" };
      peoCatalogRows = catalog().map((p) => (p.name === "TriNet" ? { ...p, profile: { ...p.profile!, extra_questions: [drives, { key: "fleet", text: "How many vans?", kind: "number" }] } } : p));
      api.loadSubmission.mockResolvedValue(detail({
        extraAnswers: { "5": { vehicles: { question: drives.text, kind: "yes_no", value: true, status: "confirmed", source: { kind: "prospect_edit" }, updated_at: "2026-10-01T00:00:00Z" } } },
      }));
      renderPage();
      const trinet = (await within(await panel()).findByRole("heading", { name: "TriNet" })).closest("article")!;
      expect(trinet).toHaveTextContent("From certified version 1, for TriNet only. 1 of 2 answered.");
      expect(trinet).toHaveTextContent("Listed as not answered: How many vans?");
      fireEvent.click(within(trinet).getByRole("button", { name: "Download Additional questions from TriNet" }));
      await waitFor(() => expect(buildSupplementPdf).toHaveBeenCalledWith(expect.objectContaining({ peo: "TriNet", fileId: "EAA-2026-S1", version: 1, rows: [
        { question: "Do employees drive for work?", answer: "Yes" }, { question: "How many vans?", answer: null },
      ] })));
      expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "EAA-2026-S1-TriNet.pdf");
      expect(api.recordActivity).toHaveBeenCalledWith("document_downloaded", "submission", "s1");
      // A PEO that asks no questions of its own has no supplement.
      const justworks = within(await panel()).getByRole("heading", { name: "Justworks" }).closest("article")!;
      expect(within(justworks).queryByRole("button", { name: /Additional questions/ })).not.toBeInTheDocument();
    });

    it("can't tell a PEO's own questions from a version certified before they were kept, in the list and the supplement", async () => {
      const drives = { key: "vehicles", text: "Do employees drive for work?", kind: "yes_no" };
      peoCatalogRows = catalog().map((p) => (p.name === "TriNet" ? { ...p, profile: { ...p.profile!, extra_questions: [drives] } } : p));
      api.loadSubmission.mockResolvedValue(detail({ extraAnswers: null }));
      renderPage();
      const trinet = (await within(await panel()).findByRole("heading", { name: "TriNet" })).closest("article")!;
      fireEvent.click(within(trinet).getByRole("button", { name: "Show what's missing" }));
      expect(within(trinet).getByRole("region", { name: "Needed to quote" })).toHaveTextContent("Do employees drive for work?: can't tell: certified before these questions were kept");
      expect(trinet).toHaveTextContent("Version 1 was certified before we kept the answers to TriNet's own questions, so we can't tell them from it.");
      expect(within(trinet).queryByRole("button", { name: /Additional questions/ })).not.toBeInTheDocument();
    });

    // ADR 0034. Catches: a submission sent while its answers disagree or its paperwork is too old to underwrite from, with nothing on the PEO's card to say so.
    it("says on each PEO's card what to fix before sending: what it needs, answers that don't agree, paperwork out of date", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(2026, 11, 12, 12));
      try {
        const stale = { ...signedData, states: ["OR"], hq_state: "CA", loss_history: [{ policy_year: 2025, valuation_date: "2026-06-30" }] };
        api.loadSubmission.mockResolvedValue(detail({ data: stale, submission: { ...detail().submission!, chamber_data: stale } }));
        renderPage();
        const needs = await panel();
        const justworks = (await within(needs).findByRole("heading", { name: "Justworks" })).closest("article")!;
        // Complete for Justworks, and still not to send: answers disagree and the loss runs are old, whatever the PEO.
        expect(justworks).toHaveTextContent("Everything it needs to quote is on file");
        expect(justworks).toHaveTextContent("Before sending: 1 answer that doesn't agree · 1 out of date");
        const trinet = within(needs).getByRole("heading", { name: "TriNet" }).closest("article")!;
        expect(trinet).toHaveTextContent("Before sending: 1 answer and 1 document missing · 1 answer that doesn't agree · 1 out of date");
        fireEvent.click(within(justworks).getByRole("button", { name: "Show what's missing" }));
        expect(within(justworks).getByRole("region", { name: "Answers that don't agree" })).toHaveTextContent("Headquarters state: Your headquarters is in CA, which isn't among your states of operation (OR).");
        expect(within(justworks).getByRole("region", { name: "Out of date" })).toHaveTextContent("Loss runs: Valued Jun 30, 2026, more than 90 days ago.");
      } finally {
        vi.useRealTimers();
      }
    });

    it("says there is nothing to fix before sending when there isn't, and never that a PEO is ready or ranked", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(2026, 10, 11, 12));
      try {
        renderPage();
        const justworks = (await within(await panel()).findByRole("heading", { name: "Justworks" })).closest("article")!;
        expect(justworks).toHaveTextContent("Nothing to fix before sending");
        expect(within(justworks).queryByRole("button", { name: "Show what's missing" })).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("opens what a PEO still needs in place: what it needs to quote, and apart what it needs only before signing", async () => {
      renderPage();
      const needs = await panel();
      const trinet = (await within(needs).findByRole("heading", { name: "TriNet" })).closest("article")!;
      const show = within(trinet).getByRole("button", { name: "Show what's missing" });
      expect(show).toHaveAttribute("aria-expanded", "false");
      expect(within(trinet).queryByRole("region", { name: "Needed to quote" })).not.toBeInTheDocument();
      fireEvent.click(show);
      expect(within(trinet).getByRole("button", { name: "Hide what's missing" })).toHaveAttribute("aria-expanded", "true");
      expect(within(within(trinet).getByRole("region", { name: "Needed to quote" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
        "HRIS system: not provided",
        "Workers' comp loss runs: Three years of loss runs (not uploaded)",
      ]);
      expect(within(within(trinet).getByRole("region", { name: "Needed only before signing" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
        "Payroll vendor: not provided",
      ]);
    });

    it("marks the prospect's choice and each PEO the packet was sent to, with when and which version", async () => {
      api.loadSubmission.mockResolvedValue(detail({
        submission: { ...detail().submission!, peo: "trinet" },
        // Named as typed when the send was recorded.
        quoteRequests: [{ id: 7, session_id: "s1", peo_name: "justworks", status: "sent", sent_version: 1, sent_on: "2026-11-03",
          quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null }],
      }));
      renderPage();
      const needs = await panel();
      const trinet = (await within(needs).findByRole("heading", { name: "TriNet" })).closest("article")!;
      const justworks = within(needs).getByRole("heading", { name: "Justworks" }).closest("article")!;
      expect(within(trinet).getByText("Prospect's choice")).toBeInTheDocument();
      expect(within(trinet).queryByText(/^Sent /)).not.toBeInTheDocument();
      expect(within(justworks).getByText("Sent Nov 3, 2026 · version 1")).toBeInTheDocument();
      expect(within(justworks).queryByText("Prospect's choice")).not.toBeInTheDocument();
    });

    it("names the prospect's choice among the PEOs with no profile", async () => {
      api.loadSubmission.mockResolvedValue(detail({ submission: { ...detail().submission!, peo: "Oasis" } }));
      renderPage();
      const needs = await panel();
      await within(needs).findByRole("heading", { name: "Complete · 1" });
      expect(needs).toHaveTextContent("No profile yet for Insperity and Oasis (the prospect's choice), so there's nothing to check against.");
      expect(needs).not.toHaveTextContent("isn't on the PEO list");
    });

    it("says a PEO named in the prospect's own words isn't on the list", async () => {
      api.loadSubmission.mockResolvedValue(detail({ submission: { ...detail().submission!, peo: "Acme PEO" } }));
      renderPage();
      const needs = await panel();
      await within(needs).findByRole("heading", { name: "Complete · 1" });
      expect(needs).toHaveTextContent("The prospect named Acme PEO, which isn't on the PEO list, so it has no profile.");
    });

    it("says when the prospect's chosen PEO has been taken off the list", async () => {
      api.loadSubmission.mockResolvedValue(detail({ submission: { ...detail().submission!, peo: "adp totalsource" } }));
      renderPage();
      const needs = await panel();
      await within(needs).findByRole("heading", { name: "Complete · 1" });
      expect(needs).toHaveTextContent("The prospect chose ADP TotalSource, which has been taken off the PEO list, so it isn't shown here.");
      expect(needs).not.toHaveTextContent("isn't on the PEO list");
    });

    it("shows each PEO's eligibility checks under it as warnings that never move it, and when its profile is out of date", async () => {
      // TriNet's minimum is 20 and this employer has 12: a warning, while Justworks stays complete.
      peoCatalogRows = catalog().map((p) => (p.name === "Justworks" ? { ...p, profile: { ...p.profile!, min_headcount: 20, sources: { answers: { ...sourced, checked_on: "2026-03-02" }, min_headcount: sourced } } } : p));
      renderPage();
      const needs = await panel();
      const complete = await within(needs).findByRole("list", { name: "Complete" });
      const justworks = within(complete).getByRole("heading", { name: "Justworks" }).closest("article")!;
      expect(within(justworks).getByRole("list", { name: "Eligibility checks for Justworks" })).toHaveTextContent("Doesn't meet · Minimum headcount: Justworks takes groups of 20 or more employees; this employer has 12.checked 2 Nov 2026");
      expect(justworks).toHaveTextContent("A check that isn't met is a warning. It never stops you sending.");
      expect(justworks).toHaveTextContent("Justworks's profile was last checked 2 Mar 2026 and may be out of date.");
      // Complete: its one main action is the bundle, beside its files.
      expect(within(justworks).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Download Workers' compensation application data", "Download bundle", "Send to Justworks"]);
    });

    it("turns what a PEO still needs into a draft in Ask the prospect, for the advisor to edit and send: the click sends nothing", async () => {
      api.requestInformation.mockResolvedValue(undefined);
      renderPage();
      const needs = await panel();
      const trinet = (await within(needs).findByRole("heading", { name: "TriNet" })).closest("article")!;
      fireEvent.click(within(trinet).getByRole("button", { name: "Draft information request" }));
      const message = within(ask()).getByLabelText(/What do you need from them/i) as HTMLTextAreaElement;
      expect(message.value).toBe([
        "We need a few more things from you to get a quote.",
        "",
        "Please upload these on the Upload tab of your intake:",
        "- Workers' comp loss runs: Three years of loss runs",
        "",
        "Please also answer or confirm the answers this request is about.",
      ].join("\n"));
      expect(message.value).not.toMatch(/TriNet/);
      expect(within(within(ask()).getByRole("list", { name: "Answers the request is about" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["HRIS system", "Payroll vendor"]);
      expect(api.requestInformation).not.toHaveBeenCalled();
      fireEvent.change(message, { target: { value: `${message.value}\nThanks!` } });
      fireEvent.click(within(ask()).getByRole("button", { name: "Send request" }));
      await waitFor(() => expect(api.requestInformation).toHaveBeenCalledWith("s1", expect.stringMatching(/Thanks!$/), ["hris_system", "payroll_vendor"], []));
    });

    it("names the PEO's unanswered extra questions in the draft, which the advisor can take out, and sends them with it", async () => {
      peoCatalogRows = catalog().map((p) => (p.name === "TriNet" ? { ...p, profile: { ...p.profile!, extra_questions: [
        { key: "vehicles", text: "Do employees drive for work?", kind: "yes_no" }, { key: "fleet", text: "How many vans?", kind: "number" },
      ] } } : p));
      api.requestInformation.mockResolvedValue(undefined);
      renderPage();
      const trinet = (await within(await panel()).findByRole("heading", { name: "TriNet" })).closest("article")!;
      fireEvent.click(within(trinet).getByRole("button", { name: "Draft information request" }));
      const asked = () => within(within(ask()).getByRole("list", { name: "Extra questions the request is about" })).getAllByRole("listitem").map((li) => li.textContent);
      expect(asked()).toEqual(["Do employees drive for work?", "How many vans?"]);
      expect((within(ask()).getByLabelText(/What do you need from them/i) as HTMLTextAreaElement).value).not.toMatch(/TriNet/);
      fireEvent.click(within(ask()).getByRole("button", { name: "Remove How many vans?" }));
      fireEvent.click(within(ask()).getByRole("button", { name: "Send request" }));
      await waitFor(() => expect(api.requestInformation).toHaveBeenCalledWith("s1", expect.any(String), ["hris_system", "payroll_vendor"],
        [{ peo_id: 5, key: "vehicles", question: "Do employees drive for work?" }]));
    });

    it("starts the next request afresh once a drafted one is sent: no copy of the draft, and the follow-up fields again", async () => {
      const followUp = { field: "hq_state", review_state: "follow_up", has_correction: false, corrected_value: null, reason: null, updated_by_email: "adv@example.com", updated_at: "2026-10-02T00:00:00Z" };
      const reviews = { hq_state: followUp } as SubmissionDetail["reviews"];
      api.loadSubmission.mockResolvedValue(detail({ reviews }));
      api.requestInformation.mockResolvedValue(undefined);
      renderPage();
      const trinet = (await within(await panel()).findByRole("heading", { name: "TriNet" })).closest("article")!;
      fireEvent.click(within(trinet).getByRole("button", { name: "Draft information request" }));
      // The send reloads the submission, which now lists the request just sent.
      api.loadSubmission.mockResolvedValue(detail({
        reviews,
        informationRequests: [{ id: 1, session_id: "s1", message: "We need a few more things", fields: ["hris_system", "payroll_vendor"], extra_questions: [], requested_by: "adv-1", requested_by_email: "adv@example.com", requested_at: "2026-11-11T12:00:00Z" }],
      }));
      fireEvent.click(within(ask()).getByRole("button", { name: "Send request" }));
      await waitFor(() => expect(api.loadSubmission).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(within(ask()).getByLabelText(/What do you need from them/i)).toHaveValue(""));
      expect(within(within(ask()).getByRole("list", { name: "Answers the request is about" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["HQ state"]);
    });

    it("starts the draft from the PEO's missing answers alone, not the fields marked Needs follow-up", async () => {
      const followUp = { field: "hq_state", review_state: "follow_up", has_correction: false, corrected_value: null, reason: null, updated_by_email: "adv@example.com", updated_at: "2026-10-02T00:00:00Z" };
      api.loadSubmission.mockResolvedValue(detail({ reviews: { hq_state: followUp } as SubmissionDetail["reviews"] }));
      renderPage();
      const answers = () => within(screen.getByRole("list", { name: "Answers the request is about" })).getAllByRole("listitem").map((li) => li.textContent);
      await screen.findByRole("list", { name: "Answers the request is about" });
      expect(answers()).toEqual(["HQ state"]);
      const trinet = (await within(await panel()).findByRole("heading", { name: "TriNet" })).closest("article")!;
      fireEvent.click(within(trinet).getByRole("button", { name: "Draft information request" }));
      expect(answers()).toEqual(["HRIS system", "Payroll vendor"]);
    });

    it("lists what is missing as of the version certified when the prospect has changed answers since", async () => {
      // Certified as version 3 without an HRIS system; the prospect has since added one, which withdrew it.
      const now = { ...signedData, hris_system: "Rippling" };
      api.loadSubmission.mockResolvedValue(detail({
        certified: false, intakeStatus: "in_progress", data: now, currentVersion: 3,
        signed: { data: signedData, signedAt: "2026-10-01T12:00:05Z", provenance: {}, documents: [], extraAnswers: {} },
      }));
      renderPage();
      const needs = await panel();
      const trinet = (await within(needs).findByRole("heading", { name: "TriNet" })).closest("article")!;
      expect(needs).toHaveTextContent("The prospect has changed answers since certifying. What's listed here is as of version 3.");
      fireEvent.click(within(trinet).getByRole("button", { name: "Show what's missing" }));
      expect(within(trinet).getByRole("region", { name: "Needed to quote" })).toHaveTextContent("HRIS system: not provided");
    });

    it("offers the workers' comp application data on each PEO's card, from the last certified version, its blanks listed before the click", async () => {
      // Certified as version 3 with Acme's carrier; the prospect has since changed answers, which withdrew it.
      api.loadSubmission.mockResolvedValue(detail({
        certified: false, intakeStatus: "in_progress", data: { ...signedData, wc_carrier: "Changed Mutual" }, currentVersion: 3,
        signed: { data: { ...signedData, wc_carrier: "Sample Mutual" }, signedAt: "2026-10-01T12:00:05Z", provenance: {}, documents: [], extraAnswers: {} },
      }));
      renderPage();
      const needs = await panel();
      for (const name of ["Justworks", "TriNet"]) {
        const card = (await within(needs).findByRole("heading", { name })).closest("article")!;
        const app = within(card).getByRole("group", { name: "Workers' compensation application data" });
        expect(card).toHaveTextContent("The prospect has changed answers since certifying. These files are from version 3.");
        expect(app).toHaveTextContent("From certified version 3. Our own summary of the certified answers, in the standard application's order. It isn't the ACORD form. The same for every PEO.");
        expect(app).toHaveTextContent(/Left blank, not in the certified answers: \d+ items/);
        expect(within(app).getByRole("list", { name: "Left blank" })).toHaveTextContent("Applicant: Doing business as (DBA), FEIN");
      }
      const trinet = within(needs).getByRole("heading", { name: "TriNet" }).closest("article")!;
      fireEvent.click(within(trinet).getByRole("button", { name: "Download Workers' compensation application data" }));
      await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "EAA-2026-S1-workers-comp-application-v3.pdf"));
      expect(api.recordActivity).toHaveBeenCalledWith("document_downloaded", "submission", "s1");
      // Built from the version certified, never the answers given since.
      const built = buildWorkersCompPdf.mock.calls.at(-1)![0];
      expect(built.sections.find((s) => s.title === "Prior carriers and loss history")!.entries[0]).toEqual({ label: "Current workers' comp carrier", value: "Sample Mutual" });
    });

    it("offers each PEO's census in the layout its profile holds, on its card, from the last certified version", async () => {
      const census = [{ id: "e1", first_name: "Ana", last_name: "Lee", work_state: "CA", compensation_type: "salary" as const, employment_type: "full_time" as const, classification: "w2" as const }];
      peoCatalogRows = catalog().map((p) => (p.name === "TriNet"
        ? { ...p, profile: { ...p.profile!, census_layout: { format: "csv", template_file: null, columns: [{ header: "Surname", from: "last_name" }, { header: "Gender", from: null }] } } }
        : p));
      // Certified as version 3 with Ana; the prospect has since changed answers, which withdrew it.
      api.loadSubmission.mockResolvedValue(detail({
        certified: false, intakeStatus: "in_progress", data: { ...signedData, census: [] }, currentVersion: 3,
        signed: { data: { ...signedData, census }, signedAt: "2026-10-01T12:00:05Z", provenance: {}, documents: [], extraAnswers: {} },
      }));
      renderPage();
      const needs = await panel();
      const trinet = (await within(needs).findByRole("heading", { name: "TriNet" })).closest("article")!;
      expect(trinet).toHaveTextContent("The prospect has changed answers since certifying. These files are from version 3.");
      expect(trinet).toHaveTextContent("TriNet's census layout, as a CSV file. From certified version 3.");
      expect(trinet).toHaveTextContent("TriNet's layout also asks for: Gender. Fill these in before sending.");
      fireEvent.click(within(trinet).getByRole("button", { name: "Download the census in TriNet's layout" }));
      await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "EAA-2026-S1-census-trinet-v3.csv"));
      expect(api.recordActivity).toHaveBeenCalledWith("document_downloaded", "submission", "s1");
      // A PEO whose profile has no census layout gets ours.
      const justworks = within(needs).getByRole("heading", { name: "Justworks" }).closest("article")!;
      expect(justworks).toHaveTextContent("We don't have Justworks's census layout yet, so this is ours: every column is named.");
    });

    it("can't tell what a PEO still needs from a certification older than its kept field status and documents", async () => {
      api.loadSubmission.mockResolvedValue(detail({ certificationLacksSnapshot: true }));
      renderPage();
      const needs = await panel();
      expect(needs).toHaveTextContent("Version 1 was certified before we kept each answer's status and the documents it covered, so we can't tell what each PEO still needs from it. Ask the prospect to certify again.");
      expect(within(needs).queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
    });

    it("waits for the prospect's first certification", async () => {
      api.loadSubmission.mockResolvedValue(detail({ certified: false, intakeStatus: "in_progress", signed: null, submission: null, currentVersion: null }));
      renderPage();
      expect(await panel()).toHaveTextContent("Available once the prospect has certified their intake: each PEO's list is built from what they certified.");
    });

    it("says while the PEOs' profiles load, and when they couldn't be loaded, and loads them again on request", async () => {
      let fail!: (e: Error) => void;
      peoCatalogReads.push(() => new Promise((_, reject) => { fail = reject; }));
      vi.spyOn(console, "warn").mockImplementation(() => {});
      renderPage();
      const needs = await panel();
      expect(within(needs).getByRole("status")).toHaveTextContent("Loading the PEOs' profiles");
      expect(needs.querySelector("[aria-busy='true'][aria-hidden='true']")).not.toBeNull();
      await act(async () => fail(new Error("offline")));
      const alert = await within(needs).findByRole("alert");
      expect(alert).toHaveTextContent("We couldn't load the PEOs' profiles, so we can't say what each still needs.");
      expect(alert).not.toHaveTextContent("offline");
      expect(within(needs).queryByRole("status")).not.toBeInTheDocument();
      fireEvent.click(within(needs).getByRole("button", { name: "Try again" }));
      expect(await within(needs).findByRole("heading", { name: "Complete · 1" })).toBeInTheDocument();
    });

    it("offers no draft when the prospect can't be asked at this stage, and still lists what each PEO needs", async () => {
      api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "won" }));
      renderPage();
      const needs = await panel();
      const trinet = (await within(needs).findByRole("heading", { name: "TriNet" })).closest("article")!;
      expect(trinet).toHaveTextContent("1 answer and 1 document missing");
      expect(within(trinet).queryByRole("button", { name: "Draft information request" })).not.toBeInTheDocument();
      // It says why instead, in the words Ask the prospect uses.
      expect(trinet).toHaveTextContent("The prospect can't be asked for it now: a submission at Won can't move to Information requested.");
    });

    describe("the bundle", () => {
      const lossRuns = { id: "d7", file_name: "loss-runs.pdf", file_size: "80 KB", category: "workers_comp_loss_runs", status: "uploaded", storage_path: "prospect-1/loss-runs.pdf", created_at: "2026-10-01T00:00:00Z", scan_verdict: "clean", certification: "certified" as const };
      const blocked = { ...lossRuns, id: "d8", file_name: "loss-runs-2024.pdf", storage_path: "prospect-1/loss-runs-2024.pdf", scan_verdict: "infected" };
      const zipOf = async () => {
        await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
        const [blob, name] = downloadBlob.mock.calls.at(-1) as [Blob, string];
        return { name, parts: unzip(await blobBytes(blob)).map((p) => ({ name: p.name, text: new TextDecoder().decode(p.data as Uint8Array) })) };
      };

      beforeEach(() => {
        api.documentFile.mockImplementation(async (d: { storage_path: string }) => new Blob([`BYTES OF ${d.storage_path}`]));
      });

      it("offers a complete PEO's bundle as its main action, saying what is in it, and a PEO missing something the bundle anyway", async () => {
        api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "ready_for_market", documents: [lossRuns] }));
        renderPage();
        const needs = await panel();
        const justworks = (await within(needs).findByRole("heading", { name: "Justworks" })).closest("article")!;
        expect(within(justworks).getByRole("button", { name: "Download bundle" })).toHaveClass("bg-primary");
        expect(justworks).toHaveTextContent("Includes: packet, workers' comp application. No census file: the certified version holds none. Nothing it requires is missing.");
        const trinet = within(needs).getByRole("heading", { name: "TriNet" }).closest("article")!;
        expect(within(trinet).getByRole("button", { name: "Draft information request" })).toHaveClass("bg-primary");
        expect(within(trinet).getByRole("button", { name: "Download bundle anyway" })).not.toHaveClass("bg-primary");
        expect(trinet).toHaveTextContent("Includes: packet, workers' comp application, 1 document. No census file: the certified version holds none. Missing: 1 answer.");
      });

      it("builds the bundle from the certified copy, not answers changed since, with only documents on file, and names what is missing", async () => {
        const changed = { ...signedData, company_name: "Edited Later Inc" };
        api.loadSubmission.mockResolvedValue(detail({
          pipelineStatus: "ready_for_market", certified: false, intakeStatus: "in_progress", data: changed, currentVersion: 1,
          submission: { ...detail().submission!, version: 1 },
          signed: { data: signedData, signedAt: "2026-10-01T12:00:05Z", provenance: detail().provenance, documents: [blocked], extraAnswers: {} },
        }));
        renderPage();
        const trinet = (await within(await panel()).findByRole("heading", { name: "TriNet" })).closest("article")!;
        fireEvent.click(within(trinet).getByRole("button", { name: "Download bundle anyway" }));
        const { name, parts } = await zipOf();
        expect(name).toBe("EAA-2026-S1-trinet-v1.zip");
        const contents = parts[0].text;
        expect(contents).toContain("Signed Co · File ID EAA-2026-S1 · certified version 1");
        expect(contents).toContain("The prospect has changed answers since certifying. These files are from version 1.");
        expect(contents).toContain("Documents TriNet requires that aren't in this bundle:\r\n- Workers' comp loss runs (Three years of loss runs): blocked by the virus check");
        expect(parts.map((p) => p.text).join("\n")).not.toContain("Edited Later Inc");
        // The blocked file is never fetched, let alone included.
        expect(api.documentFile).not.toHaveBeenCalled();
        expect(parts.map((p) => p.name).filter((n) => n.startsWith("documents/"))).toEqual([]);
      });

      it("warns on the contents page when the PEO's profile is out of date, as its card does, by today's date", async () => {
        // Today is pinned to 11 Nov 2026: checked 2 Mar 2026 is more than 180 days ago.
        peoCatalogRows = catalog().map((p) => (p.name === "Justworks" ? { ...p, profile: { ...p.profile!, sources: { answers: { ...sourced, checked_on: "2026-03-02" } } } } : p));
        api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "ready_for_market" }));
        renderPage();
        const justworks = (await within(await panel()).findByRole("heading", { name: "Justworks" })).closest("article")!;
        fireEvent.click(within(justworks).getByRole("button", { name: "Download bundle" }));
        const { parts } = await zipOf();
        expect(parts[0].text.split("\r\n")[3]).toBe("Justworks's profile was last checked 2 Mar 2026 and may be out of date.");
      });

      it("carries the documents on file, fetched as the page opens them, and holds no advisor notes or reviews", async () => {
        api.loadSubmission.mockResolvedValue(detail({
          pipelineStatus: "ready_for_market", documents: [lossRuns, blocked],
          notes: [{ id: 1, session_id: "s1", body: "Call the CFO on Monday", author_id: "a1", author_email: "adv@example.com", created_at: "2026-10-02T00:00:00Z" }] as unknown as SubmissionDetail["notes"],
          reviews: { employee_count: { review_state: "follow_up", has_correction: true, corrected_value: 14, reason: "Payroll register says 14" } } as unknown as SubmissionDetail["reviews"],
        }));
        renderPage();
        const trinet = (await within(await panel()).findByRole("heading", { name: "TriNet" })).closest("article")!;
        fireEvent.click(within(trinet).getByRole("button", { name: "Download bundle anyway" }));
        const { parts } = await zipOf();
        expect(api.documentFile).toHaveBeenCalledTimes(1);
        expect(api.documentFile).toHaveBeenCalledWith(expect.objectContaining({ storage_path: "prospect-1/loss-runs.pdf" }));
        expect(parts.find((p) => p.name === "documents/loss-runs.pdf")?.text).toBe("BYTES OF prospect-1/loss-runs.pdf");
        expect(parts.map((p) => p.text).join("\n")).not.toMatch(/Call the CFO|Payroll register says/);
      });

      it("asks whether it was sent once downloaded, and records the send only when the advisor says so", async () => {
        api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "ready_for_market", currentVersion: 1, submission: { ...detail().submission!, version: 1 } }));
        api.recordQuoteSend.mockResolvedValue(undefined);
        renderPage();
        const justworks = (await within(await panel()).findByRole("heading", { name: "Justworks" })).closest("article")!;
        expect(within(justworks).queryByText("Sent this to Justworks?")).not.toBeInTheDocument();
        fireEvent.click(within(justworks).getByRole("button", { name: "Download bundle" }));
        await zipOf();
        // The bundle is a download of the submission's files: it is in the firm's record, once.
        expect(api.recordActivity).toHaveBeenCalledWith("document_downloaded", "submission", "s1");
        expect(api.recordActivity.mock.calls.filter((c) => c[0] === "document_downloaded")).toHaveLength(1);
        // A download is never a send by itself.
        expect(await within(justworks).findByText("Sent this to Justworks?")).toBeInTheDocument();
        expect(api.recordQuoteSend).not.toHaveBeenCalled();
        fireEvent.click(within(justworks).getByRole("button", { name: "Not yet" }));
        expect(within(justworks).queryByText("Sent this to Justworks?")).not.toBeInTheDocument();
        expect(api.recordQuoteSend).not.toHaveBeenCalled();

        fireEvent.click(within(justworks).getByRole("button", { name: "Download bundle" }));
        fireEvent.click(await within(justworks).findByRole("button", { name: "Record it" }));
        await waitFor(() => expect(api.recordQuoteSend).toHaveBeenCalledWith("s1", "Justworks", "2026-11-11"));
        expect(api.recordQuoteSend).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(api.loadSubmission).toHaveBeenCalledTimes(2));
      });

      // Catches (ADR 0029): a workers' comp submission shown the PEOs to send to (the database refuses each) and none of its carriers, or a send to a
      // carrier composed under words that say PEO.
      it("lists the carriers of a workers' comp submission, and no PEO, and composes a send to one in a carrier's words", async () => {
        peoCatalogRows = [...catalog(), { id: 9, name: "Granite Ridge Mutual", line: "workers_comp", profile: { version: 1, needed_to_quote: ["company_name"], sources: { answers: sourced } } }];
        api.loadSubmission.mockResolvedValue(detail({ line: "workers_comp", pipelineStatus: "ready_for_market", currentVersion: 1, submission: { ...detail().submission!, version: 1 } }));
        api.fetchMyMailbox.mockResolvedValue({ connected: true, provider: "google", address: "adv@example.com" });
        peoSend.loadPeoSendContext.mockResolvedValue({ mailbox: { connected: true, address: "adv@example.com" }, contacts: [], reply_address: null });
        renderPage();
        const needs = await panel();
        const carrier = (await within(needs).findByRole("heading", { name: "Granite Ridge Mutual" })).closest("article")!;
        for (const peo of ["Justworks", "TriNet"]) expect(within(needs).queryByRole("heading", { name: peo })).toBeNull();
        fireEvent.click(within(carrier).getByRole("button", { name: "Send to Granite Ridge Mutual" }));
        const form = await within(carrier).findByRole("form", { name: "Send to Granite Ridge Mutual" });
        expect(await within(form).findByText("Added under your note; you can't change it. The carrier gets a link, never the files.")).toBeInTheDocument();
        expect(within(form).getByText(CARRIER_SEND_NOTICE)).toBeInTheDocument();
      });

      // Catches (M-2.1): no way to send a PEO its bundle from the submission page, a send of another PEO's bundle or another version, or a link issued
      // for anything but the quote request the send made, with that PEO's own plan and the certified answers.
      it("sends a PEO its bundle from its card, issuing the link from that PEO's plan for the quote request the send made", async () => {
        api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "ready_for_market", currentVersion: 1, submission: { ...detail().submission!, version: 1 } }));
        api.fetchMyMailbox.mockResolvedValue({ connected: true, provider: "google", address: "adv@example.com" });
        peoSend.loadPeoSendContext.mockResolvedValue({ mailbox: { connected: true, address: "adv@example.com" }, contacts: [], reply_address: null });
        peoSend.sendToPeo.mockResolvedValue({ quoteRequestId: 7, messageId: 41 });
        issueBundleLink.mockResolvedValue({ url: "https://app.example/b/x", expiresAt: "2026-12-16T00:00:00Z", version: 1, notIncluded: [], id: 3, token: "t" });
        renderPage();
        const justworks = (await within(await panel()).findByRole("heading", { name: "Justworks" })).closest("article")!;
        fireEvent.click(within(justworks).getByRole("button", { name: "Send to Justworks" }));
        const form = await within(justworks).findByRole("form", { name: "Send to Justworks" });
        fireEvent.change(within(form).getByLabelText("Other addresses"), { target: { value: "quotes@justworks.example" } });
        fireEvent.change(within(form).getByLabelText("Your note"), { target: { value: "Here it is." } });
        fireEvent.click(within(form).getByRole("button", { name: "Send" }));
        await waitFor(() => expect(peoSend.sendToPeo).toHaveBeenCalledTimes(1));
        const sent = peoSend.sendToPeo.mock.calls[0][0] as { sessionId: string; peo: string; to: string[]; issueLink: (id: number) => Promise<unknown> };
        expect([sent.sessionId, sent.peo, sent.to]).toEqual(["s1", "Justworks", ["quotes@justworks.example"]]);
        await expect(sent.issueLink(7)).resolves.toEqual({ id: 3, token: "t" });
        const [input] = issueBundleLink.mock.calls[0] as [{ quoteRequestId: number; plan: { peo: string; version: number }; answers: { version: number } }];
        expect([input.quoteRequestId, input.plan.peo, input.plan.version, input.answers.version]).toEqual([7, "Justworks", 1, 1]);
      });

      // Catches (M-2.3): a PEO holding an older certified version left with only a first send on its card, so the update is never offered there, or
      // the offer made to a PEO that already holds the latest.
      it("offers the update on the card of a PEO holding an older version, and a plain send where it holds the latest", async () => {
        peoSend.sendToPeo.mockClear();
        api.loadSubmission.mockResolvedValue(detail({
          pipelineStatus: "sent_to_carrier", currentVersion: 2, submission: { ...detail().submission!, version: 2 },
          quoteRequests: [
            { id: 7, session_id: "s1", peo_name: "Justworks", status: "quoted", sent_version: 1, sent_on: "2026-11-02", quoted_version: 1,
              quote_received_on: "2026-11-05", quote_expires_on: "2026-12-05", proposed_start_on: null, admin_fee_pepm: 110, note: null },
            { id: 8, session_id: "s1", peo_name: "TriNet", status: "sent", sent_version: 2, sent_on: "2026-11-10", quoted_version: null,
              quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null },
          ],
        }));
        renderPage();
        const card = async (name: string) => (await within(await panel()).findByRole("heading", { name })).closest("article")!;
        const justworks = await card("Justworks");
        expect(within(justworks).getByText("Justworks has version 1. Version 2 is certified.")).toBeInTheDocument();
        expect(within(justworks).getByRole("button", { name: "Send version 2 to Justworks" })).toBeInTheDocument();
        const trinet = await card("TriNet");
        expect(within(trinet).getByRole("button", { name: "Send to TriNet" })).toBeInTheDocument();
        expect(peoSend.sendToPeo).not.toHaveBeenCalled();
      });

      // Catches (M-2.2): no way to send several PEOs at once from the submission page, or one offered over PEOs the panel doesn't list (one with
      // no profile, one no longer listed), or ticking a PEO that isn't ready (TriNet misses answers and a document and fails its headcount check).
      it("offers to send several PEOs at once, each listed PEO with a profile, the ready ones ticked", async () => {
        api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "ready_for_market", currentVersion: 1, submission: { ...detail().submission!, version: 1 } }));
        api.fetchMyMailbox.mockResolvedValue({ connected: true, provider: "google", address: "adv@example.com" });
        peoSend.loadPeoSendContext.mockResolvedValue({ mailbox: { connected: true, address: "adv@example.com" }, contacts: [], reply_address: null });
        // The employer's say is read now, and an unauthorized PEO isn't ticked (5.8, D-1784): both are authorized, so ticked or not follows readiness alone.
        loadPeoAuthorizations.mockResolvedValue([
          { peo: "Justworks", state: "authorized", signedAt: null, wordingVersion: null }, { peo: "TriNet", state: "authorized", signedAt: null, wordingVersion: null },
        ]);
        renderPage();
        await within(await panel()).findByRole("heading", { name: "Justworks" });
        fireEvent.click(within(await panel()).getByRole("button", { name: "Send to several PEOs" }));
        const several = await within(await panel()).findByRole("region", { name: "Send to several PEOs" });
        expect(within(several).getAllByRole("checkbox").map((b) => [b.getAttribute("aria-label") ?? b.closest("label")!.textContent, (b as HTMLInputElement).checked])).toEqual([
          ["Justworks", true],
          ["TriNet", false],
        ]);
      });

      // Catches (M-2.4): no way to follow up with or withdraw from a PEO the product sent to, a follow-up to people the PEO was never sent to, or its
      // fresh link issued from another PEO's plan or for another quote request.
      it("offers Follow up and Withdraw on the card of a PEO sent through the product, the follow-up's link from that PEO's plan", async () => {
        api.loadSubmission.mockResolvedValue(detail({
          pipelineStatus: "sent_to_carrier", currentVersion: 1, submission: { ...detail().submission!, version: 1 },
          quoteRequests: [{ id: 7, session_id: "s1", peo_name: "Justworks", status: "sent", sent_version: 1, sent_on: "2026-11-03",
            quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null, withdrawn_reason: null }],
          quoteRequestMessages: [{ id: 41, quote_request_id: 7, session_id: "s1", direction: "sent", status: "sent", from_address: "adv@example.com",
            to_addresses: ["quotes@justworks.example"], subject: "Acme: EAA-1, version 1", recorded_at: "2026-11-03T10:00:00Z" }] as unknown as SubmissionDetail["quoteRequestMessages"],
        }));
        api.fetchMyMailbox.mockResolvedValue({ connected: true, provider: "google", address: "adv@example.com" });
        peoFollowUp.followUpPeo.mockResolvedValue({ quoteRequestId: 7, messageId: 52 });
        issueBundleLink.mockResolvedValue({ url: "https://app.example/b/x", expiresAt: "2026-12-16T00:00:00Z", version: 1, notIncluded: [], id: 4, token: "u" });
        renderPage();
        const justworks = (await within(await panel()).findByRole("heading", { name: "Justworks" })).closest("article")!;
        expect(within(justworks).getByRole("button", { name: "Withdraw from Justworks" })).toBeInTheDocument();
        fireEvent.click(within(justworks).getByRole("button", { name: "Follow up with Justworks" }));
        const form = await within(justworks).findByRole("form", { name: "Follow up with Justworks" });
        expect(within(form).getByLabelText("To")).toHaveValue("quotes@justworks.example");
        fireEvent.click(within(form).getByRole("button", { name: "Send" }));
        await waitFor(() => expect(peoFollowUp.followUpPeo).toHaveBeenCalledTimes(1));
        const sent = peoFollowUp.followUpPeo.mock.calls[0][0] as { quoteRequestId: number; issueLink: (id: number) => Promise<unknown> };
        expect(sent.quoteRequestId).toBe(7);
        await expect(sent.issueLink(7)).resolves.toEqual({ id: 4, token: "u" });
        const [input] = issueBundleLink.mock.calls[0] as [{ quoteRequestId: number; plan: { peo: string; version: number } }];
        expect([input.quoteRequestId, input.plan.peo, input.plan.version]).toEqual([7, "Justworks", 1]);
      });

      // Catches (N-1.2): a PEO that acknowledged, or has a question open, losing its Follow up and Withdraw buttons the moment its status moves off Sent, so the
      // very PEO that has just asked something can't be written to from its card.
      it("keeps Follow up and Withdraw on the card of a PEO that acknowledged or has a question open", async () => {
        const request = (id: number, peo: string, status: string) => ({ id, session_id: "s1", peo_name: peo, status, sent_version: 1, sent_on: "2026-11-03",
          quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null, withdrawn_reason: null });
        const message = (id: number, quoteRequestId: number, to: string) => ({ id, quote_request_id: quoteRequestId, session_id: "s1", direction: "sent", status: "sent",
          from_address: "adv@example.com", to_addresses: [to], subject: "Acme: EAA-1, version 1", recorded_at: "2026-11-03T10:00:00Z" });
        api.loadSubmission.mockResolvedValue(detail({
          pipelineStatus: "sent_to_carrier", currentVersion: 1, submission: { ...detail().submission!, version: 1 },
          quoteRequests: [request(7, "Justworks", "acknowledged"), request(8, "TriNet", "question_open")],
          quoteRequestMessages: [message(41, 7, "quotes@justworks.example"), message(42, 8, "quotes@trinet.example")] as unknown as SubmissionDetail["quoteRequestMessages"],
        }));
        api.fetchMyMailbox.mockResolvedValue({ connected: true, provider: "google", address: "adv@example.com" });
        renderPage();
        const justworks = (await within(await panel()).findByRole("heading", { name: "Justworks" })).closest("article")!;
        expect(within(justworks).getByRole("button", { name: "Follow up with Justworks" })).toBeInTheDocument();
        expect(within(justworks).getByRole("button", { name: "Withdraw from Justworks" })).toBeInTheDocument();
        const trinet = (await within(await panel()).findByRole("heading", { name: "TriNet" })).closest("article")!;
        expect(within(trinet).getByRole("button", { name: "Follow up with TriNet" })).toBeInTheDocument();
        expect(within(trinet).getByRole("button", { name: "Withdraw from TriNet" })).toBeInTheDocument();
      });

      // Catches (M-2.4): the console's stage control archiving a submission with no withdrawal offered to the PEO the product sent it to. (Won and Lost are marked on
      // the opportunity, D-470, whose dialog has no withdrawal yet: D-1717, D-1719.)
      it("offers the withdrawal when the status is changed to Archived, and sends it with the move", async () => {
        api.loadSubmission.mockResolvedValue(detail({
          pipelineStatus: "sent_to_carrier", currentVersion: 1, submission: { ...detail().submission!, version: 1 },
          quoteRequests: [{ id: 7, session_id: "s1", peo_name: "Justworks", status: "sent", sent_version: 1, sent_on: "2026-11-03",
            quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null, withdrawn_reason: null }],
          quoteRequestMessages: [{ id: 41, quote_request_id: 7, session_id: "s1", direction: "sent", status: "sent", from_address: "adv@example.com",
            to_addresses: ["quotes@justworks.example"], subject: "Acme: EAA-1, version 1", recorded_at: "2026-11-03T10:00:00Z" }] as unknown as SubmissionDetail["quoteRequestMessages"],
        }));
        peoFollowUp.closeSubmissionAndWithdraw.mockResolvedValue({ messageIds: [52] });
        renderPage();
        const status = await panelOf("Status");
        fireEvent.change(within(status).getByLabelText("Change status to"), { target: { value: "archived" } });
        expect(within(status).getByRole("checkbox", { name: "Send a withdrawal to Justworks" })).toBeChecked();
        fireEvent.click(within(status).getByRole("button", { name: "Update status" }));
        await waitFor(() => expect(peoFollowUp.closeSubmissionAndWithdraw).toHaveBeenCalledTimes(1));
        expect(peoFollowUp.closeSubmissionAndWithdraw.mock.calls[0][0]).toMatchObject({ sessionId: "s1", status: "archived", subject: "Re: Acme: EAA-1, version 1" });
        expect(api.setStatus).not.toHaveBeenCalled();
      });

      // Catches: a send recorded from the bundle's "Sent this to ...?" question leaving the Quotes count one short for a minute.
      it("tells the menu's counts to refresh as soon as a send is recorded", async () => {
        api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "ready_for_market", currentVersion: 1, submission: { ...detail().submission!, version: 1 } }));
        api.recordQuoteSend.mockResolvedValue(undefined);
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        renderPage();
        const justworks = (await within(await panel()).findByRole("heading", { name: "Justworks" })).closest("article")!;
        fireEvent.click(within(justworks).getByRole("button", { name: "Download bundle" }));
        await zipOf();
        expect(invalidate).not.toHaveBeenCalled();
        fireEvent.click(await within(justworks).findByRole("button", { name: "Record it" }));
        await waitFor(() => expect(api.recordQuoteSend).toHaveBeenCalled());
        await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["menu-counts"] }));
        invalidate.mockRestore();
      });

      it("records no send once the certification has changed since the bundle was made", async () => {
        api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "ready_for_market" }));
        renderPage();
        const justworks = (await within(await panel()).findByRole("heading", { name: "Justworks" })).closest("article")!;
        fireEvent.click(within(justworks).getByRole("button", { name: "Download bundle" }));
        const record = await within(justworks).findByRole("button", { name: "Record it" });
        intakeNow = { status: "submitted", data_sha256: "d".repeat(64), version: "2" };
        fireEvent.click(record);
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This intake changed since you opened the page. Reload to get the certified version."));
        expect(api.recordQuoteSend).not.toHaveBeenCalled();
      });

      it("says what the send function refuses instead of hiding it", async () => {
        api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "ready_for_market" }));
        api.recordQuoteSend.mockRejectedValue(new Error("Move this submission to Ready for market first. It is submitted"));
        renderPage();
        const justworks = (await within(await panel()).findByRole("heading", { name: "Justworks" })).closest("article")!;
        fireEvent.click(within(justworks).getByRole("button", { name: "Download bundle" }));
        fireEvent.click(await within(justworks).findByRole("button", { name: "Record it" }));
        expect(await within(justworks).findByRole("alert")).toHaveTextContent("Move this submission to Ready for market first. It is submitted");
      });

      describe("for a PEO that already has a quote request", () => {
        const request = (status: string) => ({ id: 7, session_id: "s1", peo_name: "justworks", status, sent_version: 1, sent_on: "2026-11-03",
          quote_received_on: null, quote_expires_on: null, proposed_start_on: null, admin_fee_pepm: null, note: null });
        const downloaded = async (status: string, stage = "sent_to_carrier") => {
          api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: stage as SubmissionDetail["pipelineStatus"], quoteRequests: [request(status)] as SubmissionDetail["quoteRequests"] }));
          api.recordQuoteSend.mockResolvedValue(undefined);
          renderPage();
          const justworks = (await within(await panel()).findByRole("heading", { name: "Justworks" })).closest("article")!;
          fireEvent.click(within(justworks).getByRole("button", { name: "Download bundle" }));
          await zipOf();
          await within(justworks).findByText("Already recorded as sent to Justworks on Nov 3, 2026.");
          return justworks;
        };

        it("says when it was sent, and while it is still waiting offers only to record it again as sent today", async () => {
          const justworks = await downloaded("sent");
          expect(within(justworks).queryByText("Sent this to Justworks?")).not.toBeInTheDocument();
          expect(within(justworks).queryByRole("button", { name: "Record it" })).not.toBeInTheDocument();
          fireEvent.click(within(justworks).getByRole("button", { name: "Record it again as sent today" }));
          await waitFor(() => expect(api.recordQuoteSend).toHaveBeenCalledWith("s1", "Justworks", "2026-11-11"));
        });

        it("records nothing on Not yet", async () => {
          const justworks = await downloaded("sent");
          fireEvent.click(within(justworks).getByRole("button", { name: "Not yet" }));
          expect(within(justworks).queryByText("Already recorded as sent to Justworks on Nov 3, 2026.")).not.toBeInTheDocument();
          expect(api.recordQuoteSend).not.toHaveBeenCalled();
        });

        it.each(["quoted", "declined", "closed"])("offers no send to record once it is %s, so its send date is never lost", async (status) => {
          const justworks = await downloaded(status);
          expect(within(justworks).queryByRole("button", { name: /Record it/ })).not.toBeInTheDocument();
          fireEvent.click(within(justworks).getByRole("button", { name: "Close" }));
          expect(within(justworks).queryByText("Already recorded as sent to Justworks on Nov 3, 2026.")).not.toBeInTheDocument();
          expect(api.recordQuoteSend).not.toHaveBeenCalled();
        });

        it("still says what the stage needs before a waiting one can be recorded again", async () => {
          const justworks = await downloaded("sent", "submitted");
          expect(justworks).toHaveTextContent("To record a send to Justworks, move this submission to Ready for market first.");
          expect(within(justworks).queryByRole("button", { name: /Record it/ })).not.toBeInTheDocument();
        });
      });

      it("offers no Record it where the stage allows no send, and says what would", async () => {
        api.loadSubmission.mockResolvedValue(detail({ pipelineStatus: "submitted" }));
        renderPage();
        const justworks = (await within(await panel()).findByRole("heading", { name: "Justworks" })).closest("article")!;
        fireEvent.click(within(justworks).getByRole("button", { name: "Download bundle" }));
        expect(await within(justworks).findByText("To record a send to Justworks, move this submission to Ready for market first.")).toBeInTheDocument();
        expect(within(justworks).queryByRole("button", { name: "Record it" })).not.toBeInTheDocument();
      });
    });
  });
});
