"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ArrowRight,Bell,Check,CircleAlert,Clock,ExternalLink,Stethoscope,X} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {readableAddress} from "../../lib/app-shell/public-page-routes.mjs";
import styles from "./app-shell.module.css";

type NotificationItem = {
 id: string;
 title: string;
 body?: string;
 severity?: string;
 state?: string;
 category?: string;
 patientName?: string;
 department?: string;
 deepLink?: string;
 ackDeadlineAt?: string;
 createdAt?: string;
 read: boolean;
};

const T = {
 en: {
  label: "Notifications",
  unreadSuffix: "unread",
  heading: "Clinical alerts & notifications",
  empty: "No active notifications.",
  markRead: "Acknowledge",
  markAll: "Acknowledge all",
  openInbox: "Open full notification inbox",
  openDetail: "Open detail page",
  openContext: "Open clinical record",
  close: "Close",
  patient: "Patient",
  department: "Unit / Department",
  status: "Status",
  sla: "Acknowledge by",
  acknowledged: "Acknowledged",
  pending: "Action required",
  escalated: "Escalated",
 },
 fr: {
  label: "Notifications",
  unreadSuffix: "non lue(s)",
  heading: "Alertes cliniques et notifications",
  empty: "Aucune notification active.",
  markRead: "Acquitter",
  markAll: "Tout acquitter",
  openInbox: "Ouvrir la boîte de notifications",
  openDetail: "Ouvrir la page de détail",
  openContext: "Ouvrir le dossier clinique",
  close: "Fermer",
  patient: "Patient",
  department: "Service / Unité",
  status: "Statut",
  sla: "À acquitter avant",
  acknowledged: "Acquittée",
  pending: "Action requise",
  escalated: "Escaladée",
 },
} as const;

export function NotificationBell({
 href,
 lang,
 scopeKey,
 onNavigate,
}: {
 href: string;
 lang: "en" | "fr";
 scopeKey: string | null;
 onNavigate?: (href: string) => void;
}) {
 const t = T[lang];
 const [open, setOpen] = useState(false);
 const [items, setItems] = useState<NotificationItem[]>([]);
 const [selected, setSelected] = useState<NotificationItem | null>(null);
 const wrapRef = useRef<HTMLDivElement>(null);
 const btnRef = useRef<HTMLButtonElement>(null);

 const load = useCallback(async () => {
  try {
   let res = await fetch("/api/operations/proxy/connectors/M37/inbox", {
    headers: { Accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store",
   });
   if (res.status === 404) {
    res = await fetch("/api/operations/proxy/connectors/M37/queue", {
     headers: { Accept: "application/json" },
     credentials: "same-origin",
     cache: "no-store",
    });
   }
   if (!res.ok) return;
   const body = await res.json();
   const list: unknown[] = Array.isArray(body)
    ? body
    : Array.isArray(body?.items)
     ? body.items
     : Array.isArray(body?.notifications)
      ? body.notifications
      : [];
   const mapped: NotificationItem[] = list
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .slice(0, 10)
    .map((x, idx) => ({
     id: String(x.item_id ?? x.itemId ?? x.notificationId ?? x.id ?? `n-${idx}`),
     title: String(x.title ?? x.subject ?? x.template_ref ?? x.templateKey ?? x.message ?? "Hospital notification"),
     body: typeof x.summary === "string" ? x.summary : typeof x.body === "string" ? x.body : typeof x.reference === "string" ? x.reference : undefined,
     severity: typeof x.severity === "string" ? x.severity.toUpperCase() : typeof x.priority === "string" ? x.priority.toUpperCase() : "MEDIUM",
     state: typeof x.state === "string" ? x.state : typeof x.status === "string" ? x.status : "DELIVERED",
     category: typeof x.category === "string" ? x.category : undefined,
     patientName: typeof x.patient_name === "string" ? x.patient_name : typeof x.patientName === "string" ? x.patientName : undefined,
     department: typeof x.department === "string" ? x.department : undefined,
     deepLink: readableAddress(typeof x.deep_link === "string" ? x.deep_link : typeof x.deepLink === "string" ? x.deepLink : undefined),
     ackDeadlineAt: typeof x.ack_deadline_at === "string" ? x.ack_deadline_at : typeof x.ackDeadlineAt === "string" ? x.ackDeadlineAt : undefined,
     createdAt: typeof x.created_at === "string" ? x.created_at : typeof x.createdAt === "string" ? x.createdAt : undefined,
     read: x.acknowledged === true || x.read === true || x.state === "ACKNOWLEDGED" || x.status === "ACKNOWLEDGED" || x.status === "READ",
    }));
   setItems(mapped);
  } catch {
   // Fail quietly when offline or unauthorized
  }
 }, []);

 useEffect(() => {
  setItems([]);
  setSelected(null);
  void load();
 }, [scopeKey, load]);

 useEffect(() => {
  if (!open && !selected) return;
  const onKey = (e: KeyboardEvent) => {
   if (e.key === "Escape") {
    e.preventDefault();
    if (selected) setSelected(null);
    else {
     setOpen(false);
     btnRef.current?.focus();
    }
   }
  };
  const onAway = (e: Event) => {
   if (open && e.target instanceof Node && !wrapRef.current?.contains(e.target)) {
    setOpen(false);
   }
  };
  window.addEventListener("keydown", onKey);
  document.addEventListener("pointerdown", onAway);
  return () => {
   window.removeEventListener("keydown", onKey);
   document.removeEventListener("pointerdown", onAway);
  };
 }, [open, selected]);

 const unreadCount = items.filter((i) => !i.read).length;

 const ackRemote = (id: string) => {
  if (!id || id.startsWith("n-")) return;
  void fetch(`/api/operations/proxy/connectors/M37/${encodeURIComponent(id)}/acknowledge`, {
   method: "POST",
   headers: { Accept: "application/json", "Content-Type": "application/json", ...csrfHeader() },
   credentials: "same-origin",
   body: JSON.stringify({}),
  }).catch(() => {});
 };

 const markOne = (id: string) => {
  setItems((prev) => prev.map((item) => (item.id === id ? { ...item, read: true, state: "ACKNOWLEDGED" } : item)));
  setSelected((prev) => (prev && prev.id === id ? { ...prev, read: true, state: "ACKNOWLEDGED" } : prev));
  ackRemote(id);
 };

 const markAll = () => {
  const unread = items.filter((item) => !item.read);
  setItems((prev) => prev.map((item) => ({ ...item, read: true, state: "ACKNOWLEDGED" })));
  for (const item of unread) ackRemote(item.id);
 };

 const detailPageHref = screenPath("M37-S02");

 return (
  <>
   <div ref={wrapRef} className={styles.bellWrap}>
    <button
     ref={btnRef}
     type="button"
     className={styles.iconButton}
     aria-label={unreadCount > 0 ? `${t.label} (${unreadCount} ${t.unreadSuffix})` : t.label}
     aria-expanded={open}
     aria-haspopup="dialog"
     title={t.label}
     data-shell-notifications
     onClick={() => {
      setOpen((v) => !v);
      if (!open) void load();
     }}
    >
     <Bell size={20} aria-hidden="true" />
     {unreadCount > 0 && (
      <span className={styles.bellBadge} aria-hidden="true">
       {unreadCount > 9 ? "9+" : unreadCount}
      </span>
     )}
    </button>
    {open && (
     <div className={styles.bellMenu} role="dialog" aria-label={t.heading}>
      <div className={styles.bellHead}>
       <strong>{t.heading}</strong>
       {unreadCount > 0 && (
        <button type="button" className={styles.bellMarkAll} onClick={markAll}>
         {t.markAll}
        </button>
       )}
      </div>
      {items.length === 0 ? (
       <p className={styles.bellEmpty}>{t.empty}</p>
      ) : (
       <ul className={styles.bellList}>
        {items.map((item) => (
         <li key={item.id} data-unread={!item.read ? "true" : undefined}>
          <div className={styles.bellRow}>
           {item.severity === "CRITICAL" || item.severity === "HIGH" ? (
            <CircleAlert size={16} aria-hidden="true" className={styles.bellUrgentIcon} />
           ) : null}
           <div className={styles.bellCopy}>
            <button
             type="button"
             className={styles.bellItemBtn}
             onClick={() => {
              setSelected(item);
              setOpen(false);
             }}
            >
             <strong>{item.title}</strong>
             {item.body && <p>{item.body}</p>}
             <div className={styles.bellMetaRow}>
              <span className={styles.bellSeverity} data-sev={item.severity}>{item.severity}</span>
              {item.department && <span>{item.department}</span>}
             </div>
            </button>
           </div>
           {!item.read && (
            <button
             type="button"
             className={styles.bellCheck}
             aria-label={t.markRead}
             title={t.markRead}
             onClick={() => markOne(item.id)}
            >
             <Check size={16} aria-hidden="true" />
            </button>
           )}
          </div>
         </li>
        ))}
       </ul>
      )}
      <Link
       href={href}
       className={styles.bellFooterLink}
       onClick={() => {
        setOpen(false);
        onNavigate?.(href);
       }}
      >
       <span>{t.openInbox}</span>
       <ArrowRight size={16} aria-hidden="true" />
      </Link>
     </div>
    )}
   </div>

   {selected && (
    <div
     className={styles.alertDrawerBackdrop}
     role="presentation"
     onClick={(e) => {
      if (e.target === e.currentTarget) setSelected(null);
     }}
    >
     <aside className={styles.alertDrawer} role="dialog" aria-modal="true" aria-label={selected.title} data-notification-drawer>
      <div className={styles.alertDrawerHead}>
       <div>
        <span className={styles.bellSeverity} data-sev={selected.severity}>{selected.severity}</span>
        <h2>{selected.title}</h2>
       </div>
       <button type="button" className={styles.searchDialogClose} aria-label={t.close} onClick={() => setSelected(null)}>
        <X size={20} aria-hidden="true" />
       </button>
      </div>
      <div className={styles.alertDrawerBody}>
       <p className={styles.alertDrawerSummary}>{selected.body || selected.title}</p>
       <dl className={styles.alertDrawerGrid}>
        <div>
         <dt>{t.patient}</dt>
         <dd>{selected.patientName || (lang === "fr" ? "Alerte non liée à un patient" : "Alert not linked to a patient")}</dd>
        </div>
        <div>
         <dt>{t.department}</dt>
         <dd>{selected.department || "Clinical Operations"}</dd>
        </div>
        <div>
         <dt>{t.status}</dt>
         <dd>{selected.read ? t.acknowledged : selected.state === "ESCALATED" ? t.escalated : t.pending}</dd>
        </div>
        <div>
         <dt>{t.sla}</dt>
         <dd style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <Clock size={14} aria-hidden="true" />
          {selected.ackDeadlineAt ? new Date(selected.ackDeadlineAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Immediate"}
         </dd>
        </div>
       </dl>
      </div>
      <div className={styles.alertDrawerActions}>
       {!selected.read && (
        <button type="button" className={styles.alertDrawerPrimary} onClick={() => markOne(selected.id)}>
         <Check size={16} aria-hidden="true" />
         {t.markRead}
        </button>
       )}
       {selected.deepLink && (
        <Link
         href={selected.deepLink}
         className={styles.alertDrawerSecondary}
         onClick={() => {
          setSelected(null);
          onNavigate?.(selected.deepLink!);
         }}
        >
         <Stethoscope size={16} aria-hidden="true" />
         {t.openContext}
        </Link>
       )}
       <Link
        href={`${detailPageHref}?item=${encodeURIComponent(selected.id)}`}
        className={styles.alertDrawerSecondary}
        onClick={() => {
         setSelected(null);
         onNavigate?.(detailPageHref);
        }}
       >
        <ExternalLink size={16} aria-hidden="true" />
        {t.openDetail}
       </Link>
      </div>
     </aside>
    </div>
   )}
  </>
 );
}
