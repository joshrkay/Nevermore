import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { PanelFailed, RefreshFailed } from "@/components/workspace/states";
import { ACTIVITY_FILTERS_SHOWN } from "@/data/accountPage";
import type { AccountFile, ActivityFilter, AccountListTab, AccountPage, AccountTabRows, TabRows } from "@/lib/accountPageApi";
import { AccountFiles } from "./AccountFiles";
import { AddContactButton, ContactsEmpty, NewOpportunityButton, OpportunitiesEmpty } from "./ActivityEntry";
import { activityColumns, contactColumns, EMPTY_WORDS, opportunityColumns, quoteColumns, TAB_LABELS } from "./accountColumns";
import { EmptyLine, ListPanel, ListRowsLoading, Rows } from "./accountLists";
import { useAccountTabQuery } from "./useAccountQueries";

/** Pages (of fifty) the Contacts tab loads by itself looking for the contact named in the address. */
const MAX_PAGES_FOR_A_CONTACT = 10;

/** The button over a tab's list: Add contact over Contacts (CRM-A2.2), New opportunity over Opportunities (CRM-A2.3). */
const tabAction = (tab: AccountListTab | "files") => (tab === "contacts" ? <AddContactButton /> : tab === "opportunities" ? <NewOpportunityButton /> : undefined);

const NOUNS = { contacts: "the contacts", opportunities: "the opportunities", quotes: "the quotes", activity: "the activity", files: "the files" } as const;

/**
 * One tab's whole list, asked for when the tab is opened: the rows the Overview shows five of, as many as the tab holds, fifty at a time. It fails on its own:
 * that list says so, with its own "Try again", and the rest of the page is untouched. A refresh that fails over rows leaves the rows and says they may be old.
 * `contactId` puts one contact in view (a contact's page is CRM-C1.1's; its name opens this tab until then).
 */
export function AccountTabPanel({ firmId, accountId, tab, page, contactId }: {
  firmId: string;
  accountId: string;
  tab: AccountListTab | "files";
  page: AccountPage;
  contactId: string | null;
}) {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const { query, data } = useAccountTabQuery(firmId, accountId, tab, filter);
  const heading = TAB_LABELS[tab];
  const id = `account-${tab}-heading`;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const location = useLocation();
  // "See all" opened this tab from the Overview: focus goes to the heading, where the person was sent.
  useEffect(() => {
    if ((location.state as { focusHeading?: boolean } | null)?.focusHeading) headingRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the tab opens
  }, []);

  // A contact named in the address that is further down the list than what is loaded: load the next page, and the next, until it is in view. Not after a
  // failed page, which would ask for the same one again for ever.
  const loadedContacts = tab === "contacts" && data ? (data.rows as AccountTabRows["contacts"][]) : null;
  const notLoaded = contactId !== null && loadedContacts !== null && !loadedContacts.some((c) => c.id === contactId);
  // By itself it loads at most ten pages (500 rows): a contact that is not on the account must not make it read the whole list. The person can go on with Show more.
  const pagesLoaded = query.data?.pages.length ?? 0;
  const keepLooking = notLoaded && query.hasNextPage && pagesLoaded < MAX_PAGES_FOR_A_CONTACT;
  useEffect(() => {
    if (keepLooking && !query.isFetching && !query.isError) void query.fetchNextPage();
  }, [keepLooking, query]);
  const contactNote = !notLoaded || query.isFetching || query.isError ? null
    : !query.hasNextPage ? "That contact isn't on this account."
    : pagesLoaded >= MAX_PAGES_FOR_A_CONTACT ? "That contact isn't in the first 500 here."
    : null;

  // The filter stays while a filter is on its way, so the person can choose another.
  const filters = tab === "activity" && (
        <div role="group" aria-label="Show" className="mb-3 flex gap-2">
          {ACTIVITY_FILTERS_SHOWN.map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={filter === k.id}
              onClick={() => setFilter(k.id)}
              className={`min-h-9 rounded-full border px-3 text-sm ${filter === k.id ? "border-primary bg-primary/10 font-medium" : "border-border text-muted-foreground hover:bg-muted"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
  );

  if (!data) {
    return (
      <ListPanel id={id} heading={heading} headingRef={headingRef} seeAll={tabAction(tab)}>
        {filters}
        {query.isError ? (
          <PanelFailed what={NOUNS[tab]} error={query.error as Error} onRetry={() => void query.refetch()} />
        ) : query.isPending ? (
          <ListRowsLoading />
        ) : (
          <EmptyLine>This account isn't available.</EmptyLine>
        )}
      </ListPanel>
    );
  }

  return (
    <ListPanel id={id} heading={heading} count={data.count} headingRef={headingRef} seeAll={tabAction(tab)}>
      <RefreshFailed what={NOUNS[tab]} failed={query.isError} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      {filters}
      {contactNote && <p role="status" className="mb-3 text-sm text-muted-foreground">{contactNote}</p>}
      {tabBody(tab, data, contactId, emptyWords(tab, page, filter))}
      {query.hasNextPage && (
        <div className="mt-3 flex items-center gap-3 text-sm text-muted-foreground">
          <span>Showing {data.rows.length} of {data.count}.</span>
          <button type="button" onClick={() => void query.fetchNextPage()} disabled={query.isFetching} className="min-h-9 text-primary underline underline-offset-2 disabled:opacity-50">
            Show more
          </button>
        </div>
      )}
    </ListPanel>
  );
}

const EMPTY_FILTERED: Record<Exclude<ActivityFilter, "all">, string> = {
  calls: "No calls yet.", notes: "No notes yet.", tasks: "No tasks yet.", changes: "No changes yet.",
};

function emptyWords(tab: AccountListTab | "files", page: AccountPage, filter: ActivityFilter): string {
  if (tab === "activity" && filter !== "all") return EMPTY_FILTERED[filter];
  if (tab === "quotes") return page.tabs.opportunities.count > 0 ? EMPTY_WORDS.quotesNoneSent : EMPTY_WORDS.quotes;
  return EMPTY_WORDS[tab];
}

/** The tab's rows as its own table, or the tab's one line when it has none (after the Activity filter, too). */
function tabBody(tab: AccountListTab | "files", data: TabRows<unknown>, contactId: string | null, empty: string) {
  if (data.rows.length === 0) return tab === "contacts" ? <ContactsEmpty words={empty} /> : tab === "opportunities" ? <OpportunitiesEmpty words={empty} /> : <EmptyLine>{empty}</EmptyLine>;
  switch (tab) {
    case "activity":
      return <Rows caption="The account's activity" columns={activityColumns} rows={(data as TabRows<AccountTabRows["activity"]>).rows} rowKey={(r) => r.entryKey} />;
    case "contacts":
      return <Rows caption="The account's contacts" columns={contactColumns} rows={(data as TabRows<AccountTabRows["contacts"]>).rows} rowKey={(r) => r.id} highlight={contactId} />;
    case "opportunities":
      return <Rows caption="The account's opportunities" columns={opportunityColumns} rows={(data as TabRows<AccountTabRows["opportunities"]>).rows} rowKey={(r) => r.id} />;
    case "quotes":
      return <Rows caption="The account's quotes" columns={quoteColumns} rows={(data as TabRows<AccountTabRows["quotes"]>).rows} rowKey={(r) => String(r.id)} />;
    default:
      return <AccountFiles files={(data as TabRows<AccountFile>).rows} />;
  }
}
