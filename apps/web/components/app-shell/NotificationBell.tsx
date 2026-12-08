"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ArrowRight,Bell,Check,CircleAlert} from "lucide-react";
import {notificationHref} from "../../lib/notification-links";
import {csrfHeader,uuid} from "../../lib/clinical-bff";
import styles from "./app-shell.module.css";

type NotificationItem = {
 id: string;
 title: string;
 severity?: string;
 canAcknowledge: boolean;
};

const T = {
 en: {
  label: "Notifications",
  unreadSuffix: "recent messages to acknowledge",
  heading: "Recent notifications",
  empty: "No recent notifications.",
  failed: "Recent notifications could not be loaded.",
  refused: "Some messages could not be acknowledged.",
  loading: "Loading notifications…",
  fallback: "Hospital notification",
  markRead: "Acknowledge message",
  markAll: "Acknowledge shown messages",
  openInbox: "Open notification inbox",
 },
 fr: {
  label: "Notifications",
  unreadSuffix: "messages récents à acquitter",
  heading: "Notifications récentes",
  empty: "Aucune notification récente.",
  failed: "Les notifications récentes sont indisponibles.",
  refused: "Certains messages n’ont pas pu être acquittés.",
  loading: "Chargement des notifications…",
  fallback: "Notification de l’hôpital",
  markRead: "Acquitter le message",
  markAll: "Acquitter les messages affichés",
  openInbox: "Ouvrir la boîte de notifications",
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
 const [loadState, setLoadState] = useState<"loading"|"ready"|"failed">("loading");
 const [busy,setBusy] = useState(false);
 const [refused,setRefused] = useState(false);
 const request = useRef(0);
 const wrapRef = useRef<HTMLDivElement>(null);
 const btnRef = useRef<HTMLButtonElement>(null);

 const load = useCallback(async () => {
  const generation=++request.current;
  try {
   const res = await fetch("/api/operations/proxy/connectors/M37/inbox?limit=8", {
    headers: { Accept: "application/json" }, credentials: "same-origin", cache: "no-store",
   });
   if (!res.ok) throw new Error("inbox_unavailable");
   const list: unknown = await res.json();
   if (!Array.isArray(list)) throw new Error("invalid_inbox");
   const mapped: NotificationItem[] = list
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && typeof x.item_id === "string" && uuid.test(x.item_id))
    .slice(0, 8)
    .map((x) => ({
     id: String(x.item_id),
     title: String(x.title || x.template_ref || t.fallback),
     severity: typeof x.severity === "string" ? x.severity : undefined,
     canAcknowledge: x.state !== "ACKNOWLEDGED" && (x.state === "DELIVERED" || x.state === "ESCALATED" || Boolean(x.local_escalated_at)),
    }));
   if (request.current===generation){setItems(mapped);setLoadState("ready");}
  } catch {
   if (request.current===generation){setItems([]);setLoadState("failed");}
  }
 }, [t.fallback]);

 useEffect(() => {
  void load();
  const updated=()=>{void load();};
  window.addEventListener("medicuria:inbox-updated",updated);
  return ()=>{++request.current;window.removeEventListener("medicuria:inbox-updated",updated);};
 }, [scopeKey, load]);

 useEffect(() => {
  if (!open) return;
  const onKey = (e: KeyboardEvent) => {
   if (e.key === "Escape") {
    e.preventDefault();
    setOpen(false);
    btnRef.current?.focus();
   }
  };
  const onAway = (e: Event) => {
   if (e.target instanceof Node && !wrapRef.current?.contains(e.target)) {
    setOpen(false);
   }
  };
  window.addEventListener("keydown", onKey);
  document.addEventListener("pointerdown", onAway);
  return () => {
   window.removeEventListener("keydown", onKey);
   document.removeEventListener("pointerdown", onAway);
  };
 }, [open]);

 const pending = items.filter(item=>item.canAcknowledge);
 const unreadCount = pending.length;

 const acknowledge = async (ids: string[]) => {
  if(busy||!ids.length)return;
  setBusy(true);setRefused(false);
  try {
   const results=await Promise.allSettled(ids.map(id=>fetch(`/api/operations/proxy/connectors/M37/${encodeURIComponent(id)}/acknowledge`, {
    method:"POST", headers:{Accept:"application/json","Content-Type":"application/json",...csrfHeader()},
    credentials:"same-origin", body:JSON.stringify({}),
   })));
   setRefused(results.some(result=>result.status==="rejected"||!result.value.ok));
   window.dispatchEvent(new Event("medicuria:inbox-updated"));
  } finally {setBusy(false);}
 };

 return (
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
       <button type="button" className={styles.bellMarkAll} disabled={busy} onClick={()=>void acknowledge(pending.map(item=>item.id))}>
        {t.markAll}
       </button>
      )}
     </div>
     {refused&&<p role="alert" className={styles.bellEmpty}>{t.refused}</p>}
     {items.length === 0 ? (
      <p className={styles.bellEmpty}>{loadState==="loading"?t.loading:loadState==="failed"?t.failed:t.empty}</p>
     ) : (
      <ul className={styles.bellList}>
       {items.map((item) => (
        <li key={item.id} data-unread={item.canAcknowledge ? "true" : undefined}>
         <div className={styles.bellRow}>
          {item.severity?.toLowerCase().includes("crit") || item.severity?.toLowerCase().includes("high") ? (
           <CircleAlert size={16} aria-hidden="true" className={styles.bellUrgentIcon} />
          ) : null}
          <div className={styles.bellCopy}>
           <Link href={notificationHref(item.id)} onClick={()=>{setOpen(false);onNavigate?.(notificationHref(item.id));}}>{item.title}</Link>
          </div>
          {item.canAcknowledge && (
           <button
            type="button"
            className={styles.bellCheck}
            aria-label={t.markRead}
            title={t.markRead}
            disabled={busy}
            onClick={() => void acknowledge([item.id])}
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
 );
}
