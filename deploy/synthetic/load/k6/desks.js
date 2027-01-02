/**
 * What each of the nine desks asks the server when its page opens and while it stays open. Taken from the web app's own code (the file is named at
 * each desk); guard.test.mjs fails when an address is no longer in that code. Plain data and functions, no imports.
 *
 * share: how many of 100 signed-in people sit at this desk (an estimate, not a count of the hospital). jobs: the demo's job accounts.
 * read: {id, path, every}. every: seconds between two reads while the page is open; 0: only when the page opens.
 * then: further reads that need the first answer.
 */
const HOUR = 3600000;
/** The hospital's day, Africa/Douala (one hour before UTC all year). */
export function day(now) {
  const local = new Date(now + HOUR), date = local.toISOString().slice(0, 10);
  const start = Date.parse(date + "T00:00:00Z") - HOUR, iso = ms => encodeURIComponent(new Date(ms).toISOString().replace(".000Z", "Z"));
  return { date, month: date.slice(0, 8) + "01", span: "from=" + iso(start) + "&to=" + iso(start + 24 * HOUR), yesterday: "from=" + iso(start - 24 * HOUR) + "&to=" + iso(start) };
}
const r = (path, every = 30, more = {}) => ({ id: path.split("?")[0], path, every, ...more });
const rows = v => Array.isArray(v) ? v : [];
const ids = (list, key) => [...new Set(rows(list).map(x => x && x[key]).filter(x => /^[0-9a-f-]{36}$/i.test(String(x))))];

const QUEUE = "/api/clinical/triage/facility-queue?view=";
const queueView = (view, every = 30) => r(QUEUE + view, every, { id: QUEUE + view });
const BILLING = "/api/billing-and-cashier/proxy/";
const names = key => body => {
  const list = ids(body && body[key], "patientId").slice(0, 50);
  return list.length ? [r("/api/registry/proxy/names?ids=" + list.join(","), 0)] : [];
};
/** The unpaid list in parts of 200, one after the other, up to 1,000 rows (cx/data.tsx usePaged). */
const unpaid = (at, every) => r(BILLING + "worklists/unpaid?offset=" + at + "&limit=200", every, {
  then: body => at + 200 < 1000 && rows(body && body.items).length === 200 ? [unpaid(at + 200, 0)] : [],
});

/** Every page: the bell (components/app-shell/NotificationBell.tsx, lib/m37-client.ts). */
export const shell = () => [r("/api/operations/proxy/connectors/M37/inbox")];

export const DESKS = {
  // components/dashboards/office/ReceptionDesk.tsx, lib/dashboards/office.mjs
  reception: {
    share: 10, jobs: ["job-receptionist"],
    reads: d => [
      r("/api/clinical/triage/arrivals", 15, { then: names("arrivals") }), r("/api/clinical/triage/arrivals/queue", 15),
      r("/api/clinical/triage/consultation/points", 60), r("/api/registry/proxy/reception-settings", 0),
      r("/api/scheduling/proxy/appointments/day?" + d.span + "&limit=100"), r("/api/scheduling/proxy/waitlist/page?limit=100"),
      r("/api/registry/proxy/provisional-worklist"),
      // One search by name every two minutes at each desk. Every search is written to the audit log and limited per person and minute.
      r("/api/registry/proxy/search", 120, { post: { legalName: "TEST" } }),
    ],
  },
  // lib/dashboards/triage.mjs, components/dashboards/triage/emergency/useEmergencyReads.ts
  triage: {
    share: 8, jobs: ["job-triagenurse"],
    reads: () => [
      ...["FACILITY_QUEUE", "PENDING_REASSESSMENTS", "SAFETY_HOLDS", "PENDING_HANDOVERS", "AWAITING_PRIORITY", "AWAITING_ASSIGNMENT", "CONSULTATION_WAITING"].map(v => queueView(v)),
      r("/api/clinical/triage/acuity-labels", 0),
    ],
  },
  // lib/dashboards/doctor.mjs (the home view), components/dashboards/doctor/DoctorDashboard.tsx
  doctor: {
    share: 22, jobs: ["job-doctor", "job-specialistdoctor"],
    reads: d => [
      r("/api/clinical/triage/consultation/queue", 30, { patients: body => ids(body && body.entries, "patientId") }),
      r("/api/clinical/triage/consultation/queue/home-settings", 0),
      r("/api/scheduling/proxy/appointments/day?" + d.span + "&limit=50", 60), r("/api/lab/proxy/critical/open"),
      r("/api/lab/proxy/orders/status/WITH_RESULTS"), r("/api/imaging/proxy/worklists/results"), r("/api/imaging/proxy/critical-alerts?state=open"),
      r("/api/medication/proxy/worklist"), r("/api/referrals/proxy/page?limit=50"), queueView("FACILITY_QUEUE"),
      r("/api/clinical/observation-governance/alerts?limit=50"),
      r("/api/nursing/proxy/my-work-totals?" + d.span + "&zone=" + encodeURIComponent("Africa/Douala"), 0),
    ],
  },
  // lib/dashboards/nurse.mjs (home), components/dashboards/nurse/NurseDashboard.tsx
  nurse: {
    share: 28, jobs: ["job-nurse", "job-wardmanager"],
    reads: () => [
      r("/api/beds/proxy/occupancy", 30, { then: body => ids(body && body.wards, "wardId").slice(0, 1).map(w => r("/api/beds/proxy/board/" + w, 0, { id: "/api/beds/proxy/board/<ward>" })) }),
      queueView("FACILITY_QUEUE"), r("/api/dose-administration/proxy/worklist?page=0&size=100"), r("/api/clinical/observation-governance/alerts?limit=50"),
      r("/api/nursing/proxy/my-tasks?limit=100"), r("/api/nursing/proxy/my-handovers"), r("/api/medication/proxy/worklist", 0), r("/api/lab/proxy/orders", 0),
    ],
  },
  // lib/dashboards/diagnostics.mjs
  laboratory: {
    share: 8, jobs: ["job-laboratoryscientist", "job-laboratorymanager"],
    reads: () => [
      r("/api/lab/proxy/critical/open"), r("/api/lab/proxy/worklist"), r("/api/lab/proxy/lab-settings", 0),
      ...["REQUESTED", "ACCEPTED", "COLLECTED", "RECEIVED", "PROCESSED", "RECOLLECT_REQUIRED", "VERIFIED"].map(s => r("/api/lab/proxy/orders/status/" + s)),
    ],
  },
  imaging: {
    share: 6, jobs: ["job-radiographer", "job-radiologist"],
    reads: () => [
      r("/api/imaging/proxy/worklists/requests"), r("/api/imaging/proxy/worklists/acquisition"), r("/api/imaging/proxy/worklists/verification"),
      r("/api/imaging/proxy/critical-alerts?state=open"),
    ],
  },
  pharmacy: {
    share: 8, jobs: ["job-pharmacist", "job-pharmacytechnician"],
    reads: () => [
      r("/api/pharmacy/proxy/queue"), r("/api/pharmacy/proxy/exceptions"), r("/api/pharmacy/proxy/movements"), r("/api/pharmacy/proxy/stock"),
      r("/api/pharmacy/proxy/medicine-reference/active"), r("/api/pharmacy/proxy/dispenses"),
      r("/api/operations/proxy/M22/stores/reports/reorder?limit=100"), r("/api/operations/proxy/M22/stores/reports/expiry?limit=100"),
    ],
  },
  // components/billing-and-cashier/cx/CashierDesk.tsx: the open pay desk reads the unpaid list again every 4 seconds
  cashier: {
    share: 7, jobs: ["job-cashier"],
    reads: () => [
      unpaid(0, 4), r(BILLING + "shifts?status=OPEN"), r(BILLING + "worklists/consultation-fees?limit=1", 0), r(BILLING + "payments/totals?days=1", 0),
      r(BILLING + "config/currencies", 0), r(BILLING + "settings", 0), r(BILLING + "worklists/discount-requests", 0),
    ],
  },
  // components/analytics/director/data.tsx (home view), refreshed once a minute
  director: {
    share: 3, jobs: ["job-hospitaldirector", "job-medicaldirector"],
    reads: d => [
      ...["outpatient", "triage", "inpatient", "surgery", "finance"].map(a => r("/api/statistics/" + a + "?from=" + d.date + "&to=" + d.date + "&zone=" + encodeURIComponent("Africa/Douala"), 60)),
      r("/api/statistics/outpatient?from=" + d.month + "&to=" + d.date + "&zone=" + encodeURIComponent("Africa/Douala"), 60, { id: "/api/statistics/outpatient (month)" }),
      r("/api/operations/approvals-inbox", 60), r("/api/incidents/proxy/reports?scope=unit&limit=100", 60), r("/api/hr/proxy/rosters/awaiting-approval", 60),
      r("/api/operations/proxy/M29/emergency-status", 60), r("/api/operations/proxy/governance/money-summary?" + d.yesterday, 60),
      r("/api/operations/proxy/governance/complaints", 60), r("/api/operations/proxy/governance/actions", 60),
      r("/api/hr/proxy/staff-directory", 0), r("/api/pharmacy/proxy/stock", 60), r("/api/pharmacy/proxy/medicine-reference/active", 60),
    ],
  },
};
/** What the doctor's page asks once for each patient it has not shown yet (ten at most at a time). */
export const perPatient = id => [
  r("/api/registry/proxy/read/" + id, 0, { id: "/api/registry/proxy/read/<patient>" }),
  r("/api/allergies/proxy/summary/" + id, 0, { id: "/api/allergies/proxy/summary/<patient>" }),
];

/** The desk of each of `users` people: every desk at least once from nine people on, in a mixed order so that the start is mixed too. */
export function seats(users) {
  const keys = Object.keys(DESKS), given = {}, out = [];
  for (const k of keys) given[k] = 0;
  while (out.length < users) {
    const n = out.length;
    // First one of each, then always the desk that is furthest behind its share.
    const next = n < keys.length ? keys[n] : keys.reduce((a, b) => (DESKS[b].share * (n + 1) / 100 - given[b] > DESKS[a].share * (n + 1) / 100 - given[a] ? b : a));
    given[next]++;
    out.push(next);
  }
  return out;
}

/** hold: how long everybody works after the last person has signed in. The start is slow on purpose: staff sign-in accepts 120 tries a minute. */
export const SCENARIOS = {
  smoke: { users: 1 },
  normal: { users: 60, ramp: "2m", hold: "20m" },
  busy: { users: 90, ramp: "3m", hold: "20m" },
  peak: { users: 120, ramp: "4m", hold: "10m" },
  soak: { users: 60, ramp: "2m", hold: "60m" },
};
