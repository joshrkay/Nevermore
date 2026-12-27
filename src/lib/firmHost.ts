import { SITE_DOMAIN } from "@/data/site";

/**
 * The firm a host names, or null for no firm (story CRM-P1.3a, D-17). A firm address is `<address>.<the site's domain>`;
 * for local development and the end-to-end tests `<address>.localhost` is read the same way. The bare domain, `www`
 * and any other host (an IP, a preview deployment) name no firm and keep today's behaviour.
 *
 * Anything in front of the domain that is more than one label (`a.b`) is returned whole: it matches no firm, so the
 * page says not found rather than quietly serving the bare domain's screens.
 *
 * This only picks what the screen shows. The database decides who may read what (D-18).
 */
export function firmAddressFromHost(hostname: string, siteDomain: string = SITE_DOMAIN): string | null {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  for (const base of [siteDomain.toLowerCase(), "localhost"]) {
    const suffix = `.${base}`;
    if (!host.endsWith(suffix)) continue;
    const prefix = host.slice(0, -suffix.length);
    return prefix === "" || prefix === "www" ? null : prefix;
  }
  return null;
}

/**
 * The address a firm's name suggests: lower case, accents dropped, every run of other characters one hyphen, no hyphen at either end, at most 40 characters
 * (the database's limit). Only a suggestion for the sign-up page; the database still applies every rule to what is sent (reserved words, taken addresses).
 */
export function addressFromName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** The host a firm is reached at: `<address>.<the site's domain>`. The address is read as the database reads one (lower case, no surrounding spaces). */
export function firmHostname(address: string, siteDomain: string = SITE_DOMAIN): string {
  return `${address.trim().toLowerCase()}.${siteDomain}`;
}

/** Where a firm is reached: `https://<address>.<the site's domain>`. */
export function firmUrl(address: string, siteDomain: string = SITE_DOMAIN): string {
  return `https://${firmHostname(address, siteDomain)}`;
}

/** The path that starts an intake: the Chamber, behind the intake agreement (src/App.tsx). */
export const START_INTAKE_PATH = "/start";

/** The client portal: an employer's own home, with their intakes, what is next and their quotes (D-2673). */
export const CLIENT_HOME_PATH = "/client";

/**
 * The address that starts an intake for a firm, "Get a quote" on its public page (P-2.1, D-1746): the intake's start at the firm's own address. The browser
 * names that address on every request, and the database files the intake in the firm that holds it (20261123110000_firm_link.sql).
 */
export function getAQuoteUrl(address: string, siteDomain: string = SITE_DOMAIN): string {
  return `${firmUrl(address, siteDomain)}${START_INTAKE_PATH}`;
}

/**
 * Where a firm is reached from the page the person is on: on `localhost` (local development and the end-to-end tests) the
 * firm's `<address>.localhost`, with this page's scheme and port; anywhere else the firm's address on the site's domain.
 */
export function firmUrlFrom(
  address: string,
  here: { protocol: string; hostname: string; port: string } = window.location,
  siteDomain: string = SITE_DOMAIN,
): string {
  const host = here.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost")) {
    return `${here.protocol}//${address.trim().toLowerCase()}.localhost${here.port ? `:${here.port}` : ""}`;
  }
  return firmUrl(address, siteDomain);
}

/** Leaves this page for a firm's address (a new origin, with its own session), replacing this page in the history. */
export function openFirmAddress(url: string): void {
  window.location.replace(url);
}

/**
 * Where a path of the bare domain is reached from the page the person is on (the platform's own pages, such as the firms page, live
 * there and not at a firm's address): on `localhost` and `<address>.localhost` the `localhost` of this page's scheme and port; anywhere
 * else the site's domain.
 */
export function bareDomainUrlFrom(
  path: string,
  here: { protocol: string; hostname: string; port: string } = window.location,
  siteDomain: string = SITE_DOMAIN,
): string {
  const host = here.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost")) return `${here.protocol}//localhost${here.port ? `:${here.port}` : ""}${path}`;
  return `https://${siteDomain}${path}`;
}

/** Where the platform's firms page is: on the bare domain, never at a firm's address (story CRM-P2.4: where a support session starts and where it returns to). */
export const platformFirmsUrl = (): string => bareDomainUrlFrom("/advisor/firms");
