"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ArrowRight,Bell,Check,CircleAlert} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import styles from "./app-shell.module.css";

type NotificationItem = {
 id: string;
 title: string;
 body?: string;
 severity?: string;
 createdAt?: string;
 read: boolean;
};

const T = {
 en: {
  label: "Notifications",
  unreadSuffix: "unread",
  heading: "Recent notifications",
  empty: "No unread notifications.",
  markRead: "Mark read",
  markAll: "Mark all read",
  openInbox: "Open notification inbox",
 },
 fr: {
  label: "Notifications",
  unreadSuffix: "non lue(s)",
  heading: "Notifications récentes",
  empty: "Aucune notification non lue.",
  markRead: "Marquer lu",
  markAll: "Tout marquer lu",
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
    .slice(0, 8)
    .map((x, idx) => ({
     id: String(x.item_id ?? x.notificationId ?? x.id ?? `n-${idx}`),
     title: String(x.title ?? x.subject ?? x.template_ref ?? x.templateKey ?? x.message ?? "Hospital notification"),
     body: typeof x.body === "string" ? x.body : typeof x.summary === "string" ? x.summary : typeof x.reference === "string" ? x.reference : undefined,
     severity: typeof x.severity === "string" ? x.severity : typeof x.priority === "string" ? x.priority : undefined,
     createdAt: typeof x.created_at === "string" ? x.created_at : typeof x.createdAt === "string" ? x.createdAt : typeof x.sentAt === "string" ? x.sentAt : undefined,
     read: x.acknowledged === true || x.read === true || x.state === "ACKNOWLEDGED" || x.status === "ACKNOWLEDGED" || x.status === "READ",
    }));
   setItems(mapped);
  } catch {
   // Fail quietly when offline or unauthorized
  }
 }, []);

 useEffect(() => {
  setItems([]);
  void load();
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
  setItems((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item)));
  ackRemote(id);
 };

 const markAll = () => {
  const unread = items.filter((item) => !item.read);
  setItems((prev) => prev.map((item) => ({ ...item, read: true })));
  for (const item of unread) ackRemote(item.id);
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
          {item.severity?.toLowerCase().includes("crit") || item.severity?.toLowerCase().includes("high") ? (
           <CircleAlert size={16} aria-hidden="true" className={styles.bellUrgentIcon} />
          ) : null}
          <div className={styles.bellCopy}>
           <strong>{item.title}</strong>
           {item.body && <p>{item.body}</p>}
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
 );
}
