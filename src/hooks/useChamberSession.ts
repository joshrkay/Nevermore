import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/useAuth";
import { dispatchOutbox } from "@/lib/dispatchOutbox";
import type { ChamberData } from "@/data/chamberTypes";
import type { ChatMessage } from "@/data/chat";
import { dedupeGreetings, isGreeting, openingMessage, parseTranscript } from "@/data/chat";
import { parseChamberData } from "@/data/chamberValidation";
import { EMPTY_CHAMBER_DATA } from "@/data/chamberTypes";
import { clearBackup, pruneBackups, readBackup, writeBackup, type IntakeBackup } from "@/data/intakeBackup";
import { intakeSourceColumns, recalledSource } from "@/data/intakeSource";
import { INTAKE_SCHEMA_VERSION, validateChamberData } from "@/data/intakeSchema";
import { FIELD_LABELS, markBrokerEntries, parseProvenance, type FieldKey, type IntakeState, type ProvenanceMap } from "@/data/provenance";
import { cleanPeoName } from "@/data/peoCatalog";
import { mergeIntake, type IntakeContent } from "@/data/mergeIntake";
import { NO_EXTRA_ANSWERS, parseExtraAnswers, type ExtraAnswers } from "@/data/extraAnswers";
import { describeRequiredKeys } from "@/data/readiness";
import { NO_VERIFIED_FIELDS } from "@/data/requiredItems";
import { readVerifiedFields } from "@/lib/verifiedFields";
import { errorDetail, isUnanswered, reportFailure } from "@/lib/monitoring";
import { ensureSignerToken, isGuestCertificationRefusal } from "@/lib/signerToken";
import {
  certificationFromRow,
  NO_CERTIFICATION,
  type CertificationRequest,
  type CertificationState,
  type ChamberSubmission,
} from "@/data/manuscript";

/**
 * Whether the prospect's latest changes are on the server. "idle" until anything changes.
 * "conflict": someone else saved this intake first. "invalid": the server refused an answer.
 * "missing": the intake no longer exists. "expired": it was idle too long and is closed.
 * None of these four is retried automatically.
 */
export type SaveStatus = "idle" | "saving" | "saved" | "failed" | "conflict" | "invalid" | "missing" | "expired";

/** Why a submission wasn't recorded, in words for the prospect. Plain `false` means a retry may work. */
export interface SubmitFailure {
  message: string;
  /** The prospect has to verify their email before certifying: offer them the way to (QA F2). */
  verifyEmail?: boolean;
  /** For a failure nothing else explains: the error code logged and reported with it, which the message quotes. */
  errorCode?: string;
}

/** What the prospect is told when certification needs a verified email (block_guest_submission). */
export const VERIFY_EMAIL_MESSAGE = "Certifying needs a verified email. Verify your email first, then certify again.";

type ServerRow = Pick<
  Database["public"]["Tables"]["chamber_sessions"]["Row"],
  | "id" | "data_version" | "status" | "chamber_data" | "field_provenance" | "transcript" | "submission" | "expires_at"
  | "chosen_peo" | "extra_answers" | "created_at" | "file_id" | "user_id" | "started_by"
>;

/** Answers kept in this browser that never reached the server, offered back when the intake is opened. */
export interface BackupOffer {
  /** When they were kept (ISO 8601). */
  savedAt: string;
  /** True when the intake was saved from somewhere else since: restoring replaces those changes. */
  savedElsewhereSince: boolean;
}

/** Answers somebody else working on this intake just saved, now on this screen (D-2675). */
export interface RemoteUpdate {
  /** Who, as far as the answers say: the firm, the client, or someone on the same side as this screen. */
  by: "broker" | "client" | "same_side";
  fields: FieldKey[];
}

interface UseChamberSessionReturn {
  sessionId: string | null;
  /**
   * The intake's File ID, assigned by the database the first time it is certified and kept for good; null
   * until then (and while there is no intake).
   */
  fileId: string | null;
  /** True when a requested session couldn't be opened; no replacement is created until startNew(). */
  resumeFailed: boolean;
  /**
   * True when the intake on screen is one the caller's firm started and the caller is working it as the broker, not as its employer (D-1751): what they enter is marked as a broker entry,
   * and the chamber leaves the employer's own steps (certifying, the FEIN) to the employer.
   */
  brokerEntry: boolean;
  /** True on an intake a firm started, which the firm and its client work in together: their changes arrive while it is open (D-2675). */
  shared: boolean;
  /** The last change somebody else made that arrived on this screen; a new object each time. */
  remoteUpdate: RemoteUpdate | null;
  /** After status "conflict" on a shared intake: the answers both changed. Empty when the whole intake is what differs. */
  clashes: readonly string[];
  /** Starts a fresh intake. Never resumes an existing one. */
  startNew: () => void;
  /**
   * True when the prospect's latest unfinished intake couldn't be looked up or opened. Nothing is
   * created on top of it (that would hide it from later visits) until retryLoad() or startNew().
   */
  loadFailed: boolean;
  /** Looks for the prospect's latest unfinished intake again. */
  retryLoad: () => void;
  /**
   * Set when the intake that was opened had expired (idle past the retention window). Nothing of it is
   * loaded; `at` is when it expired. startNew() begins a fresh one.
   */
  expired: { at: string | null } | null;
  /**
   * "Start over": archives this intake (unless it was ever certified, which is kept) and begins a blank one.
   * Resolves false, changing nothing, when the intake couldn't be archived.
   */
  startOver: () => Promise<boolean>;
  /** Unsaved answers this browser kept from an earlier visit, while the prospect decides about them. */
  backupOffer: BackupOffer | null;
  /** Puts the kept answers back on screen and saves them. The census stays as the server has it. */
  restoreBackup: () => void;
  /** Forgets the kept answers. */
  discardBackup: () => void;
  /** The last message loaded with the intake, when it was opened with a conversation in it. */
  restoredThrough: string | null;
  /**
   * Changes when the conversation on screen is replaced by a blank one ("Start over", or another person
   * signing in in this tab). Chat and voice drop anything that answers an earlier conversation.
   */
  conversationEpoch: number;
  chamberData: ChamberData;
  /** Status and source of each captured field. */
  provenance: ProvenanceMap;
  /**
   * The fields an advisor verified on this intake whose answer is still the one they saw, read whenever a row
   * is loaded, and dropped as soon as their answer changes. Settled for the prospect (`verificationSettles`); empty
   * for a new intake, or when they couldn't be read.
   */
  verifiedFields: ReadonlySet<string>;
  messages: ChatMessage[];
  isLoading: boolean;
  setChamberData: (updater: ChamberData | ((prev: ChamberData) => ChamberData)) => void;
  /** Updates the data and its provenance together. */
  updateIntake: (updater: (prev: IntakeState) => IntakeState) => void;
  addMessage: (msg: ChatMessage) => void;
  /**
   * The answers, their provenance and the conversation as they stand right now, including changes made since the last
   * render (updateIntake and addMessage apply at once). Lenore's chat reads it when it builds each call.
   */
  readIntake: () => IntakeState & { messages: ChatMessage[] };
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  /** With `signedDataKey` (the answers as signed, JSON), refuses to save if the answers have since changed. */
  submit: (submission: CertificationRequest, signedDataKey?: string) => Promise<boolean | SubmitFailure>;
  /** Whether the answers are certified, or were changed after being certified. */
  certification: CertificationState;
  /** The PEO the packet is prepared for, saved with the intake; null until the prospect picks one. */
  chosenPeo: string | null;
  /** Records the prospect's choice of PEO and saves it with the intake, so a reload keeps it. */
  choosePeo: (name: string | null) => void;
  /** The answers to PEOs' own extra questions (src/data/extraAnswers.ts), saved with the intake. */
  extraAnswers: ExtraAnswers;
  /**
   * Changes the extra answers and saves them in the same versioned write as the answers. Like any answer, a change
   * withdraws the certification.
   */
  updateExtraAnswers: (updater: (prev: ExtraAnswers) => ExtraAnswers) => void;
  saveStatus: SaveStatus;
  /** Saves now, or creates the intake again if creating it failed. */
  retrySave: () => void;
  /** Saves what's pending now; resolves true once everything captured so far is saved (Sign out waits on it). */
  saveAll: () => Promise<boolean>;
  /**
   * The intake's id, creating the intake first when the prospect hasn't started one yet. No intake exists until
   * the prospect does something with it (a message, an answer, a choice or an upload); any change creates it,
   * and this lets an upload or a message to Lenore wait for its id. Resolves null when it couldn't be created.
   */
  ensureIntake: () => Promise<string | null>;
  /** After status "conflict": drops the prospect's unsaved changes and shows what was saved elsewhere. */
  loadLatest: () => void;
  /** After status "conflict": saves the prospect's version over what was saved elsewhere. */
  keepMine: () => void;
  /** After status "invalid": drops the unsaved changes and reloads what the server has. */
  discardChanges: () => void;
  /** After status "invalid": which answer the server refused, in words for the prospect. */
  invalidField: string | null;
}

const SAVE_DELAY_MS = 2000;
const SAVE_RETRY_MS = 10000;
// On a shared intake (D-2675) an answer is saved sooner, and the saved version is looked at this often while the page is in view.
const SHARED_SAVE_DELAY_MS = 800;
const SHARED_POLL_MS = 3000;
// Browsers cap the total body size of keepalive requests at 64 KiB.
const KEEPALIVE_MAX_BYTES = 60_000;
// Raised by the database when an answer breaks a rule; its DETAIL names the field. Other 400s are not this.
const INVALID_DATA_CODE = "EA001";
// Raised when a write reaches an intake that is closed (DETAIL: expired, archived or revoked). Row security
// normally turns such a write into one that matches no row, which is read back instead.
const CLOSED_INTAKE_CODE = "EA002";
// Raised when a certification arrives without the answers it requires; DETAIL lists their keys. The
// Reckoning doesn't send one, so this means the answers changed under it. Nothing was written.
const NOT_READY_CODE = "EA003";
// Raised when the prospect already has an open draft and another tab (or an earlier request) tries to start a
// second one; DETAIL is the open draft's id. Nothing was created.
const OPEN_DRAFT_CODE = "EA009";
// Raised when a certification arrives while a required answer holds two competing values; DETAIL lists their
// keys. The Reckoning doesn't send one, so the provenance changed under it. Nothing was written.
const CONFLICTING_CODE = "EA008";
// Archiving an intake that is already archived, or isn't this person's: either way it is out of the Chamber.
// (PostgREST answers this SQLSTATE with HTTP 404.)
const NOT_FOUND_CODE = "PT404";

/**
 * A certification that failed for a reason nothing else explains: logged as one line (never a bare object, QA F2) and
 * reported with an error code, which the prospect is shown, so what they quote can be found (reportFailure). A request
 * that never reached the server says so instead.
 */
function unexplainedFailure(error: unknown, sessionId: string): SubmitFailure {
  const dbCode = typeof (error as { code?: unknown } | null)?.code === "string" && (error as { code: string }).code ? (error as { code: string }).code : null;
  const errorCode = reportFailure(`Failed to submit session${dbCode ? `, database code ${dbCode}` : ""}`, error, { code: `certify_failed:${dbCode ?? "none"}`, sessionId });
  return {
    errorCode,
    message: !dbCode && isUnanswered(error)
      ? `We couldn't reach our server, so your certification wasn't sent. Check your connection and try again (error code ${errorCode}).`
      : `Something went wrong on our side (error code ${errorCode}). Please try again; if it keeps happening, contact us and quote that code.`,
  };
}
const ROW_COLUMNS =
  "id, user_id, started_by, data_version, status, chamber_data, field_provenance, transcript, submission, expires_at, chosen_peo, extra_answers, created_at, file_id";
// What a certification reads back: the submission as the database stamped it (its File ID, version and
// documents), and the intake's File ID.
const CERTIFIED_COLUMNS = "id, data_version, status, submission, file_id";

const CONFLICT_MESSAGE = "This intake changed elsewhere. Reload the latest and certify again.";
const SHARED_CHANGE_MESSAGE = "An answer changed while you were signing. Check your answers, then certify again.";
const MISSING_MESSAGE = "This intake can no longer be saved. Start a new intake to keep your answers.";
const EXPIRED_MESSAGE = "This intake has expired. Start a new intake to keep your answers.";

// Saving is off until the prospect acts: someone else's changes, or an intake that is gone or closed.
type Block = "conflict" | "invalid" | "missing" | "expired";
const stopsSaving = (block: Block | null) => block === "conflict" || block === "missing" || block === "expired";

const NO_CLASHES: readonly string[] = [];

/** A saved row in the form the screen holds it. */
const contentOf = (row: ServerRow): IntakeContent => ({
  data: parseChamberData(row.chamber_data),
  provenance: parseProvenance(row.field_provenance),
  messages: dedupeGreetings(parseTranscript(row.transcript)),
  chosenPeo: cleanPeoName(row.chosen_peo),
  extraAnswers: parseExtraAnswers(row.extra_answers),
});

const withoutCensus = (data: unknown): unknown => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return data;
  const { census: _census, employees: _employees, ...answers } = data as Record<string, unknown>;
  return answers;
};

/**
 * Names the answer behind a server path such as `hq_state`, `states[2]` or
 * `employees[3].dependents[0].relationship`. Paths the form doesn't expose read as "Some of your answers".
 */
export function describeInvalidPath(path: string | null | undefined): string {
  const match = /^([a-z_0-9]+)(?:\[(\d+)\])?(.*)$/.exec(path ?? "");
  const root = match?.[1];
  if (root === "transcript") return "Your conversation with Lenore";
  if (root === "employees") {
    if (match?.[2] === undefined) return "Your employee census";
    const employee = Number(match[2]) + 1;
    return match[3].startsWith(".dependents") ? `A dependent of employee ${employee}` : `Employee ${employee} in your census`;
  }
  return root && root in FIELD_LABELS ? FIELD_LABELS[root as keyof typeof FIELD_LABELS] : "Some of your answers";
}

// One answer as a string, to tell whether it is still the one an advisor verified.
const answerOf = (data: ChamberData, field: string) => JSON.stringify((data as unknown as Record<string, unknown>)[field]);

// One answer of a saved row, exactly as stored.
const storedAnswer = (stored: unknown, field: string) =>
  typeof stored === "object" && stored !== null ? (stored as Record<string, unknown>)[field] : undefined;

// jsonb doesn't keep key order, so a saved row can only be compared with what was sent by value.
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  return keysA.every((key) => key in b && sameJson((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}

// What a write sent, as the server would store it, for recognising our own write afterwards.
const asStored = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

// Whether a saved row is the result of an autosave that sent `stored`.
const matchesSave = (stored: { chamber_data: unknown; field_provenance: unknown; transcript: unknown; chosen_peo?: unknown; extra_answers?: unknown }) => (row: ServerRow) =>
  sameJson(row.chamber_data, stored.chamber_data) &&
  sameJson(row.field_provenance, stored.field_provenance) &&
  sameJson(row.transcript, stored.transcript) &&
  (row.chosen_peo ?? null) === (stored.chosen_peo ?? null) &&
  sameJson(row.extra_answers ?? {}, stored.extra_answers ?? {});

// Whether a saved row is the result of certifying `submission` over `signedData` (as stored). The File ID is
// not compared: the database assigns it, replacing whatever was sent.
const matchesSubmission = (submission: CertificationRequest, signedData: unknown) => (row: ServerRow) => {
  const saved = row.submission as Partial<ChamberSubmission> | null;
  return row.status === "submitted" &&
    saved?.signer_name === submission.signer_name &&
    saved?.signed_at === submission.signed_at &&
    sameJson(row.chamber_data, signedData);
};

/** The File ID a row carries: the intake's own, or the one its certification recorded. */
const fileIdOf = (row: Pick<ServerRow, "file_id" | "submission">): string | null => {
  const recorded = (row.submission as Partial<ChamberSubmission> | null)?.file_id;
  const own = typeof row.file_id === "string" ? row.file_id.trim() : "";
  return own || (typeof recorded === "string" && recorded.trim() ? recorded : null);
};

// A write that failed with an error may still have landed. Remember what it sent, so the row it
// left behind (one version on) is recognised later instead of being taken for another tab's save.
// Several can be pending: after repeated errors any one of them may be the one that landed.
/**
 * The certification as the server will hold it once `data` and `extra` are saved over `row`: saving different answers
 * (extra answers included) over a certified row withdraws it.
 */
function certificationAfterSaving(row: ServerRow, data: ChamberData, extra: ExtraAnswers): CertificationState {
  const fromServer = certificationFromRow(row.status, row.submission);
  return fromServer.status === "certified" && (!sameJson(asStored(data), row.chamber_data) || !sameJson(asStored(extra), row.extra_answers ?? {}))
    ? { status: "stale", submission: fromServer.submission }
    : fromServer;
}

interface Unconfirmed {
  version: number;
  writes: { stored: unknown; matches: (row: ServerRow) => boolean }[];
}
const MAX_UNCONFIRMED_WRITES = 5;
const MAX_SAVE_AGAIN = 4;

type Reconciled =
  | { kind: "own"; row: ServerRow }
  // Not the write just sent, but an earlier one whose response was lost: the newer edits still need sending.
  | { kind: "earlier"; row: ServerRow }
  | { kind: "conflict"; row: ServerRow }
  | { kind: "missing" }
  | { kind: "expired" }
  | { kind: "unreadable"; error: unknown }
  | { kind: "unchanged" };

/**
 * Resumes `requestedSessionId` when it belongs to the signed-in user. Without one, resumes their
 * latest intake that isn't submitted yet, and only starts a fresh session when there is none (saying so
 * first when their latest one has expired). Only the id present on first render is used, until someone
 * else signs in in this tab: then that person's latest intake is opened.
 */
export function useChamberSession(requestedSessionId?: string | null): UseChamberSessionReturn {
  const { user, session } = useAuth();
  // Depend on the id, not the object: token refreshes hand out a new User object.
  const userId = user?.id;
  const [sessionId, setSessionId] = useState<string | null>(null);
  // The File ID the database assigned to this intake, once it has one.
  const [fileId, setFileId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [resumeFailed, setResumeFailed] = useState(false);
  // Working an intake the firm started, as the broker (D-1751): whether, and as whom (the member's user id, which names them on every entry).
  const [brokerEntry, setBrokerEntry] = useState(false);
  const brokerRef = useRef<string | null>(null);
  const [shared, setShared] = useState(false);
  const sharedRef = useRef(false);
  const [remoteUpdate, setRemoteUpdate] = useState<RemoteUpdate | null>(null);
  const [clashes, setClashes] = useState<readonly string[]>(NO_CLASHES);
  // The saved intake what is on screen was last level with: what a merge compares both sides with (D-2675).
  const baseRef = useRef<IntakeContent | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [initRun, setInitRun] = useState(0);
  const [chamberData, setChamberDataRaw] = useState<ChamberData>(EMPTY_CHAMBER_DATA);
  const [provenance, setProvenanceRaw] = useState<ProvenanceMap>({});
  const [messages, setMessages] = useState<ChatMessage[]>(() => [openingMessage()]);
  const [certification, setCertification] = useState<CertificationState>(NO_CERTIFICATION);
  const [chosenPeo, setChosenPeoRaw] = useState<string | null>(null);
  const [extraAnswers, setExtraAnswersRaw] = useState<ExtraAnswers>(NO_EXTRA_ANSWERS);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [invalidField, setInvalidField] = useState<string | null>(null);
  const [expired, setExpired] = useState<{ at: string | null } | null>(null);
  const [backupOffer, setBackupOffer] = useState<BackupOffer | null>(null);
  const [restoredThrough, setRestoredThrough] = useState<string | null>(null);
  // The fields an advisor verified, each with the answer it covers (as loaded). Kept with the intake they belong
  // to, so another intake on screen never shows them. See readVerified and forgetChangedVerifications.
  const [verified, setVerified] = useState<{ sessionId: string; answers: Record<string, string> } | null>(null);
  // The read still on its way (a later read replaces it, which is what supersedes it): the answers it was started
  // against and the fields that have differed from them since, for good, even if the old answer was written back.
  const pendingVerifiedRead = useRef<{ loaded: ChamberData; changed: Set<string> } | null>(null);
  // Changes whenever the conversation on screen is replaced by a blank one (start over, another person
  // signing in), so a reply or a voice line meant for the old conversation is never added to the new one.
  const [conversationEpoch, setConversationEpoch] = useState(0);
  // The kept answers on offer. While the prospect hasn't decided, the copy in storage is left alone.
  const backupRef = useRef<IntakeBackup | null>(null);
  const userIdRef = useRef(userId);
  // Who the intake on screen belongs to, so a different sign-in starts from a clean slate.
  const loadedForRef = useRef<string | undefined>(undefined);
  const certificationRef = useRef(certification);
  useEffect(() => { certificationRef.current = certification; }, [certification]);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef(false);
  // Every write to the row (autosave, submit) runs one after another, so each starts from the version
  // the one before it returned.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  // True from the moment a write is sent until its outcome is settled, including the read-back after
  // a write that matched no row. The unload request can't know which version such a write leaves.
  const savingRef = useRef(false);
  // True after a write failed without a clear answer (see unconfirmedRef), until a write settles it.
  const outcomeUnknownRef = useRef(false);
  // Why the last save failed for a reason worth retrying: a certification that couldn't save first reports it.
  const lastSaveFailureRef = useRef<unknown>(null);
  const unconfirmedRef = useRef<Unconfirmed | null>(null);
  // The version of the saved row this tab last saw. Every write is conditional on it.
  const versionRef = useRef<number | null>(null);
  // Why saving has stopped until the prospect acts. Mirrors saveStatus so a new edit can't undo it.
  const blockRef = useRef<Block | null>(null);
  // The row as another tab saved it, while the prospect decides what to do about the conflict.
  const conflictRef = useRef<ServerRow | null>(null);
  const flushRef = useRef<() => Promise<boolean>>(async () => true);
  const mountedRef = useRef(true);
  const accessTokenRef = useRef<string | null>(null);
  useEffect(() => { accessTokenRef.current = session?.access_token ?? null; }, [session]);
  const dataRef = useRef(chamberData);
  const provenanceRef = useRef(provenance);
  const messagesRef = useRef(messages);
  const chosenPeoRef = useRef(chosenPeo);
  const extraAnswersRef = useRef(extraAnswers);
  const sessionIdRef = useRef(sessionId);
  const requestedIdRef = useRef(requestedSessionId ?? null);
  // Set by startNew (and by a retry after the intake couldn't be created): create, never resume.
  const forceNewRef = useRef(false);
  // Until the intake row exists nothing can be saved; this says whether creating it failed.
  const createFailedRef = useRef(false);
  // No row is created until the prospect starts (A-1): this creates it, for the intake now on screen, and is
  // null while an intake is open or being looked for. Set by the load effect, which owns cancelling it.
  const createRef = useRef<(() => Promise<void>) | null>(null);
  const creatingRef = useRef<Promise<string | null> | null>(null);
  const ensureIntake = useCallback((): Promise<string | null> => {
    if (sessionIdRef.current) return Promise.resolve(sessionIdRef.current);
    if (creatingRef.current) return creatingRef.current;
    const create = createRef.current;
    if (!create) return Promise.resolve(null);
    const creating = create()
      .then(() => sessionIdRef.current)
      .finally(() => { if (creatingRef.current === creating) creatingRef.current = null; });
    creatingRef.current = creating;
    return creating;
  }, []);

  // Keep refs fresh
  useEffect(() => { dataRef.current = chamberData; }, [chamberData]);
  useEffect(() => { provenanceRef.current = provenance; }, [provenance]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { sessionIdRef.current = sessionId; }, [sessionId]);
  useEffect(() => { pruneBackups(); }, []);

  // Keep what the server hasn't confirmed in this browser, so a failed save survives a reload or a crash.
  // Nothing is written while an older copy is on offer: the prospect hasn't decided about it yet.
  const backupNow = useCallback(() => {
    const sid = sessionIdRef.current;
    const uid = userIdRef.current;
    if (!sid || !uid || !dirtyRef.current || backupRef.current) return;
    writeBackup({
      userId: uid,
      sessionId: sid,
      baseVersion: versionRef.current,
      chamber_data: dataRef.current as unknown as Record<string, unknown>,
      field_provenance: provenanceRef.current as unknown as Record<string, unknown>,
      transcript: messagesRef.current,
      extra_answers: extraAnswersRef.current as unknown as Record<string, unknown>,
    });
  }, []);
  useEffect(() => { backupNow(); }, [chamberData, provenance, messages, extraAnswers, backupNow]);

  // Removes the browser's copy once what it holds is on the server, or this tab chose to drop it. Every tab
  // of the same intake shares the copy, so one holding other answers belongs to another tab and stays.
  const forgetBackup = useCallback((sid: string, held: { chamber_data: unknown; field_provenance: unknown; transcript: unknown; extra_answers: unknown }) => {
    const uid = userIdRef.current;
    if (!uid || backupRef.current) return;
    const stored = readBackup(uid, sid);
    if (stored
        && sameJson(stored.chamber_data, withoutCensus(asStored(held.chamber_data)))
        && sameJson(stored.field_provenance, asStored(held.field_provenance))
        && sameJson(stored.transcript, asStored(held.transcript))
        && (stored.extra_answers === undefined || sameJson(stored.extra_answers, asStored(held.extra_answers)))) {
      clearBackup(uid, sid);
    }
  }, []);

  // What this tab has on screen, in the shape forgetBackup compares.
  const onScreen = useCallback(() => ({ chamber_data: dataRef.current, field_provenance: provenanceRef.current, transcript: messagesRef.current, extra_answers: extraAnswersRef.current }), []);
  const report = useCallback((status: SaveStatus) => {
    if (mountedRef.current) setSaveStatus(status);
  }, []);

  const stopTimer = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = queueRef.current.then(task);
    queueRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const clearBlock = useCallback(() => {
    blockRef.current = null;
    conflictRef.current = null;
    setInvalidField(null);
    setClashes(NO_CLASHES);
  }, []);

  // The version is known again (a write succeeded or was refused, or a row was loaded), so no earlier
  // write can still be waiting to show up.
  const settleOutcome = useCallback(() => {
    unconfirmedRef.current = null;
    outcomeUnknownRef.current = false;
  }, []);

  const rememberUnconfirmed = useCallback((version: number, stored: unknown, matches: (row: ServerRow) => boolean) => {
    const current = unconfirmedRef.current?.version === version ? unconfirmedRef.current : { version, writes: [] };
    if (!current.writes.some((write) => sameJson(write.stored, stored))) {
      const writes = [...current.writes, { stored, matches }];
      // Once the first write may have landed, every later one at that version is refused, so a long outage
      // only adds writes that did not land. Keep the first for good and drop the oldest of the rest.
      current.writes = writes.length > MAX_UNCONFIRMED_WRITES ? [writes[0], ...writes.slice(-(MAX_UNCONFIRMED_WRITES - 1))] : writes;
    }
    unconfirmedRef.current = current;
  }, []);

  // An advisor's verification covers the answer the advisor saw, and the server resets it when that answer changes
  // (chamber_sessions_reset_changed_reviews) and doesn't restore it when the old answer is written back. So a
  // verified field is dropped the first time its answer on screen differs from the one it covers, for good until
  // the next read; and the set is read again whenever a row is loaded (opening the intake, Load latest, Discard),
  // which is also what brings back a verification the server still holds after a local edit is discarded.
  const forgetChangedVerifications = useCallback((next: ChamberData) => {
    const pending = pendingVerifiedRead.current;
    if (pending) {
      const now = next as unknown as Record<string, unknown>;
      const loaded = pending.loaded as unknown as Record<string, unknown>;
      for (const field of Object.keys(next)) {
        // Most answers are the very value that was loaded, so only the others are compared by content.
        if (now[field] !== loaded[field] && answerOf(next, field) !== answerOf(pending.loaded, field)) pending.changed.add(field);
      }
    }
    setVerified((current) => {
      if (!current) return current;
      const kept = Object.entries(current.answers).filter(([field, answer]) => answerOf(next, field) === answer);
      return kept.length === Object.keys(current.answers).length ? current : { ...current, answers: Object.fromEntries(kept) };
    });
  }, []);

  // Keeping the prospect's answers over a row another tab saved: a verification survives only where that row still
  // holds the answer on screen. Where the other tab changed it, the server reset the review, and writing the same
  // answer back doesn't restore it.
  const keepVerificationsThatStillHold = useCallback((saved: unknown) => {
    setVerified((current) => {
      if (!current) return current;
      const onScreen = dataRef.current as unknown as Record<string, unknown>;
      const kept = Object.entries(current.answers).filter(([field]) => sameJson(storedAnswer(saved, field), onScreen[field]));
      return kept.length === Object.keys(current.answers).length ? current : { ...current, answers: Object.fromEntries(kept) };
    });
  }, []);

  const readVerified = useCallback((id: string, loaded: ChamberData, stored: unknown) => {
    const pending = { loaded, changed: new Set<string>() };
    pendingVerifiedRead.current = pending;
    void readVerifiedFields(id).then((fields) => {
      if (pendingVerifiedRead.current !== pending) return; // a later read supersedes this one
      pendingVerifiedRead.current = null;
      if (fields === null) return; // couldn't be read: keep what is known rather than show nothing as verified
      const covered = [...fields].filter((field) =>
        // The saved answer must be the loaded one: the first save writes the cleaned form of an older row (a roster
        // without ids, a headcount saved as text, one keyed `employees`), and the server resets that review.
        sameJson(storedAnswer(stored, field), (loaded as unknown as Record<string, unknown>)[field])
        // And nothing may have changed it while the read was on its way, even if it was changed back: the server
        // reset that review at the first change.
        && !pending.changed.has(field));
      setVerified({ sessionId: id, answers: Object.fromEntries(covered.map((field) => [field, answerOf(loaded, field)])) });
    });
  }, []);

  // Shows a loaded row exactly as the server has it. Never put the raw row in state: loading
  // rebuilds the answers in a stable key order, which the signature check depends on.
  const applyRow = useCallback((row: ServerRow) => {
    // Checked against the intake schema as it comes in. Rows saved by earlier versions stay editable (the
    // sanitiser below still loads them), so a mismatch is reported, by path only, rather than refused.
    const issues = validateChamberData(row.chamber_data);
    if (issues.length > 0) {
      console.warn(`Saved answers don't match intake schema v${INTAKE_SCHEMA_VERSION}; loading what is valid:`, issues.map((issue) => `${issue.path} ${issue.reason}`));
    }
    const loadedData = parseChamberData(row.chamber_data);
    const loadedMessages = dedupeGreetings(parseTranscript(row.transcript));
    dataRef.current = loadedData;
    setChamberDataRaw(loadedData);
    forgetChangedVerifications(loadedData);
    readVerified(row.id, loadedData, row.chamber_data);
    const loadedProvenance = parseProvenance(row.field_provenance);
    provenanceRef.current = loadedProvenance;
    setProvenanceRaw(loadedProvenance);
    if (loadedMessages.length > 0) {
      messagesRef.current = loadedMessages;
      setMessages(loadedMessages);
    }
    const loadedPeo = cleanPeoName(row.chosen_peo);
    chosenPeoRef.current = loadedPeo;
    setChosenPeoRaw(loadedPeo);
    const loadedExtra = parseExtraAnswers(row.extra_answers);
    extraAnswersRef.current = loadedExtra;
    setExtraAnswersRaw(loadedExtra);
    let loadedCertification = certificationFromRow(row.status, row.submission);
    // Rows certified under looser rules can hold answers the sanitiser now changes. Saving them back would
    // make the database withdraw the certification, so show it as withdrawn rather than as certified.
    if (loadedCertification.status === "certified" && (!sameJson(loadedData, row.chamber_data) || !sameJson(loadedExtra, row.extra_answers ?? {}))) {
      loadedCertification = { status: "stale", submission: loadedCertification.submission };
    }
    certificationRef.current = loadedCertification;
    setCertification(loadedCertification);
    versionRef.current = typeof row.data_version === "number" ? row.data_version : null;
    baseRef.current = { data: loadedData, provenance: loadedProvenance, messages: loadedMessages, chosenPeo: loadedPeo, extraAnswers: loadedExtra };
    sharedRef.current = Boolean(row.started_by);
    setShared(sharedRef.current);
    settleOutcome();
    sessionIdRef.current = row.id;
    setSessionId(row.id);
    setFileId(fileIdOf(row));
  }, [forgetChangedVerifications, readVerified, settleOutcome]);

  const adoptVersion = useCallback((sid: string, version: unknown) => {
    if (sessionIdRef.current === sid) versionRef.current = typeof version === "number" ? version : null;
    settleOutcome();
  }, [settleOutcome]);

  // Nothing was saved and retrying may help: keep the changes and try again shortly.
  const failTransient = useCallback((reason: unknown) => {
    dirtyRef.current = true;
    outcomeUnknownRef.current = true;
    clearBlock();
    lastSaveFailureRef.current = reason;
    // One line, never a bare object (QA F2).
    console.error(`Failed to save session: ${errorDetail(reason)}`);
    report("failed");
    // Retry later so a transient failure isn't lost when no further edits arrive.
    if (mountedRef.current && !saveTimerRef.current) {
      saveTimerRef.current = setTimeout(() => void flushRef.current(), SAVE_RETRY_MS);
    }
  }, [clearBlock, report]);

  // The server refused an answer. Retrying the same payload would fail the same way, so wait for an edit.
  const markInvalid = useCallback((error: { message?: string; details?: string | null }) => {
    dirtyRef.current = true;
    settleOutcome();
    conflictRef.current = null;
    blockRef.current = "invalid";
    const path = error.details ?? /Invalid [a-z]+ data at ([^:]+):/.exec(error.message ?? "")?.[1];
    console.error(`Failed to save session: the server refused an answer: ${errorDetail(error)}`);
    if (mountedRef.current) setInvalidField(describeInvalidPath(path));
    report("invalid");
  }, [report, settleOutcome]);

  const markConflict = useCallback((row: ServerRow) => {
    dirtyRef.current = true;
    settleOutcome();
    stopTimer();
    blockRef.current = "conflict";
    conflictRef.current = row;
    console.error("Failed to save session: it was changed elsewhere", { savedVersion: row.data_version });
    report("conflict");
  }, [report, settleOutcome, stopTimer]);

  // What this tab has on screen, whole.
  const contentOnScreen = useCallback((): IntakeContent => ({
    data: dataRef.current,
    provenance: provenanceRef.current,
    messages: messagesRef.current,
    chosenPeo: chosenPeoRef.current,
    extraAnswers: extraAnswersRef.current,
  }), []);

  // Tells the person what somebody else just changed on their screen.
  const announce = useCallback((fields: FieldKey[], saved: ProvenanceMap) => {
    if (fields.length === 0 || !mountedRef.current) return;
    const fromFirm = fields.every((field) => saved[field]?.source.kind === "broker_entry");
    const iAmFirm = brokerRef.current !== null;
    setRemoteUpdate({ by: fromFirm === iAmFirm ? "same_side" : fromFirm ? "broker" : "client", fields });
  }, []);

  // Brings a newer saved row of a shared intake onto the screen, keeping what was changed here and isn't saved yet (D-2675). False, changing nothing, when somebody has to choose:
  // both sides of a clash are on the same side of the intake, or it was certified or closed while there were changes here.
  const mergeRow = useCallback((row: ServerRow, prefer?: "mine" | "theirs"): boolean => {
    const base = baseRef.current;
    if (!sharedRef.current || !base) return false;
    const theirs = contentOf(row);
    const screen = dataRef.current;
    if (!dirtyRef.current) {
      const fields = (Object.keys(FIELD_LABELS) as FieldKey[]).filter((field) => !sameJson(asStored(theirs.data[field] ?? null), asStored(screen[field] ?? null)));
      applyRow(row);
      announce(fields, theirs.provenance);
      return true;
    }
    if (row.status !== "in_progress") return false;
    const merged = mergeIntake({ base, mine: contentOnScreen(), theirs, asBroker: brokerRef.current !== null, prefer });
    if (merged.clashes.length > 0 && !prefer) {
      setClashes(merged.clashes);
      return false;
    }
    dataRef.current = merged.data;
    setChamberDataRaw(merged.data);
    provenanceRef.current = merged.provenance;
    setProvenanceRaw(merged.provenance);
    messagesRef.current = merged.messages;
    setMessages(merged.messages);
    chosenPeoRef.current = merged.chosenPeo;
    setChosenPeoRaw(merged.chosenPeo);
    extraAnswersRef.current = merged.extraAnswers;
    setExtraAnswersRaw(merged.extraAnswers);
    keepVerificationsThatStillHold(row.chamber_data);
    const kept = certificationAfterSaving(row, merged.data, merged.extraAnswers);
    certificationRef.current = kept;
    setCertification(kept);
    baseRef.current = theirs;
    versionRef.current = row.data_version;
    settleOutcome();
    announce(merged.changed, theirs.provenance);
    return true;
  }, [announce, applyRow, contentOnScreen, keepVerificationsThatStillHold, settleOutcome]);

  const markExpired = useCallback(() => {
    dirtyRef.current = true;
    settleOutcome();
    stopTimer();
    blockRef.current = "expired";
    conflictRef.current = null;
    console.error("Failed to save session: the intake has expired");
    report("expired");
  }, [report, settleOutcome, stopTimer]);

  const markMissing = useCallback(() => {
    dirtyRef.current = true;
    settleOutcome();
    stopTimer();
    blockRef.current = "missing";
    conflictRef.current = null;
    console.error("Failed to save session: the intake no longer exists");
    report("missing");
  }, [report, settleOutcome, stopTimer]);

  // A write matched no row. That can mean another tab saved first, but also that our own write landed
  // and its response was lost, or that the row is gone. The row as it stands tells which.
  const reconcile = useCallback(async (
    sid: string,
    sentVersion: number,
    isOwnWrite: (row: ServerRow) => boolean,
  ): Promise<Reconciled> => {
    const { data: row, error } = await supabase
      .from("chamber_sessions")
      .select(ROW_COLUMNS)
      .eq("id", sid)
      .maybeSingle();
    if (error) return { kind: "unreadable", error };
    if (!row) return { kind: "missing" };
    // Closed by the expiry job (which also moved the version on): not another tab's save.
    if (row.status === "expired") return { kind: "expired" };
    if (row.data_version === sentVersion) return { kind: "unchanged" };
    if (isOwnWrite(row)) return { kind: "own", row };
    // An earlier write that errored may have landed after all, leaving the row one version on. Any edits
    // typed since went out with this write, at the old version, so they still have to be sent.
    const unconfirmed = unconfirmedRef.current;
    if (unconfirmed && row.data_version === unconfirmed.version + 1 && unconfirmed.writes.some((write) => write.matches(row))) {
      return { kind: "earlier", row };
    }
    return { kind: "conflict", row };
  }, []);

  // One write of the pending changes. Resolves "again" when an earlier write turned out to have landed:
  // the row is now at the version it left, and the changes made since still have to go out.
  const saveOnce = useCallback(async (): Promise<boolean | "again"> => {
    const sid = sessionIdRef.current;
    if (!sid) {
      // The intake row is still being created (its creation saves what's pending), or creating it failed.
      if (!dirtyRef.current || !createFailedRef.current) return true;
      report("failed");
      return false;
    }
    if (!dirtyRef.current) return true;
    // Saving over someone else's changes, or into an intake that is gone or closed, needs the prospect's say-so.
    if (stopsSaving(blockRef.current)) return false;
    const version = versionRef.current;
    if (version === null) {
      // Never guess: without a version a save could overwrite newer changes.
      console.error("Failed to save session: the saved version of this intake is unknown");
      report("failed");
      return false;
    }
    dirtyRef.current = false;
    if (!blockRef.current) report("saving");
    const sent = {
      chamber_data: dataRef.current,
      field_provenance: provenanceRef.current,
      transcript: messagesRef.current,
      chosen_peo: chosenPeoRef.current,
      extra_answers: extraAnswersRef.current,
    };
    const sentContent = contentOnScreen();
    let result;
    try {
      result = await supabase
        .from("chamber_sessions")
        .update({
          chamber_data: sent.chamber_data as unknown as Json,
          field_provenance: sent.field_provenance as unknown as Json,
          transcript: sent.transcript as unknown as Json,
          chosen_peo: sent.chosen_peo,
          extra_answers: sent.extra_answers as unknown as Json,
        })
        .eq("id", sid)
        .eq("data_version", version)
        .select("id, data_version");
    } catch (error) {
      result = { data: null, error };
    }
    const { data, error } = result as { data: { data_version: number }[] | null; error: (Error & { code?: string; details?: string | null }) | null };
    // An update that matched no row (stale version, or the row is gone) reports no error, so only a
    // returned row counts as saved.
    if (!error && data && data.length > 0) {
      adoptVersion(sid, data[0].data_version);
      baseRef.current = sentContent;
      clearBlock();
      if (!dirtyRef.current) forgetBackup(sid, sent);
      if (mountedRef.current) setSaveStatus(dirtyRef.current ? "saving" : "saved");
      return true;
    }
    if (error?.code === INVALID_DATA_CODE) {
      markInvalid(error);
      return false;
    }
    if (error?.code === CLOSED_INTAKE_CODE) {
      if (error.details === "expired") markExpired();
      else markMissing();
      return false;
    }
    const stored = asStored(sent) as typeof sent;
    const isOwnWrite = matchesSave(stored);
    if (error) {
      // The request may have reached the server even though its response never reached us.
      rememberUnconfirmed(version, stored, isOwnWrite);
      failTransient(error);
      return false;
    }
    const outcome = await reconcile(sid, version, isOwnWrite);
    switch (outcome.kind) {
      case "own":
        // Our write did land; only its response was lost. Take the version, keep what is on screen.
        adoptVersion(sid, outcome.row.data_version);
        baseRef.current = sentContent;
        clearBlock();
        if (!dirtyRef.current) forgetBackup(sid, sent);
        if (mountedRef.current) setSaveStatus(dirtyRef.current ? "saving" : "saved");
        return true;
      case "earlier": {
        adoptVersion(sid, outcome.row.data_version);
        baseRef.current = contentOf(outcome.row);
        clearBlock();
        // The earlier write may have been a certification whose response was lost; show what the server holds
        // once the newer answers land on top of it.
        const kept = certificationAfterSaving(outcome.row, dataRef.current, extraAnswersRef.current);
        certificationRef.current = kept;
        setCertification(kept);
        dirtyRef.current = true;
        return "again";
      }
      case "conflict":
        dirtyRef.current = true;
        if (mergeRow(outcome.row)) {
          clearBlock();
          return "again";
        }
        markConflict(outcome.row);
        return false;
      case "missing":
        markMissing();
        return false;
      case "expired":
        markExpired();
        return false;
      case "unreadable":
        failTransient(outcome.error);
        return false;
      default:
        failTransient("no row was updated");
        return false;
    }
  }, [adoptVersion, clearBlock, contentOnScreen, failTransient, forgetBackup, markConflict, markExpired, markInvalid, markMissing, mergeRow, reconcile, rememberUnconfirmed, report]);

  // Writes pending changes now. Must run inside the write queue. Resolves true once everything
  // captured so far is saved.
  const saveNow = useCallback(async (): Promise<boolean> => {
    savingRef.current = true;
    try {
      let outcome = await saveOnce();
      // Somebody typing along on a shared intake can save again before the merged answers do.
      for (let tries = 0; outcome === "again" && tries < MAX_SAVE_AGAIN; tries += 1) outcome = await saveOnce();
      if (outcome === "again") failTransient("the intake kept changing");
      return outcome === true;
    } finally {
      savingRef.current = false;
    }
  }, [failTransient, saveOnce]);

  // Writes pending changes immediately. Safe to call when nothing is pending.
  // Resolves true once everything captured so far is saved.
  const flush = useCallback((): Promise<boolean> => {
    stopTimer();
    return enqueue(saveNow);
  }, [enqueue, saveNow, stopTimer]);
  useEffect(() => { flushRef.current = flush; }, [flush]);

  // Debounced save. The prospect's first change creates the intake (its creation saves what's pending).
  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    if (!sessionIdRef.current) void ensureIntake();
    // A conflict, a refused answer or a vanished or closed intake stays on screen until the prospect deals with it.
    if (!blockRef.current) setSaveStatus("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    // Nothing is sent while in conflict, or once the intake is gone or closed.
    saveTimerRef.current = stopsSaving(blockRef.current) ? null : setTimeout(flush, sharedRef.current ? SHARED_SAVE_DELAY_MS : SAVE_DELAY_MS);
  }, [ensureIntake, flush]);

  // On a shared intake, what the other side saved is brought in while it is open (D-2675). Asked for rather than pushed: the row security that says who may read an intake goes by the firm's address
  // the request comes from, which a pushed change doesn't carry. The version alone is asked for, and the intake only when it moved on. In the write queue, so it never crosses a save.
  useEffect(() => {
    if (!shared || !sessionId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // While a choice is waiting, or a write's outcome is unknown, the version here isn't one to compare with.
    const settled = () => !stopped && sessionIdRef.current === sessionId && !blockRef.current && !outcomeUnknownRef.current;
    const look = async () => {
      if (!settled()) return;
      const { data: now } = await supabase.from("chamber_sessions").select("data_version").eq("id", sessionId).maybeSingle();
      if (!now || !settled() || now.data_version === versionRef.current) return;
      const { data: row } = await supabase.from("chamber_sessions").select(ROW_COLUMNS).eq("id", sessionId).maybeSingle();
      if (!row || !settled() || row.status === "expired") return;
      if (!mergeRow(row)) markConflict(row);
    };
    const next = () => {
      if (timer) clearTimeout(timer);
      if (!stopped) timer = setTimeout(run, SHARED_POLL_MS);
    };
    const run = () => {
      if (document.visibilityState === "hidden") return; // coming back into view starts it again
      // A look that failed (a moment offline) is no more than one missed: the next one follows.
      void enqueue(look).catch((error: unknown) => console.warn(`Couldn't check for changes: ${errorDetail(error)}`)).finally(next);
    };
    const onVisible = () => { if (document.visibilityState === "visible") run(); };
    document.addEventListener("visibilitychange", onVisible);
    next();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [shared, sessionId, enqueue, markConflict, mergeRow]);

  // Don't lose the last few seconds of edits when leaving the page.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const sid = sessionIdRef.current;
      if (!dirtyRef.current) return;
      if (!sid) {
        // The intake doesn't exist yet (it is being created, or creating it failed): what was typed is nowhere but here, not even in this browser's copy, which is kept by
        // intake. Ask before it is lost.
        e.preventDefault();
        e.returnValue = "";
        return;
      }
      stopTimer();
      // A normal request can be cancelled as the page unloads; a keepalive one is
      // allowed to finish, so send the pending changes straight to PostgREST.
      const body = JSON.stringify({
        chamber_data: dataRef.current,
        field_provenance: provenanceRef.current,
        transcript: messagesRef.current,
        chosen_peo: chosenPeoRef.current,
        extra_answers: extraAnswersRef.current,
      });
      const token = accessTokenRef.current;
      const version = versionRef.current;
      // The response can't be read, so a request that can't win would silently lose the edits: ask the
      // prospect instead. That is a conflict, a refused answer, an unknown version, and any moment the
      // version is in doubt: a save still out (it may move the version on, and `v + 1` could just as well
      // be another tab's save) or a write that failed after possibly landing.
      if (token && version !== null && !blockRef.current && !savingRef.current && !outcomeUnknownRef.current
        && new Blob([body]).size <= KEEPALIVE_MAX_BYTES) {
        dirtyRef.current = false;
        fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/chamber_sessions?id=eq.${encodeURIComponent(sid)}&data_version=eq.${version}`, {
          method: "PATCH",
          keepalive: true,
          headers: {
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Prefer: "return=minimal",
          },
          body,
        }).catch(() => {});
        return;
      }
      // Not possible to send safely: start a normal save and ask the browser to
      // confirm leaving, which gives that save time to finish.
      void flush();
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.removeEventListener("beforeunload", onBeforeUnload);
      void flush();
    };
  }, [flush, stopTimer]);

  // A blank intake on screen: no answers, a fresh greeting, nothing certified.
  const blankIntake = useCallback(() => {
    dataRef.current = EMPTY_CHAMBER_DATA;
    setChamberDataRaw(EMPTY_CHAMBER_DATA);
    provenanceRef.current = {};
    setProvenanceRaw({});
    const opening = [openingMessage()];
    messagesRef.current = opening;
    setMessages(opening);
    certificationRef.current = NO_CERTIFICATION;
    setCertification(NO_CERTIFICATION);
    chosenPeoRef.current = null;
    setChosenPeoRaw(null);
    extraAnswersRef.current = NO_EXTRA_ANSWERS;
    setExtraAnswersRaw(NO_EXTRA_ANSWERS);
    baseRef.current = null;
    sharedRef.current = false;
    setShared(false);
    setRemoteUpdate(null);
    setConversationEpoch((n) => n + 1);
  }, []);

  // After an intake is loaded: offers this browser's copy of answers that never reached the server, unless
  // the server already holds exactly them (the save sent as the page closed landed after all).
  const offerBackup = useCallback((row: ServerRow) => {
    const uid = userIdRef.current;
    if (!uid) return;
    const backup = readBackup(uid, row.id);
    if (!backup) return;
    const shown = {
      chamber_data: withoutCensus(asStored(dataRef.current)),
      field_provenance: asStored(provenanceRef.current),
      transcript: asStored(messagesRef.current),
    };
    if (sameJson(backup.chamber_data, shown.chamber_data)
        && sameJson(backup.field_provenance, shown.field_provenance)
        && sameJson(backup.transcript, shown.transcript)
        && (backup.extra_answers === undefined || sameJson(backup.extra_answers, asStored(extraAnswersRef.current)))) {
      clearBackup(uid, row.id);
      return;
    }
    backupRef.current = backup;
    setBackupOffer({ savedAt: backup.savedAt, savedElsewhereSince: backup.baseVersion !== row.data_version });
  }, []);

  // Resume or create a session
  useEffect(() => {
    userIdRef.current = userId;
    if (!userId) { setIsLoading(false); return; }
    // Someone else signed in in this tab (a guest getting back to their own intake with an emailed code).
    // Nothing on screen is theirs: start from a clean slate. A link they were sent here with still counts,
    // unless it named the intake the last person had open.
    if (loadedForRef.current !== undefined && loadedForRef.current !== userId) {
      stopTimer();
      dirtyRef.current = false;
      clearBlock();
      settleOutcome();
      if (sessionIdRef.current) requestedIdRef.current = null;
      sessionIdRef.current = null;
      versionRef.current = null;
      forceNewRef.current = false;
      createFailedRef.current = false;
      creatingRef.current = null;
      backupRef.current = null;
      setSessionId(null);
      setFileId(null);
      setBackupOffer(null);
      setExpired(null);
      setRestoredThrough(null);
      setResumeFailed(false);
      setLoadFailed(false);
      setSaveStatus("idle");
      setIsLoading(true);
      blankIntake();
    }
    loadedForRef.current = userId;
    let cancelled = false;

    const resume = async (id: string): Promise<"opened" | "expired" | "unavailable"> => {
      // RLS never returns an archived or revoked intake, but it does return other people's to an advisor
      // (decision D16), so ownership is checked here: an advisor following a prospect's link must not get
      // the prospect's intake as an editable draft, with a copy of it backed up in this browser.
      const { data, error } = await supabase
        .from("chamber_sessions")
        .select(ROW_COLUMNS)
        .eq("id", id)
        .maybeSingle();
      if (error) console.error("Failed to load session:", error);
      if (!data) return "unavailable";
      // The one intake that isn't the caller's own that opens here is one their firm started, when the database says they may enter answers there (D-1751).
      if (data.user_id !== userId) {
        if (!data.started_by) return "unavailable";
        const may = await supabase.rpc("broker_may_enter_intake", { p_intake_id: id });
        if (may.error || may.data !== true) return "unavailable";
        brokerRef.current = userId;
        setBrokerEntry(true);
      } else {
        brokerRef.current = null;
        setBrokerEntry(false);
      }
      if (data.status === "expired") {
        // Nothing of it is shown: the prospect is told it expired and can start again.
        setExpired({ at: data.expires_at ?? null });
        return "expired";
      }
      applyRow(data);
      const loaded = messagesRef.current;
      setRestoredThrough(loaded.some((m) => m.sender === "user") ? loaded[loaded.length - 1].id : null);
      offerBackup(data);
      return "opened";
    };

    const create = async () => {
      // What the new row holds: the prospect's first change is already in it.
      const sent = { data: dataRef.current, provenance: provenanceRef.current, messages: messagesRef.current, peo: chosenPeoRef.current, extra: extraAnswersRef.current };
      const { data: newSession, error } = await supabase
        .from("chamber_sessions")
        .insert({
          user_id: userId,
          chamber_data: sent.data as unknown as Json,
          field_provenance: sent.provenance as unknown as Json,
          transcript: sent.messages as unknown as Json,
          chosen_peo: sent.peo,
          extra_answers: sent.extra as unknown as Json,
          // The link the visitor arrived by, if it carried a referral code or campaign tags. Set only here: the
          // database keeps it fixed from now on.
          ...intakeSourceColumns(recalledSource()),
        })
        .select("id, data_version, file_id")
        .single();

      if (error?.code === OPEN_DRAFT_CODE && error.details && !cancelled) {
        // Another tab started this person's intake first. Offer it, as when another tab saved first: load it,
        // or keep what is on screen by saving it there.
        const { data: open } = await supabase.from("chamber_sessions").select(ROW_COLUMNS).eq("id", error.details).maybeSingle();
        if (cancelled) return;
        if (open && open.status === "in_progress") {
          createFailedRef.current = false;
          sessionIdRef.current = open.id;
          versionRef.current = typeof open.data_version === "number" ? open.data_version : null;
          setSessionId(open.id);
          setFileId(fileIdOf(open));
          markConflict(open);
          return;
        }
      }
      if (error || !newSession) {
        console.error("Failed to create session:", error);
        createFailedRef.current = true;
        // Nothing the prospect enters can be saved until the intake exists: say so, and offer Retry.
        if (!cancelled) setSaveStatus("failed");
      } else if (!cancelled) {
        createFailedRef.current = false;
        sessionIdRef.current = newSession.id;
        versionRef.current = typeof newSession.data_version === "number" ? newSession.data_version : null;
        setSessionId(newSession.id);
        setFileId(typeof newSession.file_id === "string" ? newSession.file_id : null);
        // Anything captured while the row was being created still needs saving; what it was created with doesn't.
        const changedSince = dataRef.current !== sent.data || provenanceRef.current !== sent.provenance
          || messagesRef.current !== sent.messages || chosenPeoRef.current !== sent.peo || extraAnswersRef.current !== sent.extra;
        if (dirtyRef.current && changedSince) {
          scheduleSave();
        } else {
          dirtyRef.current = false;
          stopTimer();
          setSaveStatus((s) => (s === "idle" ? s : "saved"));
        }
      }
    };

    // The prospect's own intake in one of `statuses` they were last active in. Advisors can read every
    // intake, so only the prospect's own count here.
    const latest = async (statuses: string[]): Promise<{ ok: true; id: string | null; status: string | null } | { ok: false }> => {
      const { data, error } = await supabase
        .from("chamber_sessions")
        .select("id, status")
        .eq("user_id", userId)
        .in("status", statuses)
        .order("last_activity_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) {
        console.error("Failed to look up an open session:", error);
        return { ok: false };
      }
      return { ok: true, id: data?.id ?? null, status: data?.status ?? null };
    };

    const init = async () => {
      const requested = requestedIdRef.current;
      const forceNew = forceNewRef.current;
      forceNewRef.current = false;
      let outcome = requested ? await resume(requested) : "unavailable";
      if (cancelled) return;
      if (outcome === "expired") {
        setIsLoading(false);
        return;
      }
      if (requested && outcome !== "opened") {
        // Don't quietly swap in a blank session: the caller decides what the prospect sees.
        setResumeFailed(true);
        setIsLoading(false);
        return;
      }
      if (outcome !== "opened" && !forceNew) {
        // A returning prospect picks up their latest unfinished intake instead of starting over.
        const open = await latest(["in_progress"]);
        if (cancelled) return;
        if (open.ok && open.id) {
          outcome = await resume(open.id);
          if (cancelled) return;
        }
        // Couldn't check, or found it but couldn't open it. A new intake would become the latest one
        // and hide the prospect's answers from every later visit, so offer to try again instead.
        if (!open.ok || (open.id && outcome !== "opened")) {
          setLoadFailed(true);
          setIsLoading(false);
          return;
        }
        if (!open.id) {
          // Nothing open. When what they last worked on has since expired, say so rather than greet them
          // with a blank intake. (Not finding out is no reason to stop: a new intake hides nothing.)
          const last = await latest(["expired", "submitted"]);
          if (cancelled) return;
          if (last.ok && last.id && last.status === "expired") {
            outcome = await resume(last.id);
            if (cancelled) return;
            if (outcome === "expired") {
              setIsLoading(false);
              return;
            }
          }
        }
      }
      if (outcome !== "opened") {
        // Nothing is created until the prospect starts: their first message, answer, choice or upload
        // creates it (ensureIntake). Answers already on screen (a retry after creating failed) create it now.
        createRef.current = create;
        if (dirtyRef.current) {
          setIsLoading(false);
          await ensureIntake();
        }
      }
      if (!cancelled) setIsLoading(false);
    };

    createRef.current = null;
    init();
    return () => {
      cancelled = true;
      if (createRef.current === create) createRef.current = null;
    };
  }, [userId, scheduleSave, applyRow, initRun, blankIntake, clearBlock, offerBackup, settleOutcome, stopTimer, markConflict, ensureIntake]);

  const startNew = useCallback(() => {
    requestedIdRef.current = null;
    forceNewRef.current = true;
    // A new row starts with its own version, and the old one's trouble doesn't follow it.
    clearBlock();
    settleOutcome();
    versionRef.current = null;
    sessionIdRef.current = null;
    creatingRef.current = null;
    baseRef.current = null;
    sharedRef.current = false;
    setShared(false);
    setRemoteUpdate(null);
    // Nothing is on screen for the old intake any more, and the new one doesn't exist until the prospect starts.
    setSessionId(null);
    setFileId(null);
    backupRef.current = null;
    setBackupOffer(null);
    setExpired(null);
    setRestoredThrough(null);
    setResumeFailed(false);
    setLoadFailed(false);
    setIsLoading(true);
    setInitRun((n) => n + 1);
  }, [clearBlock, settleOutcome]);

  const startOver = useCallback(async (): Promise<boolean> => {
    stopTimer();
    const sid = sessionIdRef.current;
    if (sid) {
      // After any save already on its way, so it can't land on the archived row.
      const archived = await enqueue(async () => {
        try {
          const { error } = await supabase.rpc("archive_chamber_session", { p_session_id: sid });
          if (error && error.code !== NOT_FOUND_CODE) {
            console.error("Failed to archive the intake:", error);
            return false;
          }
          return true;
        } catch (error) {
          console.error("Failed to archive the intake:", error);
          return false;
        }
      });
      if (!archived) {
        // The prospect keeps this intake: send the edit whose save was held back for the archive.
        if (dirtyRef.current && !saveTimerRef.current) scheduleSave();
        return false;
      }
      const uid = userIdRef.current;
      if (uid) clearBackup(uid, sid);
    }
    // The prospect chose to leave this intake behind, unsaved changes included.
    dirtyRef.current = false;
    blankIntake();
    startNew();
    return true;
  }, [blankIntake, enqueue, scheduleSave, startNew, stopTimer]);

  const discardBackup = useCallback(() => {
    const backup = backupRef.current;
    backupRef.current = null;
    setBackupOffer(null);
    if (backup) clearBackup(backup.userId, backup.sessionId);
    // Edits made while the old copy was on offer weren't kept (see backupNow): keep them now.
    backupNow();
  }, [backupNow]);

  const retryLoad = useCallback(() => {
    setLoadFailed(false);
    setIsLoading(true);
    setInitRun((n) => n + 1);
  }, []);

  const retrySave = useCallback(() => {
    if (sessionIdRef.current) {
      void flush();
    } else if (createFailedRef.current) {
      // Create the intake again from what's on screen, rather than resuming an older one over it.
      forceNewRef.current = true;
      setSaveStatus("saving");
      setInitRun((n) => n + 1);
    }
  }, [flush]);

  const loadLatest = useCallback(() => {
    const row = conflictRef.current;
    if (!row) return;
    stopTimer();
    // On a shared intake only what both changed is given up: the rest of what was typed here is still to be saved.
    if (clashes.length > 0 && mergeRow(row, "theirs")) {
      clearBlock();
      report("saving");
      void flush();
      return;
    }
    dirtyRef.current = false;
    clearBlock();
    const dropped = onScreen();
    applyRow(row);
    forgetBackup(row.id, dropped);
    report("saved");
  }, [applyRow, clashes, clearBlock, flush, forgetBackup, mergeRow, onScreen, report, stopTimer]);

  const keepMine = useCallback(() => {
    const row = conflictRef.current;
    if (!row) return;
    // On a shared intake, what the other side changed besides is kept with it.
    if (clashes.length > 0 && mergeRow(row, "mine")) {
      clearBlock();
      report("saving");
      void flush();
      return;
    }
    // Save over what the other tab saved. If it has moved on again meanwhile, this conflicts again.
    versionRef.current = row.data_version;
    keepVerificationsThatStillHold(row.chamber_data);
    settleOutcome();
    // The other tab may have withdrawn the certification, and saving different answers over a certified row
    // withdraws it too, so show what the server will hold once this save lands.
    const kept = certificationAfterSaving(row, dataRef.current, extraAnswersRef.current);
    certificationRef.current = kept;
    setCertification(kept);
    clearBlock();
    dirtyRef.current = true;
    report("saving");
    void flush();
  }, [clashes, clearBlock, flush, keepVerificationsThatStillHold, mergeRow, report, settleOutcome]);

  const discardChanges = useCallback(() => {
    stopTimer();
    void enqueue(async () => {
      const sid = sessionIdRef.current;
      if (!sid) return;
      const { data, error } = await supabase
        .from("chamber_sessions")
        .select(ROW_COLUMNS)
        .eq("id", sid)
        .maybeSingle();
      if (error) {
        console.error("Failed to reload session:", error);
        return;
      }
      if (!data) {
        markMissing();
        return;
      }
      if (data.status === "expired") {
        markExpired();
        return;
      }
      dirtyRef.current = false;
      clearBlock();
      const dropped = onScreen();
      applyRow(data);
      forgetBackup(sid, dropped);
      report("saved");
    });
  }, [applyRow, clearBlock, enqueue, forgetBackup, markExpired, markMissing, onScreen, report, stopTimer]);

  // Certification covers the answers as they were signed. The database withdraws it the
  // moment the saved answers differ; mirror that here so the prospect sees it right away.
  const withdrawIfChanged = useCallback((prev: ChamberData, next: ChamberData) => {
    const current = certificationRef.current;
    if (current.status === "certified" && JSON.stringify(next) !== JSON.stringify(prev)) {
      const stale: CertificationState = { status: "stale", submission: current.submission };
      certificationRef.current = stale;
      setCertification(stale);
    }
  }, []);

  const setChamberData = useCallback((updater: ChamberData | ((prev: ChamberData) => ChamberData)) => {
    const prev = dataRef.current;
    const next = typeof updater === "function" ? updater(prev) : updater;
    dataRef.current = next;
    setChamberDataRaw(next);
    forgetChangedVerifications(next);
    withdrawIfChanged(prev, next);
    scheduleSave();
  }, [forgetChangedVerifications, scheduleSave, withdrawIfChanged]);

  const updateIntake = useCallback((updater: (prev: IntakeState) => IntakeState) => {
    // Read and write through the refs so data and provenance never come from different renders.
    const prev = dataRef.current;
    const before = { data: prev, provenance: provenanceRef.current };
    let next = updater(before);
    // The firm's member works the chamber as the broker: what they enter is marked as theirs, as the database will keep it (D-1751).
    if (brokerRef.current) next = markBrokerEntries(before, next, brokerRef.current);
    dataRef.current = next.data;
    provenanceRef.current = next.provenance;
    setChamberDataRaw(next.data);
    setProvenanceRaw(next.provenance);
    forgetChangedVerifications(next.data);
    withdrawIfChanged(prev, next.data);
    scheduleSave();
  }, [forgetChangedVerifications, scheduleSave, withdrawIfChanged]);

  const choosePeo = useCallback((name: string | null) => {
    const next = cleanPeoName(name);
    if (next === chosenPeoRef.current) return;
    // Not an answer: the certification stands. The Reckoning asks for a new one when the PEO differs.
    chosenPeoRef.current = next;
    setChosenPeoRaw(next);
    scheduleSave();
  }, [scheduleSave]);

  const updateExtraAnswers = useCallback((updater: (prev: ExtraAnswers) => ExtraAnswers) => {
    const prev = extraAnswersRef.current;
    const next = updater(prev);
    if (JSON.stringify(next) === JSON.stringify(prev)) return;
    extraAnswersRef.current = next;
    setExtraAnswersRaw(next);
    // An answer like any other: the certification no longer covers it (certify_extra_answers withdraws it too).
    const current = certificationRef.current;
    if (current.status === "certified") {
      const stale: CertificationState = { status: "stale", submission: current.submission };
      certificationRef.current = stale;
      setCertification(stale);
    }
    scheduleSave();
  }, [scheduleSave]);

  const restoreBackup = useCallback(() => {
    const backup = backupRef.current;
    backupRef.current = null;
    setBackupOffer(null);
    if (!backup) return;
    const kept = dedupeGreetings(parseTranscript(backup.transcript));
    if (kept.length > 0) {
      messagesRef.current = kept;
      setMessages(kept);
    }
    // Saved from the version on screen, like any edit. The census was never kept in the browser.
    updateIntake((prev) => ({
      data: parseChamberData({ ...backup.chamber_data, census: prev.data.census }),
      provenance: parseProvenance(backup.field_provenance),
    }));
    const extra = backup.extra_answers;
    if (extra) updateExtraAnswers(() => parseExtraAnswers(extra));
  }, [updateExtraAnswers, updateIntake]);

  const readIntake = useCallback(
    () => ({ data: dataRef.current, provenance: provenanceRef.current, messages: messagesRef.current }),
    [],
  );

  const addMessage = useCallback((msg: ChatMessage) => {
    // Lenore says hello once per intake. A voice session opens with her own greeting; it isn't kept twice.
    if (isGreeting(msg) && messagesRef.current.some(isGreeting)) return;
    // Through the ref, as the answers are, so a save (or the intake's creation) started right now holds it.
    const next = [...messagesRef.current, msg];
    messagesRef.current = next;
    setMessages(next);
    scheduleSave();
  }, [scheduleSave]);

  // Words for why saving stopped, when the prospect has to act before certifying can work.
  const blockedMessage = useCallback((): SubmitFailure | false => {
    switch (blockRef.current) {
      case "conflict": return { message: CONFLICT_MESSAGE };
      case "missing": return { message: MISSING_MESSAGE };
      case "expired": return { message: EXPIRED_MESSAGE };
      case "invalid": return { message: "Some of your answers couldn't be saved. Fix them, then certify again." };
      default: return false;
    }
  }, []);

  const submit = useCallback((submission: CertificationRequest, signedDataKey?: string) => {
    // The extra answers as they stand when the prospect certifies: the certification covers them as stored, so they
    // must still be these when it is sent.
    const signedExtraKey = JSON.stringify(extraAnswersRef.current);
    return enqueue(async (): Promise<boolean | SubmitFailure> => {
      const sid = sessionIdRef.current;
      if (!sid) return false;
      if (stopsSaving(blockRef.current)) return blockedMessage();
      lastSaveFailureRef.current = null;
      if (!(await saveNow())) {
        // A save the prospect has to act on says why; one that failed for a reason worth retrying gets an error code they
        // can quote, as any other unexplained failure does (QA F2), not the bare generic message.
        return blockedMessage() || unexplainedFailure(lastSaveFailureRef.current ?? "the save before certifying failed", sid);
      }
      // A token minted before the prospect verified their email (in another tab, say) is still a guest's, which the
      // database refuses: refresh it first. Still a guest's after that, they have to verify (QA F2).
      if ((await ensureSignerToken(supabase.auth)) === "guest") return { message: VERIFY_EMAIL_MESSAGE, verifyEmail: true };
      // Answers edited while the autosave was finishing were not what the prospect signed. Nor were extra answers that
      // changed since (Lenore's reply landing, say): the database would certify the older ones it holds, and the next
      // autosave would withdraw that while the page showed it certified.
      if (signedDataKey !== undefined && JSON.stringify(dataRef.current) !== signedDataKey) return false;
      if (JSON.stringify(extraAnswersRef.current) !== signedExtraKey) return false;
      const version = versionRef.current;
      if (version === null) {
        console.error("Failed to submit session: the saved version of this intake is unknown");
        return false;
      }
      const signedData = dataRef.current;
      // Sent without a File ID: the database assigns it (C-3.1). Once the certification lands, its stamped copy is
      // what the prospect sees.
      const sent: CertificationRequest = { ...submission, chamber_data: signedData, field_provenance: provenanceRef.current };
      let certifiedSubmission: ChamberSubmission | null = null;
      let assigned: string | null = null;
      const storedData = asStored(signedData);
      const isOwnSubmission = matchesSubmission(submission, storedData);
      savingRef.current = true;
      let outcome: Reconciled | null = null;
      let updated: { data_version: number; status: string; submission?: unknown; file_id?: string | null }[] | null = null;
      let error: (Error & { code?: string; details?: string | null }) | null = null;
      try {
        try {
          ({ data: updated, error } = await supabase
            .from("chamber_sessions")
            .update({
              status: "submitted",
              // Written alongside the certified copy so the two always agree, even when the saved row
              // predates fields that loading fills in (the database requires them to be identical).
              chamber_data: signedData as unknown as Json,
              submission: sent as unknown as Json,
            })
            .eq("id", sid)
            .eq("data_version", version)
            .select(CERTIFIED_COLUMNS) as unknown as { data: typeof updated; error: typeof error });
        } catch (thrown) {
          error = thrown as typeof error;
        }
        if (!error && (!updated || updated.length === 0)) {
          // Matched no row: someone else saved first, or our own submission landed and its response was lost.
          outcome = await reconcile(sid, version, isOwnSubmission);
        }
      } finally {
        savingRef.current = false;
      }
      if (!error && updated && updated.length > 0) {
        if (updated[0].status !== "submitted") {
          console.error("Failed to submit session: the server did not record it as submitted", updated[0].status);
          return false;
        }
        adoptVersion(sid, updated[0].data_version);
        // The database stamps the File ID, the version and the documents onto the submission: show its copy.
        const stamped = certificationFromRow(updated[0].status, updated[0].submission);
        if (stamped.status === "certified") certifiedSubmission = stamped.submission;
        assigned = fileIdOf({ file_id: updated[0].file_id ?? null, submission: (updated[0].submission ?? null) as Json | null });
        if (assigned && mountedRef.current) setFileId(assigned);
      } else if (error?.code === INVALID_DATA_CODE) {
        markInvalid(error);
        return blockedMessage();
      } else if (error?.code === CLOSED_INTAKE_CODE) {
        if (error.details === "expired") markExpired();
        else markMissing();
        return blockedMessage();
      } else if (error?.code === NOT_READY_CODE) {
        // A definite refusal: nothing changed, and saving goes on as before.
        const missing = describeRequiredKeys(error.details);
        return { message: `Add ${missing.length > 0 ? missing.join(", ").toLowerCase() : "the required answers"} on the Review tab, then certify.` };
      } else if (error?.code === CONFLICTING_CODE) {
        // As definite as a missing answer: nothing changed.
        const conflicting = describeRequiredKeys(error.details);
        return { message: `Choose one answer for ${conflicting.length > 0 ? conflicting.join(", ").toLowerCase() : "each answer given twice"} on the Review tab, then certify.` };
      } else if (isGuestCertificationRefusal(error)) {
        // As definite: nothing changed. The database still calls this sign-in a guest's, even after the refresh above.
        return { message: VERIFY_EMAIL_MESSAGE, verifyEmail: true };
      } else if (error) {
        // It may have landed anyway; a later write has to be able to tell.
        rememberUnconfirmed(version, { submitted: submission, chamber_data: storedData }, isOwnSubmission);
        outcomeUnknownRef.current = true;
        return unexplainedFailure(error, sid);
      } else if (outcome?.kind === "own" || outcome?.kind === "earlier") {
        adoptVersion(sid, outcome.row.data_version);
        // The certification on record, as the database stamped it: for a lost response, that is the one to show.
        const recorded = certificationFromRow(outcome.row.status, outcome.row.submission);
        if (outcome.kind === "earlier" && recorded.status !== "certified") return false; // not a certification: certifying again, from the new version, works
        if (recorded.status === "certified") certifiedSubmission = recorded.submission;
        assigned = fileIdOf(outcome.row);
        if (assigned && mountedRef.current) setFileId(assigned);
      } else if (outcome?.kind === "conflict") {
        if (mergeRow(outcome.row)) {
          // What was signed isn't what the intake holds now: it is on screen to read before signing again.
          return { message: SHARED_CHANGE_MESSAGE };
        }
        markConflict(outcome.row);
        return blockedMessage();
      } else if (outcome?.kind === "missing") {
        markMissing();
        return blockedMessage();
      } else if (outcome?.kind === "expired") {
        markExpired();
        return blockedMessage();
      } else {
        outcomeUnknownRef.current = true;
        return unexplainedFailure(outcome?.kind === "unreadable" ? outcome.error : "no row was updated", sid);
      }
      const certified: CertificationState = { status: "certified", submission: certifiedSubmission ?? { ...sent, file_id: assigned ?? "" } };
      certificationRef.current = certified;
      setCertification(certified);
      // The notifications were queued with the submission; this just sends them promptly.
      dispatchOutbox();
      return true;
    });
  }, [adoptVersion, blockedMessage, enqueue, markConflict, markExpired, markInvalid, markMissing, mergeRow, reconcile, rememberUnconfirmed, saveNow]);

  // The fields an advisor verified whose answer is still the one they saw.
  const verifiedFields = useMemo(
    () => (verified && verified.sessionId === sessionId ? new Set(Object.keys(verified.answers)) : NO_VERIFIED_FIELDS),
    [verified, sessionId],
  );

  return {
    sessionId,
    fileId: sessionId ? fileId : null,
    resumeFailed,
    brokerEntry,
    shared,
    remoteUpdate,
    clashes,
    startNew,
    loadFailed,
    retryLoad,
    expired,
    startOver,
    backupOffer,
    restoreBackup,
    discardBackup,
    restoredThrough,
    conversationEpoch,
    chamberData,
    provenance,
    verifiedFields,
    messages,
    isLoading,
    setChamberData,
    updateIntake,
    addMessage,
    readIntake,
    setMessages,
    submit,
    certification,
    chosenPeo,
    choosePeo,
    extraAnswers,
    updateExtraAnswers,
    saveStatus,
    retrySave,
    saveAll: flush,
    ensureIntake,
    loadLatest,
    keepMine,
    discardChanges,
    invalidField,
  };
}
