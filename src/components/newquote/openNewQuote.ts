import type { Location, NavigateFunction } from "react-router-dom";
import { NEW_QUOTE_PATH } from "@/components/workspace/menu";

/**
 * Opens New quote at an opportunity, over the page the agent is on (CRM-Q2.1, D-1709): step 1 is done, so it opens where that opportunity is (step 2 for one with no
 * intake), and Save and close returns to the page beneath. The ways in that run after a save (#242: Convert and start a quote, Save and start the quote, an
 * account's Start a quote) use this; a link that is only a door uses `<Link state={{ backgroundLocation }}>` (StartTheQuote).
 */
export const openNewQuoteAt = (navigate: NavigateFunction, opportunityId: string, over: Location): void => {
  navigate(`${NEW_QUOTE_PATH}/${opportunityId}`, { state: { backgroundLocation: over } });
};
