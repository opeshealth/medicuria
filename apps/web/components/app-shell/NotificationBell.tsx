"use client";
/** Bell in the top bar: this person's own notices. Reading a critical notice does not close it; it stays open until somebody acknowledges it. */
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {noticeKind,noticeRef,noticeSeverity,noticeWhen,ownWords} from "../../lib/app-shell/notice-words";
import {ArrowRight,Bell,Check,CircleAlert,Clock,ExternalLink,Stethoscope,X} from "lucide-react";
import {useNoticeRecords} from "../../lib/app-shell/notice-record";
import {markNoticesRead,noticeFacts} from "../../lib/app-shell/notice-read";
import {csrfHeader} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";
import {inboxChanged,readInbox} from "../../lib/m37-client";
import {cachedGetJson} from "../../lib/request-cache.mjs";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {readableAddress} from "../../lib/app-shell/public-page-routes.mjs";
import styles from "./app-shell.module.css";
import bell from "./notification-bell.module.css";
import {notificationHref} from "../../lib/notification-links";
import {CriticalAlert,CriticalAlerts,InFrontDialog} from "../dashboards/kit";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {criticalWatch} from "../../lib/app-shell/new-critical.mjs";
import {showTime} from "../../lib/facility-profile";
import {departmentName} from "../../lib/service-names";

type NotificationItem = {
 id: string;
 title: string;
 body?: string;
 /** The record the notice is about, as the service names it. Never shown as it is: useNoticeRecords gives the words. */
 reference?: string;
 severity?: string;
 state?: string;
 category?: string;
 patientName?: string;
 department?: string;
 deepLink?: string;
 ackDeadlineAt?: string;
 createdAt?: string;
 /** When the service called this unanswered critical alert again. */
 calledAt?: string;
 templateRef?: string;
 /** Marked read by this person, or acknowledged. */
 read: boolean;
 /** Acknowledged. Reading never sets it: a critical alert stays open until somebody acknowledges it. */
 acked: boolean;
 /** The server's rule: escalated, or urgent and not acknowledged. */
 actionRequired: boolean;
};

/** The panel exactly as the reception drawing (4-reception.html, pop()): its heading, buttons and the empty line. */
const DRAWN = {
 en: { heading: "Notifications", unread: "unread", empty: "No notifications.", markAll: "Mark all read", markRead: "Mark read" },
 fr: { heading: "Notifications", unread: "non lus", empty: "Aucune notification.", markAll: "Tout marquer lu", markRead: "Marquer lu" },
} as const;

const T = {
 en: {
  label: "Notifications",
  unreadSuffix: "unread or to acknowledge",
  heading: "Clinical alerts & notifications",
  empty: "No active notifications.",
  markRead: "Acknowledge",
  markAll: "Mark all read",
  openInbox: "See all notifications",
  closePanel: "Close notifications",
  openDetail: "Open detail page",
  openContext: "Open clinical record",
  openLinked: "Open the linked page",
  close: "Close",
  arrivedOne: "New critical alert",
  arrivedMany: "{n} new critical alerts",
  arrivedOpen: "Open",
  arrivedClose: "Close this notice. The alert stays in your notifications until it is acknowledged.",
  patient: "Patient",
  department: "Unit / Department",
  status: "Status",
  sla: "Acknowledge by",
  acknowledged: "Acknowledged",
  pending: "Action required",
  escalated: "Escalated",
  fallbackTitle: "Hospital notification",
  notForJob: "Your job has no notification list, so nothing can be shown here.",
  loadFailed: "Notifications could not be loaded. Try again later.",
  ackFailed: "Not acknowledged: the service did not confirm. Try again.",
  readFailed: "Not marked read: the service did not confirm. Try again.",
 },
 fr: {
  label: "Notifications",
  unreadSuffix: "non lue(s) ou à acquitter",
  heading: "Alertes cliniques et notifications",
  empty: "Aucune notification active.",
  markRead: "Acquitter",
  markAll: "Tout marquer lu",
  openInbox: "Voir toutes les notifications",
  closePanel: "Fermer les notifications",
  openDetail: "Ouvrir la page de détail",
  openContext: "Ouvrir le dossier clinique",
  openLinked: "Ouvrir la page liée",
  close: "Fermer",
  arrivedOne: "Nouvelle alerte critique",
  arrivedMany: "{n} nouvelles alertes critiques",
  arrivedOpen: "Ouvrir",
  arrivedClose: "Fermer cet avis. L’alerte reste dans vos notifications jusqu’à son acquittement.",
  patient: "Patient",
  department: "Service / Unité",
  status: "Statut",
  sla: "À acquitter avant",
  acknowledged: "Acquittée",
  pending: "Action requise",
  escalated: "Escaladée",
  fallbackTitle: "Notification de l’hôpital",
  notForJob: "Votre poste n’a pas de liste de notifications : rien ne peut être affiché ici.",
  loadFailed: "Les notifications n’ont pas pu être chargées. Réessayez plus tard.",
  ackFailed: "Non acquittée : le service n’a pas confirmé. Réessayez.",
  readFailed: "Non marquée lue : le service n’a pas confirmé. Réessayez.",
 },
} as const;

export function NotificationBell({
 href,
 allHref = `${href}?view=all`,
 lang,
 scopeKey,
 onNavigate,
 reception = false,
 canRead = true,
 onCount,
}: {
 href: string;
 /** Where "See all notifications" leads: a job whose menu has its own Notifications page opens that one, so both ways show the same page. */
 allHref?: string;
 lang: "en" | "fr";
 scopeKey: string | null;
 onNavigate?: (href: string) => void;
 /** The reception drawing's panel: the 5 newest with when, kind and urgency; an item opens the Notifications page on it, not the drawer. */
 reception?: boolean;
 /** False when the job is known not to hold the right to an inbox: nothing is asked, and the open panel says so. */
 canRead?: boolean;
 /** Told the number the bell shows (null when the inbox was not read), so that the menu line Notifications shows the same one. */
 onCount?: (count: number | null) => void;
}) {
 const t = T[lang];
 const d = reception ? DRAWN[lang] : null;
 const router = useRouter();
 const [open, setOpen] = useState(false);
 const [items, setItems] = useState<NotificationItem[]>([]);
 const [selected, setSelected] = useState<NotificationItem | null>(null);
 // Shown only when the service refused or did not answer; an acknowledgement is displayed only after the service confirms it.
 const [problem, setProblem] = useState<string | null>(null);
 /** Critical alerts that came in while the person was working: shown on the screen in front of them until opened, read or closed. */
 const [arrived, setArrived] = useState<ReadonlySet<string>>(new Set());
 const watch = useRef<{ scope: string | null; seen: ReturnType<typeof criticalWatch> } | null>(null);
 const [acking, setAcking] = useState<ReadonlySet<string>>(new Set());
 const wrapRef = useRef<HTMLDivElement>(null);
 const btnRef = useRef<HTMLButtonElement>(null);

 /** Reads this person's inbox. A failed or refused read says so; it is never shown as "no notices". */
 const load = useCallback(async () => {
  if (!canRead) {
   setProblem(t.notForJob);
   return;
  }
  try {
   // The home page shows the same list: when both ask at the same time, one request answers both.
   let res = await readInbox();
   if (res.status === 404) res = await cachedGetJson("/api/operations/proxy/connectors/M37/queue", { ttlMs: 0 });
   if (res.status !== 200) {
    setProblem(t.loadFailed);
    return;
   }
   const body = res.body as { items?: unknown; notifications?: unknown } | unknown[] | null;
   const list: unknown[] = Array.isArray(body)
    ? body
    : Array.isArray(body?.items)
     ? body.items
     : Array.isArray(body?.notifications)
      ? body.notifications
      : [];
   // Each text in the language of the reader; a colleague's own message stays whole.
   const words = (v: string, x: Record<string, unknown>) => ownWords(v, lang, noticeRef(x));
   const all: NotificationItem[] = list
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    // A row without a server id can never be acknowledged, so it is not shown with an acknowledge button under an invented id.
    .filter((x) => (x.item_id ?? x.itemId ?? x.notificationId ?? x.id) != null)
    .map((x) => ({
     id: String(x.item_id ?? x.itemId ?? x.notificationId ?? x.id),
     title: words(String(x.title ?? x.subject ?? x.template_ref ?? x.templateKey ?? x.message ?? t.fallbackTitle), x),
     body: typeof x.summary === "string" ? words(x.summary, x) : typeof x.body === "string" ? words(x.body, x) : undefined,
     reference: typeof x.reference === "string" ? x.reference : undefined,
     severity: typeof x.severity === "string" ? x.severity.toUpperCase() : typeof x.priority === "string" ? x.priority.toUpperCase() : "MEDIUM",
     state: typeof x.state === "string" ? x.state : typeof x.status === "string" ? x.status : "DELIVERED",
     category: typeof x.category === "string" ? x.category : undefined,
     patientName: typeof x.patient_name === "string" ? x.patient_name : typeof x.patientName === "string" ? x.patientName : undefined,
     department: typeof x.department === "string" ? x.department : undefined,
     deepLink: readableAddress(typeof x.deep_link === "string" ? x.deep_link : typeof x.deepLink === "string" ? x.deepLink : undefined),
     ackDeadlineAt: typeof x.ack_deadline_at === "string" ? x.ack_deadline_at : typeof x.ackDeadlineAt === "string" ? x.ackDeadlineAt : undefined,
     createdAt: typeof x.created_at === "string" ? x.created_at : typeof x.createdAt === "string" ? x.createdAt : undefined,
     calledAt: typeof x.last_called_at === "string" ? x.last_called_at : undefined,
     templateRef: typeof x.template_ref === "string" ? x.template_ref : typeof x.templateRef === "string" ? x.templateRef : undefined,
     ...noticeFacts(x),
    }));
   if (watch.current?.scope !== scopeKey) {
    let store: Storage | null = null;
    try { store = window.sessionStorage; } catch { /* storage closed */ }
    watch.current = { scope: scopeKey, seen: criticalWatch(scopeKey, store) };
   }
   const fresh = watch.current.seen.take(all);
   if (fresh.length) setArrived((prev) => new Set([...prev, ...fresh]));
   // Reception counts every unread item read and shows the 5 newest; the other roles keep the ten newest for both,
   // and a critical alert that still waits is never cut off by newer ordinary messages.
   setItems(reception ? all : all.filter((x, n) => n < 10 || (x.severity === "CRITICAL" && !x.acked)));
   setProblem(null);
  } catch {
   setProblem(t.loadFailed);
  }
 }, [t, reception, canRead, scopeKey]);

 useEffect(() => {
  setItems([]);
  setSelected(null);
  setArrived(new Set());
  void load();
 }, [scopeKey, load]);
 // New alerts appear by themselves, on the common beat of the page (30 s, and at once when the page is shown again or reconnects).
 useAutoRefresh(load, canRead);

 // The Notifications page and the inbox say when something was read or acknowledged, so the count follows at once.
 useEffect(() => {
  const changed = () => {
   inboxChanged();
   void load();
  };
  window.addEventListener("medicuria:inbox-updated", changed);
  return () => window.removeEventListener("medicuria:inbox-updated", changed);
 }, [load]);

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

 // Reception counts unread as drawn. For every other role an alert that still needs an acknowledgement keeps counting after it was read.
 const waiting = (i: NotificationItem) => !i.read || (!reception && i.actionRequired);
 const unreadCount = items.filter(waiting).length;
 const told = problem ? null : unreadCount;
 useEffect(() => onCount?.(told), [onCount, told]);
 // The laboratory is asked for the patient and the test only when somebody looks: the panel, the drawer, or a new critical alert.
 const recordOf = useNoticeRecords(items.map((i) => (i.body ? null : i.reference)), lang, open || !!selected || arrived.size > 0);
 const bodyOf = (i: NotificationItem) => i.body || recordOf(i.reference);
 const inFront = items.filter((i) => arrived.has(i.id) && !i.acked && (!i.read || !!i.calledAt));

 // One Idempotency-Key per notification until the service answers definitely, so a retry after a lost answer is a replay.
 const ackKeys = useRef(new Map<string, string>());
 /** Acknowledges one notice at the service. The key of a notice is kept until the service gives a definite answer, so a retry after a lost reply is the
  * same command. */
 const ackRemote = async (id: string): Promise<boolean> => {
  if (!id) return false;
  let key = ackKeys.current.get(id);
  if (!key) {
   key = uuidV4();
   ackKeys.current.set(id, key);
  }
  try {
   const res = await fetch(`/api/operations/proxy/connectors/M37/${encodeURIComponent(id)}/acknowledge`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": key, ...csrfHeader() },
    credentials: "same-origin",
    body: JSON.stringify({}),
   });
   if (res.status > 0 && res.status < 500) ackKeys.current.delete(id);
   return res.ok;
  } catch {
   return false;
  }
 };

 const confirmAck = (ids: ReadonlySet<string>) => {
  const done = { read: true, acked: true, actionRequired: false, state: "ACKNOWLEDGED" };
  setItems((prev) => prev.map((item) => (ids.has(item.id) ? { ...item, ...done } : item)));
  setSelected((prev) => (prev && ids.has(prev.id) ? { ...prev, ...done } : prev));
 };

 // The item is shown as acknowledged only after the service confirms (2xx); the inbox is then re-read from the service.
 const markOne = async (id: string) => {
  if (acking.has(id)) return;
  setAcking((prev) => new Set(prev).add(id));
  const ok = await ackRemote(id);
  setAcking((prev) => {
   const next = new Set(prev);
   next.delete(id);
   return next;
  });
  if (ok) confirmAck(new Set([id]));
  setProblem(ok ? null : t.ackFailed);
  inboxChanged();
  void load();
 };

 const markAll = () => markRead(items.filter((item) => !item.read && !acking.has(item.id)).map((item) => item.id));

 // Marks as read only, for every role: nothing is acknowledged here, so an urgent or critical alert stays open.
 const markRead = async (ids: string[]) => {
  if (ids.length === 0) return;
  setAcking((prev) => new Set([...prev, ...ids]));
  const done = await markNoticesRead(ids);
  setAcking((prev) => new Set([...prev].filter((id) => !ids.includes(id))));
  setItems((prev) => prev.map((item) => (done.has(item.id) ? { ...item, read: true } : item)));
  // The list is read again only on success, because a successful read of the list would clear the message.
  if (done.size === ids.length) {
   setProblem(null);
   inboxChanged();
   void load();
  } else setProblem(t.readFailed);
 };

 const detailPageHref = screenPath("M37-S02");
 /** The page of one notification. Reception has its drawn page on ?item=. For every other job ?item= is only the list with a preview beside it,
  * so the bell opens the notification's own page (lib/notification-links.ts), where a critical alert can be acknowledged with its note. */
 const detailOf = (id: string) => (reception ? `${detailPageHref}?item=${encodeURIComponent(id)}` : notificationHref(id));

 return (
  <>
   {inFront.length > 0 && (
    <div className={`${styles.arrivedAlert} ${bell.arrived}`} data-new-critical="">
     <CriticalAlerts label={t.heading}>
      <CriticalAlert
       id="new-critical"
       title={inFront.length === 1 ? t.arrivedOne : t.arrivedMany.replace("{n}", String(inFront.length))}
       detail={[inFront[0].title, inFront[0].patientName || (inFront[0].body ? "" : recordOf(inFront[0].reference)), inFront[0].createdAt ? showTime(inFront[0].createdAt) : ""].filter(Boolean).join(" · ")}
       href={inFront.length === 1 ? detailOf(inFront[0].id) : detailPageHref}
       actionLabel={t.arrivedOpen}
       onNavigate={() => { setArrived(new Set()); onNavigate?.(detailPageHref); }}
      />
     </CriticalAlerts>
     <button type="button" className={`${styles.bellCheck} ${bell.dismiss}`} aria-label={t.arrivedClose} title={t.close} onClick={() => setArrived(new Set())}>
      <X size={16} aria-hidden="true" />
     </button>
    </div>
   )}
   <div ref={wrapRef} className={`${styles.bellWrap} ${bell.wrap}`}>
    <button
     ref={btnRef}
     type="button"
     className={styles.iconButton}
     aria-label={unreadCount > 0 ? `${t.label} (${unreadCount} ${d?.unread ?? t.unreadSuffix})` : t.label}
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
     <div className={`${styles.bellMenu} ${bell.menu}`} role="dialog" aria-label={d?.heading ?? t.heading} data-bell-panel="">
      <div className={`${styles.bellHead} ${bell.head}`}>
       <strong className={bell.title} title={d?.heading ?? t.heading}>{d ? <>{d.heading}<small>{unreadCount} {d.unread}</small></> : t.heading}</strong>
       {items.some((i) => !i.read) && (
        <button type="button" className={`${styles.bellMarkAll} ${bell.headBtn}`} disabled={acking.size > 0} aria-busy={acking.size > 0} onClick={() => void markAll()}>
         {d ? <><Check size={16} aria-hidden="true" /> {d.markAll}</> : t.markAll}
        </button>
       )}
       <button type="button" className={`${styles.bellMarkAll} ${bell.headBtn}`} aria-label={t.closePanel} title={t.closePanel} onClick={() => setOpen(false)}>
        <X size={16} aria-hidden="true" />
       </button>
      </div>
      {problem && <p className={`${styles.bellEmpty} ${bell.note}`} role="alert">{problem}</p>}
      {items.length === 0 ? (
       problem ? null : <p className={styles.bellEmpty}>{d?.empty ?? t.empty}</p>
      ) : (
       <ul className={`${styles.bellList} ${bell.list}`}>
        {(reception ? items.slice(0, 5) : items).map((item) => (
         <li key={item.id} data-unread={waiting(item) ? "true" : undefined}>
          <div className={`${styles.bellRow} ${bell.row}`}>
           {/* Every row has its icon; the urgent one is told by the word of its urgency too, never by the colour alone. */}
           {item.severity === "CRITICAL" || item.severity === "HIGH" ? (
            <span className={bell.lead} data-urgent=""><CircleAlert size={16} aria-hidden="true" className={styles.bellUrgentIcon} /></span>
           ) : (
            <span className={bell.lead}><Bell size={16} aria-hidden="true" /></span>
           )}
           <div className={`${styles.bellCopy} ${bell.copy}`}>
            <button
             type="button"
             className={`${styles.bellItemBtn} ${bell.open}`}
             onClick={() => {
              setOpen(false);
              if (reception) {
               const to = `${href}?item=${encodeURIComponent(item.id)}`;
               onNavigate?.(to);
               router.push(to);
              } else setSelected(item);
             }}
            >
             <strong>{item.title}</strong>
             {reception ? (
              <small>{[noticeWhen(item.createdAt, lang), noticeKind(item.templateRef, lang), noticeSeverity(item.severity, lang)].filter(Boolean).join(" · ")}</small>
             ) : (
              <>
               {/* An ordinary message: two lines here, the whole text in the drawer and on its page. An urgent or critical alert is never shortened. */}
               {bodyOf(item) && <p data-short={item.severity === "CRITICAL" || item.severity === "HIGH" || item.severity === "URGENT" ? undefined : ""}>{bodyOf(item)}</p>}
               <div className={`${styles.bellMetaRow} ${bell.meta}`}>
                {noticeSeverity(item.severity, lang) && <span className={styles.bellSeverity} data-sev={item.severity}>{noticeSeverity(item.severity, lang)}</span>}
                <span>{noticeWhen(item.createdAt, lang)}</span>
                {item.department && <span>{departmentName(item.department,lang)}</span>}
               </div>
              </>
             )}
            </button>
           </div>
           {/* Reception: Mark read, as drawn. Every other role: Acknowledge, offered until the alert is acknowledged. */}
           {(reception ? !item.read : !item.acked) && (
            <button
             type="button"
             className={`${styles.bellCheck} ${bell.tick}`}
             aria-label={d ? `${d.markRead}${lang === "fr" ? " : " : ": "}${item.title}` : t.markRead}
             title={d?.markRead ?? t.markRead}
             disabled={acking.has(item.id)}
             aria-busy={acking.has(item.id)}
             onClick={() => void (reception ? markRead([item.id]) : markOne(item.id))}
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
       href={allHref}
       className={`${styles.bellFooterLink} ${bell.foot}`}
       onClick={() => {
        setOpen(false);
        onNavigate?.(allHref);
       }}
      >
       <span>{t.openInbox}</span>
       <ArrowRight size={16} aria-hidden="true" />
      </Link>
     </div>
    )}
   </div>

   {/* In front of the page as a native modal (page behind inert, Tab contained, focus returned); the drawer keeps its look. */}
   <InFrontDialog host open={selected !== null} onClose={() => setSelected(null)} title={selected?.title ?? t.heading} lang={lang} initialFocus="close">{({ requestClose }) => selected && (
    <div
     className={styles.alertDrawerBackdrop}
     role="presentation"
     onClick={(e) => {
      if (e.target === e.currentTarget) requestClose("backdrop");
     }}
    >
     <aside className={styles.alertDrawer} aria-label={selected.title} data-notification-drawer>
      <div className={styles.alertDrawerHead}>
       <div>
        {noticeSeverity(selected.severity, lang) && <span className={styles.bellSeverity} data-sev={selected.severity}>{noticeSeverity(selected.severity, lang)}</span>}
        <h2>{selected.title}</h2>
       </div>
       <button type="button" className={styles.searchDialogClose} aria-label={t.close} onClick={() => requestClose("close")}>
        <X size={20} aria-hidden="true" />
       </button>
      </div>
      <div className={styles.alertDrawerBody}>
       <p className={styles.alertDrawerSummary}>{bodyOf(selected) || selected.title}</p>
       {/* A message between staff has no patient and no unit: those lines are left out, never shown as a dash. */}
       <dl className={`${styles.alertDrawerGrid} ${bell.facts}`}>
        {selected.patientName && (
         <div>
          <dt>{t.patient}</dt>
          <dd>{selected.patientName}</dd>
         </div>
        )}
        {departmentName(selected.department,lang) && (
         <div>
          <dt>{t.department}</dt>
          <dd>{departmentName(selected.department,lang)}</dd>
         </div>
        )}
        <div>
         <dt>{t.status}</dt>
         <dd>{selected.acked ? t.acknowledged : selected.state === "ESCALATED" ? t.escalated : t.pending}</dd>
        </div>
        {selected.ackDeadlineAt && (
         <div>
          <dt>{t.sla}</dt>
          <dd className={bell.when}>
           <Clock size={16} aria-hidden="true" />
           {showTime(selected.ackDeadlineAt,{part:"time"})}
          </dd>
         </div>
        )}
       </dl>
      </div>
      {problem && <p className={styles.bellEmpty} role="alert">{problem}</p>}
      <div className={styles.alertDrawerActions}>
       {!selected.acked && (
        <button type="button" className={styles.alertDrawerPrimary} disabled={acking.has(selected.id)} aria-busy={acking.has(selected.id)} onClick={() => void markOne(selected.id)}>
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
         {/* "Clinical record" only when the notification is about a patient; a staff message names its page plainly. */}
         {selected.patientName ? <Stethoscope size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
         {selected.patientName ? t.openContext : t.openLinked}
        </Link>
       )}
       <Link
        href={detailOf(selected.id)}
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
   )}</InFrontDialog>
  </>
 );
}
