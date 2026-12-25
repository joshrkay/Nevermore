import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

/** The class of the grey-and-blue look (D-41, src/index.css). It goes on the page's root element, so dialogs, sheets and messages take the same look. */
export const WORKSPACE_THEME_CLASS = "theme-workspace";

// The public site and its legal pages, and the pages a PEO or carrier opens: these keep the first palette.
const PUBLIC_PAGES: ReadonlySet<string> = new Set(["/", "/brokers", "/peos", "/standard", "/privacy", "/terms", "/f", "/portal"]);
const isPublic = (pathname: string) => {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return PUBLIC_PAGES.has(path) || path.startsWith("/b/");
};

/** Gives every page of the app one look, the client's as much as the firm's (D-2676). Draws nothing. */
export const AppLook = () => {
  const { pathname } = useLocation();
  const inApp = !isPublic(pathname);
  useLayoutEffect(() => {
    document.documentElement.classList.toggle(WORKSPACE_THEME_CLASS, inApp);
    return () => document.documentElement.classList.remove(WORKSPACE_THEME_CLASS);
  }, [inApp]);
  return null;
};
