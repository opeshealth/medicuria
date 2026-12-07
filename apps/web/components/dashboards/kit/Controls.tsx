"use client";
import {useCallback,useEffect,useId,useRef,useState,type KeyboardEvent,type ReactNode} from "react";
import {AlertTriangle,CheckCircle2,ShieldAlert,User,X} from "lucide-react";
import styles from "./kit.module.css";

export type TabItem<K extends string = string> = {
 key: K;
 label: string;
 count?: number;
 urgent?: boolean;
};

/**
 * Accessible WAI-ARIA APG 1.2 tablist with roving tabindex and ArrowLeft/ArrowRight/Home/End keyboard navigation.
 * Pair with TabPanel using the same idPrefix so aria-controls and aria-labelledby match deterministically.
 */
export function TabList<K extends string>({
 tabs,
 active,
 onChange,
 label,
 idPrefix,
 className,
}: {
 tabs: readonly TabItem<K>[];
 active: K;
 onChange: (key: K) => void;
 label: string;
 idPrefix: string;
 className?: string;
}) {
 const refs = useRef<(HTMLButtonElement | null)[]>([]);
 const move = (index: number) => {
  const next = tabs[index];
  if (!next) return;
  onChange(next.key);
  refs.current[index]?.focus();
 };
 const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
  if (event.key === "ArrowRight") {
   event.preventDefault();
   move((index + 1) % tabs.length);
  } else if (event.key === "ArrowLeft") {
   event.preventDefault();
   move((index - 1 + tabs.length) % tabs.length);
  } else if (event.key === "Home") {
   event.preventDefault();
   move(0);
  } else if (event.key === "End") {
   event.preventDefault();
   move(tabs.length - 1);
  }
 };

 return (
  <div role="tablist" aria-label={label} className={className ? `${styles.tabs} ${className}` : styles.tabs}>
   {tabs.map((tab, index) => {
    const selected = tab.key === active;
    return (
     <button
      key={tab.key}
      ref={(el) => { refs.current[index] = el; }}
      type="button"
      role="tab"
      id={`${idPrefix}-tab-${tab.key}`}
      aria-selected={selected}
      aria-controls={`${idPrefix}-panel-${tab.key}`}
      tabIndex={selected ? 0 : -1}
      data-tab-key={tab.key}
      className={styles.tab}
      onClick={() => onChange(tab.key)}
      onKeyDown={(e) => onKeyDown(e, index)}
     >
      <span>{tab.label}</span>
      {tab.count !== undefined && (
       <span className={styles.tabCount} data-urgent={tab.urgent && tab.count > 0 ? "true" : undefined}>
        {tab.count}
       </span>
      )}
     </button>
    );
   })}
  </div>
 );
}

/** Accessible tabpanel paired with TabList via matching idPrefix and tabKey. */
export function TabPanel({
 idPrefix,
 tabKey,
 active,
 children,
 className,
}: {
 idPrefix: string;
 tabKey: string;
 active: boolean;
 children: ReactNode;
 className?: string;
}) {
 if (!active) return null;
 return (
  <div
   role="tabpanel"
   id={`${idPrefix}-panel-${tabKey}`}
   aria-labelledby={`${idPrefix}-tab-${tabKey}`}
   tabIndex={0}
   className={className ? `${styles.tabPanel} ${className}` : styles.tabPanel}
  >
   {children}
  </div>
 );
}

/**
 * Accessible native modal confirmation dialog replacing browser window.confirm() calls.
 * Supports Escape cancellation, backdrop click close, focus return, and destructive/primary tone.
 */
export function ConfirmDialog({
 open,
 title,
 message,
 confirmLabel,
 cancelLabel,
 tone = "primary",
 busy = false,
 lang = "en",
 onConfirm,
 onCancel,
}: {
 open: boolean;
 title: string;
 message: string;
 confirmLabel?: string;
 cancelLabel?: string;
 tone?: "primary" | "danger";
 busy?: boolean;
 lang?: "en" | "fr";
 onConfirm: () => void;
 onCancel: () => void;
}) {
 const ref = useRef<HTMLDialogElement>(null);
 const titleId = useId();
 const bodyId = useId();

 useEffect(() => {
  const el = ref.current;
  if (!el) return;
  if (open && !el.open) el.showModal();
  else if (!open && el.open) el.close();
 }, [open]);

 const defaultConfirm = lang === "fr" ? "Confirmer" : "Confirm";
 const defaultCancel = lang === "fr" ? "Annuler" : "Cancel";

 return (
  <dialog
   ref={ref}
   className={styles.dialog}
   aria-labelledby={titleId}
   aria-describedby={bodyId}
   onCancel={(e) => {
    e.preventDefault();
    if (!busy) onCancel();
   }}
   onClick={(e) => {
    if (e.target === ref.current && !busy) onCancel();
   }}
  >
   <div className={styles.dialogHead}>
    <h2 id={titleId}>{title}</h2>
    <button
     type="button"
     className={styles.dialogClose}
     aria-label={cancelLabel ?? defaultCancel}
     disabled={busy}
     onClick={onCancel}
    >
     <X size={20} aria-hidden="true" />
    </button>
   </div>
   <p id={bodyId} className={styles.dialogBody}>{message}</p>
   <div className={styles.dialogActions}>
    <button type="button" className={styles.dialogCancel} disabled={busy} onClick={onCancel}>
     {cancelLabel ?? defaultCancel}
    </button>
    <button
     type="button"
     className={styles.dialogConfirm}
     data-tone={tone}
     disabled={busy}
     onClick={onConfirm}
    >
     {confirmLabel ?? defaultConfirm}
    </button>
   </div>
  </dialog>
 );
}

export type AllergyState =
 | { status: "present"; summary: string }
 | { status: "none" }
 | { status: "unknown" };

/**
 * Persistent clinical patient safety banner for encounter, charting, and medication screens.
 * Displays patient identity, identifier, optional demographics/location, and allergy status with explicit text + icon.
 */
export function PatientBanner({
 name,
 identifier,
 demographics,
 location,
 allergy = { status: "unknown" },
 lang = "en",
 action,
}: {
 name: string;
 identifier?: string;
 demographics?: string;
 location?: string;
 allergy?: AllergyState;
 lang?: "en" | "fr";
 action?: ReactNode;
}) {
 const fr = lang === "fr";
 const allergyLabel =
  allergy.status === "present"
   ? `${fr ? "Allergies" : "Allergies"}: ${allergy.summary}`
   : allergy.status === "none"
    ? fr ? "Aucune allergie connue (vérifié)" : "No known allergies (verified)"
    : fr ? "Statut allergique non vérifié" : "Allergy status unverified";

 return (
  <aside
   className={styles.patientBanner}
   aria-label={fr ? "Identité du patient actif" : "Active patient identity"}
   data-allergy-status={allergy.status}
  >
   <div className={styles.patientIdentity}>
    <User size={20} aria-hidden="true" />
    <div>
     <strong className={styles.patientName}>{name}</strong>
     <div className={styles.patientMeta}>
      {identifier && <span>{fr ? "Dossier" : "ID"}: {identifier}</span>}
      {demographics && <span>{demographics}</span>}
      {location && <span>{location}</span>}
     </div>
    </div>
   </div>
   <div className={styles.allergyAlert} data-status={allergy.status} role="status">
    {allergy.status === "present" ? (
     <ShieldAlert size={18} aria-hidden="true" />
    ) : allergy.status === "none" ? (
     <CheckCircle2 size={18} aria-hidden="true" />
    ) : (
     <AlertTriangle size={18} aria-hidden="true" />
    )}
    <span>{allergyLabel}</span>
   </div>
   {action && <div className={styles.patientAction}>{action}</div>}
  </aside>
 );
}

export type ConfirmRequest = {
 title?: string;
 message: string;
 confirmLabel?: string;
 cancelLabel?: string;
 tone?: "primary" | "danger";
};

/**
 * Promise-based confirmation hook backed by the accessible native <ConfirmDialog> modal.
 * Drop-in async replacement for browser window.confirm() calls that is safe inside iframes and WCAG compliant.
 */
export function useConfirmDialog(lang: "en" | "fr" = "en") {
 const [req, setReq] = useState<(ConfirmRequest & { resolve: (ok: boolean) => void }) | null>(null);
 const ask = useCallback((input: string | ConfirmRequest): Promise<boolean> => {
  const opts: ConfirmRequest = typeof input === "string" ? { message: input, tone: "danger" } : input;
  return new Promise((resolve) => {
   setReq((prev) => {
    prev?.resolve(false);
    return { ...opts, resolve };
   });
  });
 }, []);
 const finish = useCallback((ok: boolean) => {
  setReq((prev) => {
   prev?.resolve(ok);
   return null;
  });
 }, []);
 useEffect(() => () => {
  setReq((prev) => {
   prev?.resolve(false);
   return null;
  });
 }, []);
 const dialog = (
  <ConfirmDialog
   open={Boolean(req)}
   lang={lang}
   tone={req?.tone ?? "danger"}
   title={req?.title ?? (lang === "fr" ? "Confirmer l’action" : "Confirm action")}
   message={req?.message ?? ""}
   confirmLabel={req?.confirmLabel}
   cancelLabel={req?.cancelLabel}
   onConfirm={() => finish(true)}
   onCancel={() => finish(false)}
  />
 );
 return { ask, dialog };
}

/**
 * Imperative, WCAG 2.1 AA native <dialog> confirmation helper safe inside sandboxed iframes.
 * Used by navigation/draft guards where a hook cannot easily render inline JSX.
 */
export function confirmAccessible(
 message: string,
 lang: "en" | "fr" = "en",
 options?: { title?: string; confirmLabel?: string; cancelLabel?: string; tone?: "primary" | "danger" },
): Promise<boolean> {
 if (typeof document === "undefined") return Promise.resolve(false);
 return new Promise((resolve) => {
  const dlg = document.createElement("dialog");
  dlg.className = styles.dialog;
  dlg.setAttribute("aria-modal", "true");

  const headEl = document.createElement("div");
  headEl.className = styles.dialogHead;
  const titleEl = document.createElement("h2");
  titleEl.textContent = options?.title ?? (lang === "fr" ? "Modifications non enregistrées" : "Unsaved changes");
  headEl.append(titleEl);

  const bodyEl = document.createElement("p");
  bodyEl.className = styles.dialogBody;
  bodyEl.textContent = message;

  const actionsEl = document.createElement("div");
  actionsEl.className = styles.dialogActions;

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = styles.dialogCancel;
  cancelBtn.textContent = options?.cancelLabel ?? (lang === "fr" ? "Continuer la saisie" : "Keep editing");

  const confirmBtn = document.createElement("button");
  confirmBtn.type = "button";
  confirmBtn.className = styles.dialogConfirm;
  confirmBtn.dataset.tone = options?.tone ?? "danger";
  confirmBtn.textContent = options?.confirmLabel ?? (lang === "fr" ? "Abandonner et continuer" : "Discard and continue");

  let settled = false;
  const finish = (ok: boolean) => {
   if (settled) return;
   settled = true;
   try { if (dlg.open) dlg.close(); } catch { /* ignore */ }
   dlg.remove();
   resolve(ok);
  };

  cancelBtn.addEventListener("click", () => finish(false));
  confirmBtn.addEventListener("click", () => finish(true));
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); finish(false); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) finish(false); });

  actionsEl.append(cancelBtn, confirmBtn);
  dlg.append(headEl, bodyEl, actionsEl);
  document.body.appendChild(dlg);
  try {
   if (typeof dlg.showModal === "function") dlg.showModal();
   else dlg.setAttribute("open", "true");
  } catch {
   dlg.setAttribute("open", "true");
  }
  cancelBtn.focus();
 });
}

