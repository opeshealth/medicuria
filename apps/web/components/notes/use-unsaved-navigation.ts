"use client";
/** Asks before a page with unsaved text is left, also by the browser's back button. */

import {useEffect, useRef, type MutableRefObject} from "react";
import {M05_LEAVE_PROMPT} from "./M05TaskLinks";
import {fullAddress,linkAddress} from "../../lib/patient-context/plain-address.ts";
import {confirmAccessible} from "../dashboards/kit";

type EditorNavigation = {
  dirty: boolean;
  pending: MutableRefObject<boolean>;
  lang: "en" | "fr";
};

// Some supported browsers expose the Navigation API before it appears in our TypeScript DOM library.
type HistoryNavigationEvent = Event & {
  navigationType?: string;
  destination?: {sameDocument: boolean; url: string | null};
};

/**
 * Stops links, reload and the back button while text is unsaved, and asks once. A link whose question was answered with yes is let through without
 * asking again.
 */
export function useUnsavedNavigation({dirty, pending, lang}: EditorNavigation) {
  const current = useRef({dirty, lang});
  current.current = {dirty, lang};

  useEffect(() => {
    let approvedUnload = false;
    let approvedAnchor: HTMLAnchorElement | null = null;
    let reset: number | undefined;
    const navigation = (window as Window & {navigation?: EventTarget}).navigation;

    function sameRoute(target: URL) {
      return target.origin === location.origin && target.pathname === fullAddress().pathname && target.search === fullAddress().search;
    }

    function beforeUnload(event: BeforeUnloadEvent) {
      if (approvedUnload) {
        approvedUnload = false;
        return;
      }
      if (current.current.dirty || pending.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    }

    function click(event: MouseEvent) {
      if (approvedAnchor && event.target === approvedAnchor) return;
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!anchor || anchor.hasAttribute("download") || (anchor.target && anchor.target.toLowerCase() !== "_self")) return;
      let target: URL;
      try { target = linkAddress(anchor); } catch { return; }
      if (target.protocol !== "http:" && target.protocol !== "https:") return;
      if (sameRoute(target) && (anchor.getAttribute("href")?.startsWith("#") || target.hash !== location.hash)) return;

      if (pending.current) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (current.current.dirty) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const href = anchor.href;
        void confirmAccessible(M05_LEAVE_PROMPT[current.current.lang], current.current.lang).then((ok) => {
          if (!ok) return;
          approvedUnload = true;
          window.clearTimeout(reset);
          reset = window.setTimeout(() => { approvedUnload = false; }, 1000);
          // The link itself is followed, inside the app: the chosen patient is handed on in memory, and a full page load would forget it.
          if (anchor.isConnected && anchor.href === href) {
            approvedAnchor = anchor;
            anchor.dataset.leaveApproved = "1";
            try { anchor.click(); } finally { approvedAnchor = null; delete anchor.dataset.leaveApproved; }
          } else window.location.assign(href);
        });
      }
    }

    function traverse(event: HistoryNavigationEvent) {
      if (event.defaultPrevented || !event.cancelable || event.navigationType !== "traverse") return;
      const destination = event.destination;
      if (!destination?.sameDocument || !destination.url || sameRoute(new URL(destination.url))) return;
      if (pending.current || current.current.dirty) {
        event.preventDefault();
        if (current.current.dirty && !pending.current) {
          const url = destination.url;
          void confirmAccessible(M05_LEAVE_PROMPT[current.current.lang], current.current.lang).then((ok) => {
            if (!ok) return;
            approvedUnload = true;
            window.location.assign(url);
          });
        }
      }
    }

    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      window.clearTimeout(reset);
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
      navigation?.removeEventListener("navigate", traverse);
    };
  }, [pending]);
}
