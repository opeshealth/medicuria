"use client";
/** Shared controls of the staff screens, such as status tabs with counts, exported through kit/index.ts. Presentation and keyboard behaviour: the page
 * that uses a control owns its data. */
import {createPortal} from "react-dom";
import {useCallback,useContext,useEffect,useId,useRef,useState,useSyncExternalStore,type KeyboardEvent,type ReactNode} from "react";
import {AlertTriangle,Check,CheckCircle2,ShieldAlert,User,X,type LucideIcon} from "lucide-react";
import styles from "./kit.module.css";
import {InFrontContext} from "./in-front-context";
import {allergyGapWords,type AllergyGap} from "../../../lib/allergies/allergy-reading.mjs";

export type TabItem<K extends string = string> = {
 key: K;
 label: string;
 count?: number;
 urgent?: boolean;
 /** Drawn before the label. */
 icon?: LucideIcon;
};

/**
 * Status filters as tabs with counts (UI_RULES 3.2). One tab stop; ArrowLeft/ArrowRight/Home/End move and select.
 * Pair with TabPanel using the same idPrefix so aria-controls and aria-labelledby match.
 * A count of zero is shown as 0; set urgent only for counts that need attention now, and keep the word in the label.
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
      {tab.icon && <tab.icon size={18} aria-hidden="true" />}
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

const neverChanges = () => () => {};

/**
 * Confirmation in a native modal dialog (never window.confirm). Escape and the backdrop cancel; focus opens on Cancel,
 * the safe action, and returns to the control that opened the dialog. For a clinical or destructive action pass
 * patientName so the dialog names the patient, and make the title and confirmLabel name the action (UI_RULES 5.4).
 */
export function ConfirmDialog({
 open,
 title,
 message,
 patientName,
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
 /** Shown above the message so the dialog names the patient the action applies to. */
 patientName?: string;
 confirmLabel?: string;
 cancelLabel?: string;
 tone?: "primary" | "danger";
 busy?: boolean;
 lang?: "en" | "fr";
 onConfirm: () => void;
 onCancel: () => void;
}) {
 const ref = useRef<HTMLDialogElement>(null);
 const cancelRef = useRef<HTMLButtonElement>(null);
 const titleId = useId();
 const bodyId = useId();
 const patientId = useId();
 // False on the server and while React takes over the server's page, true from then on (at once in a page already open). A portal drawn during the
 // takeover claims elements of the page itself: React error 418, and the whole page is thrown away and drawn again.
 const onPage = useSyncExternalStore(neverChanges, () => true, () => false);
 // Inside an open InFrontDialog the question is that dialog's own inline bar: a second modal never stacks on it (v2.2 D01).
 const inFront = useContext(InFrontContext).confirm;
 useEffect(() => {
  if (!inFront || !open) return;
  let live = true;
  void inFront({ title, message, patientName, confirmLabel, cancelLabel, tone }).then((ok) => {
   if (live) (ok ? onConfirm : onCancel)();
  });
  return () => { live = false; };
 }, [open, inFront === undefined]); // eslint-disable-line react-hooks/exhaustive-deps -- asked once each time it opens

 useEffect(() => {
  const el = ref.current;
  if (!el) return;
  if (open && !el.open) {
   el.showModal();
   cancelRef.current?.focus();
  } else if (!open && el.open) el.close();
 }, [open, onPage]);

 const defaultConfirm = lang === "fr" ? "Confirmer" : "Confirm";
 const defaultCancel = lang === "fr" ? "Annuler" : "Cancel";

 if (inFront) return null;
 if (!onPage) return null;
 // Drawn on the page itself: inside a drawing's sheet that sheet's reset took the margins (the question stood in the corner) and its text colour
 // made the button navy on navy.
 return createPortal(
  <dialog
   ref={ref}
   lang={lang}
   className={styles.dialog}
   aria-labelledby={titleId}
   aria-describedby={patientName ? `${patientId} ${bodyId}` : bodyId}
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
   {patientName && (
    <p id={patientId} className={styles.dialogPatient}>
     <User aria-hidden="true" />
     <span><span className="visually-hidden">{lang === "fr" ? "Patient : " : "Patient: "}</span>{patientName}</span>
    </p>
   )}
   <p id={bodyId} className={styles.dialogBody}>{message}</p>
   <div className={styles.dialogActions}>
    <button ref={cancelRef} type="button" className={styles.dialogCancel} disabled={busy} onClick={onCancel}>
     <X aria-hidden="true" />
     {cancelLabel ?? defaultCancel}
    </button>
    <button
     type="button"
     className={styles.dialogConfirm}
     data-tone={tone}
     disabled={busy}
     aria-busy={busy || undefined}
     onClick={onConfirm}
    >
     {tone === "danger" ? <AlertTriangle aria-hidden="true" /> : <Check aria-hidden="true" />}
     {confirmLabel ?? defaultConfirm}
    </button>
   </div>
  </dialog>,
  document.body,
 );
}

export type AllergyState =
 | { status: "present"; summary: string }
 | { status: "none" }
 /** why: what is known about the gap (not assessed, not complete, not read, refused); the words are in lib/allergies/allergy-reading.mjs. */
 | { status: "unknown"; why?: AllergyGap };

/**
 * The one patient banner at the top of a task (UI_RULES 3.5): name, age, sex, record number and the allergies flag,
 * each as words with an icon, never colour alone. identifier is the hospital record number: never pass an internal id.
 * Pass age and sex, or one ready-made demographics string.
 */
export function PatientBanner({
 name,
 identifier,
 age,
 sex,
 demographics,
 location,
 allergy = { status: "unknown" },
 lang = "en",
 action,
}: {
 name: string;
 identifier?: string;
 /** Already worded for the reader, for example "42 yrs" or "42 ans". */
 age?: string;
 /** Already worded for the reader, for example "Female" or "Femme". */
 sex?: string;
 demographics?: string;
 location?: ReactNode;
 allergy?: AllergyState;
 lang?: "en" | "fr";
 action?: ReactNode;
}) {
 const fr = lang === "fr";
 const allergyLabel =
  allergy.status === "present"
   ? `${fr ? "Allergies : " : "Allergies: "}${allergy.summary}`
   : allergy.status === "none"
    ? fr ? "Aucune allergie connue (vérifié)" : "No known allergies (verified)"
    : (fr ? "Statut allergique non vérifié" : "Allergy status unverified")+(allergy.why ? (fr ? " : " : ": ")+allergyGapWords(allergy.why,lang) : "");

 return (
  <aside
   className={styles.patientBanner}
   aria-label={fr ? "Patient sélectionné" : "Selected patient"}
   data-allergy-status={allergy.status}
  >
   <div className={styles.patientIdentity}>
    <User size={20} aria-hidden="true" />
    <div>
     <strong className={styles.patientName}>{name}</strong>
     <div className={styles.patientMeta}>
      {age && <span>{age}</span>}
      {sex && <span>{sex}</span>}
      {demographics && <span>{demographics}</span>}
      {identifier && <span>{fr ? "N° de dossier : " : "Record no.: "}{identifier}</span>}
      {location && <span>{location}</span>}
     </div>
    </div>
   </div>
   <div className={styles.allergyAlert} data-status={allergy.status}>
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
 patientName?: string;
 confirmLabel?: string;
 cancelLabel?: string;
 tone?: "primary" | "danger";
};

/**
 * Promise-based confirmation backed by ConfirmDialog: const {ask,dialog}=useConfirmDialog(lang); render {dialog} once,
 * then if(await ask({title,message,patientName,confirmLabel,tone})) ... A plain string asks with the danger tone.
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
   patientName={req?.patientName}
   confirmLabel={req?.confirmLabel}
   cancelLabel={req?.cancelLabel}
   onConfirm={() => finish(true)}
   onCancel={() => finish(false)}
  />
 );
 return { ask, dialog };
}

/**
 * Imperative confirmation for navigation and draft guards, where a hook cannot render the dialog.
 * Same look as ConfirmDialog; resolves false on Cancel, Escape or backdrop.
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
  const uid = `kit-confirm-${Date.now().toString(36)}`;
  dlg.setAttribute("aria-labelledby", `${uid}-title`);
  dlg.setAttribute("aria-describedby", `${uid}-body`);

  const headEl = document.createElement("div");
  headEl.className = styles.dialogHead;
  const titleEl = document.createElement("h2");
  titleEl.id = `${uid}-title`;
  titleEl.textContent = options?.title ?? (lang === "fr" ? "Modifications non enregistrées" : "Unsaved changes");
  headEl.append(titleEl);

  const bodyEl = document.createElement("p");
  bodyEl.className = styles.dialogBody;
  bodyEl.id = `${uid}-body`;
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

