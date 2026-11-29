"use client";

import {useEffect, useRef, type MutableRefObject} from "react";
import {M05_LEAVE_PROMPT} from "./M05TaskLinks";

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

export function useUnsavedNavigation({dirty, pending, lang}: EditorNavigation) {
  const current = useRef({dirty, lang});
  current.current = {dirty, lang};

  useEffect(() => {
    let approvedUnload = false;
    let reset: number | undefined;
    const navigation = (window as Window & {navigation?: EventTarget}).navigation;

    function mayLeave() {
      return !pending.current && (!current.current.dirty || window.confirm(M05_LEAVE_PROMPT[current.current.lang]));
    }

    function sameRoute(target: URL) {
      return target.origin === location.origin && target.pathname === location.pathname && target.search === location.search;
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
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!anchor || anchor.hasAttribute("download") || (anchor.target && anchor.target.toLowerCase() !== "_self")) return;
      let target: URL;
      try { target = new URL(anchor.href, location.href); } catch { return; }
      if (target.protocol !== "http:" && target.protocol !== "https:") return;
      if (sameRoute(target) && (anchor.getAttribute("href")?.startsWith("#") || target.hash !== location.hash)) return;

      if (!mayLeave()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      // A confirmed native link can also fire beforeunload during the same activation.
      if (current.current.dirty) {
        approvedUnload = true;
        window.clearTimeout(reset);
        reset = window.setTimeout(() => { approvedUnload = false; }, 0);
      }
    }

    function traverse(event: HistoryNavigationEvent) {
      if (event.defaultPrevented || !event.cancelable || event.navigationType !== "traverse") return;
      const destination = event.destination;
      if (!destination?.sameDocument || !destination.url || sameRoute(new URL(destination.url))) return;
      if (!mayLeave()) event.preventDefault();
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
