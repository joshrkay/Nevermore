// The bundle link a send to a PEO joins (M-2.1, M-2.2): issued from the same plan as that PEO's download, for the quote request the send made, and
// carrying the certified answers as JSON. One way, shared by the one-PEO composer (SendToPeo) and the send to several PEOs (SendToSeveralPeos).
import { certifiedAnswersDocument } from "@/data/certifiedAnswersDocument";
import { planBundle, type BundleSource } from "@/data/submissionBundle";
import { issueBundleLink, supabaseBundleLinkDeps } from "@/lib/bundleLink";
import { packetFirm } from "@/lib/packetFirm";

/** The issueLink a send takes, for one PEO's advisor bundle (its `source`) of the intake `sessionId`, whose firm the packet names. */
export const peoLinkIssuer = (sessionId: string, source: BundleSource) => async (quoteRequestId: number): Promise<{ id: number; token: string }> => {
  const answers = certifiedAnswersDocument({ data: source.intake.data, provenance: source.intake.provenance, submission: source.submission, fileId: source.fileId });
  const [deps, firm] = await Promise.all([supabaseBundleLinkDeps(), packetFirm(sessionId)]);
  const issued = await issueBundleLink({ quoteRequestId, plan: planBundle(source), answers }, { ...deps, firm });
  return { id: issued.id, token: issued.token };
};
