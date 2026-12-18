"use client";
import {useId,useMemo,useState} from "react";
import {
 Activity,Ambulance,Archive,ArrowRight,BadgeCheck,Banknote,BarChart3,BedDouble,Boxes,BriefcaseBusiness,Building2,CalendarDays,CheckCheck,ChevronDown,ClipboardCheck,Droplet,Eye,FileCheck,FileScan,FileSearch,FileSignature,FlaskConical,Globe,HandCoins,HeartHandshake,HeartPulse,History,Landmark,Microscope,Pill,Scale,ScanLine,ScrollText,Search,Settings,ShieldCheck,ShieldPlus,ShoppingCart,Stamp,Stethoscope,Syringe,UserCheck,UserCog,UserRound,Users,Utensils,Wallet,Wrench,X,Zap,type LucideIcon
} from "lucide-react";
import styles from "./login.module.css";

export type DemoRoleEntry = {
 readonly id: string;
 readonly en: string;
 readonly fr: string;
 readonly portal?: boolean;
 /** A hospital job (one sign-in per job); `second` is the second person of the same job, `like` the member card it takes its icon and tab from. */
 readonly job?: boolean;
 readonly second?: boolean;
 readonly like?: string;
};

type DeptId = "clinical" | "diagnostics" | "operations" | "governance" | "portal";

const ICONS: Record<string, LucideIcon> = {
 doctor: Stethoscope,
 "emergency-physician": HeartPulse,
 surgeon: Activity,
 anaesthetist: Activity,
 "theatre-nurse": Activity,
 "specialty-physician": Stethoscope,
 "specialty-clinician": Stethoscope,
 "second-doctor": FileSignature,
 "prescription-authorizer": FileSignature,
 "lab-orderer": FlaskConical,
 "imaging-orderer": ScanLine,
 "allergy-recorder": ShieldPlus,
 "allergy-checker": ShieldCheck,
 "transfusion-physician": Activity,
 "receiving-clinician": ScrollText,
 nurse: ClipboardCheck,
 "triage-nurse": HeartPulse,
 "medication-nurse": Syringe,
 "dose-witness": Eye,
 "care-planner": ClipboardCheck,
 "care-plan-checker": ShieldCheck,
 "theatre-receiver": Activity,
 "transfusion-nurse": Syringe,
 "ward-manager": BedDouble,
 "ward-clerk": BedDouble,
 "admission-approver": BadgeCheck,
 "theatre-booker": Activity,
 "theatre-emergency-approver": ShieldCheck,
 "theatre-config-maker": Activity,
 "theatre-config-checker": ShieldCheck,
 "specialty-config-maker": Stethoscope,
 "specialty-config-checker": ShieldCheck,
 "medication-config-maker": FileSignature,
 "medication-config-checker": ShieldCheck,
 "referral-clerk": ScrollText,
 "referral-authorizer": ShieldCheck,
 "referral-evidence-requester": ScrollText,
 "referral-evidence-issuer": ScrollText,
 patient: UserRound,
 "portal-support": UserCog,
 "portal-verifier": UserCheck,
 "portal-activator": ShieldCheck,
 "portal-admin": UserRound,
 pharmacist: Pill,
 "pharmacy-technician": Pill,
 "stock-approver": ShieldCheck,
 "lab-technician": FlaskConical,
 "lab-specimen-receiver": FlaskConical,
 "lab-verifier": CheckCheck,
 "lab-config-maker": FlaskConical,
 "lab-config-checker": ShieldCheck,
 radiographer: ScanLine,
 radiologist: FileScan,
 "radiologist-verifier": CheckCheck,
 "imaging-config-maker": ScanLine,
 "imaging-config-checker": ShieldCheck,
 "blood-bank-technician": Droplet,
 "blood-bank-reviewer": Microscope,
 "blood-bank-officer": Droplet,
 "blood-bank-senior-reviewer": ShieldCheck,
 receptionist: Users,
 "identity-verifier": BadgeCheck,
 scheduler: CalendarDays,
 "waitlist-coordinator": CalendarDays,
 "scheduling-supervisor": CalendarDays,
 accountant: Wallet,
 cashier: Banknote,
 "billing-approver": BadgeCheck,
 "billing-supervisor": Wallet,
 "prices-proposer": Wallet,
 "prices-approver": ShieldCheck,
 "insurance-clerk": Landmark,
 "claims-officer": Landmark,
 "payer-configurer": Landmark,
 "payer-activator": ShieldPlus,
 "claims-adjudicator": Scale,
 "adjudication-checker": FileSearch,
 "hr-manager": BriefcaseBusiness,
 "hr-officer": BriefcaseBusiness,
 "hr-approver": BriefcaseBusiness,
 "roster-planner": BriefcaseBusiness,
 "roster-reviewer": BriefcaseBusiness,
 "payroll-officer": Banknote,
 "payroll-approver": BadgeCheck,
 "labour-rules-maker": BriefcaseBusiness,
 "labour-rules-checker": ShieldCheck,
 "gate-attendant": BriefcaseBusiness,
 "credential-recorder": UserCog,
 "credential-verifier": ShieldCheck,
 procurement: ShoppingCart,
 "procurement-approver": ShieldCheck,
 buyer: ShoppingCart,
 "goods-receiver": ShoppingCart,
 "supplier-qualifier": ShoppingCart,
 stores: Boxes,
 "stores-clerk": Boxes,
 "stores-approver": ShieldCheck,
 "stores-supervisor": Boxes,
 facilities: Wrench,
 "asset-officer": Wrench,
 "asset-approver": ShieldCheck,
 "biomedical-technician": Wrench,
 "asset-manager": Wrench,
 "maintenance-approver": ShieldCheck,
 driver: Ambulance,
 "transport-desk": Ambulance,
 dispatcher: Ambulance,
 "transport-supervisor": Ambulance,
 dietitian: Utensils,
 "clinical-dietitian": Utensils,
 "diet-planner": Utensils,
 "diet-checker": ShieldCheck,
 "nutrition-approver": ShieldCheck,
 "kitchen-staff": Utensils,
 kitchen: Utensils,
 "meal-porter": Utensils,
 mortuary: Archive,
 "mortuary-attendant": Archive,
 "mortuary-intake": Archive,
 "mortuary-reviewer": ShieldCheck,
 "mortuary-authorizer": ShieldCheck,
 "mortuary-handover": Archive,
 "mortuary-custody": Archive,
 "custody-receiver": Archive,
 "mortality-reference": Archive,
 "mortuary-evidence-requester": Archive,
 "mortuary-evidence-issuer": Archive,
 "document-author": FileSearch,
 "template-approver": ShieldCheck,
 "hospital-director": Building2,
 statistician: BarChart3,
 "statistics-approver": BarChart3,
 "statistics-submitter": BarChart3,
 "analytics-engineer": BarChart3,
 "report-designer": BarChart3,
 "facility-admin": Building2,
 "facility-approver": ShieldCheck,
 "evidence-requester": Stamp,
 "evidence-issuer": FileCheck,
 "content-author": Scale,
 "content-clinical-reviewer": ShieldCheck,
 "content-policy-reviewer": ShieldCheck,
 "privacy-intake": ShieldCheck,
 "privacy-reviewer": ShieldCheck,
 "consent-clerk": ShieldCheck,
 "directive-maker": ShieldCheck,
 "directive-checker": ShieldCheck,
 "directive-activator": ShieldCheck,
 "privacy-evidence-requester": ShieldCheck,
 "privacy-evidence-issuer": ShieldCheck,
 "access-approver": ShieldCheck,
 auditor: History,
 "audit-reviewer": ScrollText,
 "audit-clerk": Stamp,
 "it-admin": Settings,
 "reliability-operator": Settings,
 "reliability-approver": ShieldCheck,
 "fleet-operator": ScrollText,
 "fleet-approver": ShieldCheck,
 "integration-engineer": FileCheck,
 "integration-approver": ShieldCheck,
 "integration-operator": FileCheck,
 "device-enrolment": HeartHandshake,
 "device-reviewer": ShieldCheck,
 "device-technician": HeartHandshake,
 "device-approver": ShieldCheck,
 "notification-composer": Zap,
 "notification-approver": ShieldCheck,
 "notification-recipient": Zap,
 "route-proposer": Zap,
 "route-activator": ShieldCheck,
 "offline-clerk": History,
 "offline-supervisor": History,
 "offline-checker": ShieldCheck,
 "offline-device-operator": History,
 "offline-device-verifier": ShieldCheck,
 "offline-contract-author": History,
 "programmes-coverage": HeartHandshake,
 "programmes-coverage-checker": ShieldCheck,
 "programmes-finance": HandCoins,
 "programmes-finance-checker": ShieldCheck,
 "programmes-surveillance": Activity,
 "programmes-surveillance-checker": ShieldCheck,
 "programmes-exchange-maker": Globe,
 "programmes-exchange-checker": ShieldCheck,
 "programmes-feedback-owner": Globe,
 "department-requester": Boxes,
 "occupational-health": BriefcaseBusiness,
 "payroll-accountant": Banknote,
 "payroll-director": Banknote,
 "payroll-hr-manager": BriefcaseBusiness,
 "payroll-staff-member": Banknote,
 "acting-director": Building2,
 "deputy-director": Building2,
 "programme-lead": Activity,
 "community-agent": Activity,
 "staff-phone": UserCog,
 "self-check-in": UserCog,
 midwife: Activity,
 "recovery-nurse": Activity,
 "sterilisation-technician": Activity,
 "imaging-reception": ScanLine,
 "staff-self-service": Zap,
};

const ROLE_DEPT: Record<string, DeptId> = {
 doctor: "clinical",
 "emergency-physician": "clinical",
 surgeon: "clinical",
 anaesthetist: "clinical",
 "theatre-nurse": "clinical",
 "specialty-physician": "clinical",
 "specialty-clinician": "clinical",
 "second-doctor": "clinical",
 "prescription-authorizer": "clinical",
 "lab-orderer": "diagnostics",
 "imaging-orderer": "diagnostics",
 "allergy-recorder": "clinical",
 "allergy-checker": "clinical",
 "transfusion-physician": "clinical",
 "receiving-clinician": "clinical",
 nurse: "clinical",
 "triage-nurse": "clinical",
 "medication-nurse": "clinical",
 "dose-witness": "clinical",
 "care-planner": "clinical",
 "care-plan-checker": "clinical",
 "theatre-receiver": "clinical",
 "transfusion-nurse": "clinical",
 "ward-manager": "clinical",
 "ward-clerk": "clinical",
 "admission-approver": "clinical",
 "theatre-booker": "clinical",
 "theatre-emergency-approver": "clinical",
 "theatre-config-maker": "clinical",
 "theatre-config-checker": "clinical",
 "specialty-config-maker": "clinical",
 "specialty-config-checker": "clinical",
 "medication-config-maker": "clinical",
 "medication-config-checker": "clinical",
 "referral-clerk": "clinical",
 "referral-authorizer": "clinical",
 "referral-evidence-requester": "clinical",
 "referral-evidence-issuer": "clinical",
 patient: "portal",
 "portal-support": "portal",
 "portal-verifier": "portal",
 "portal-activator": "portal",
 "portal-admin": "governance",
 pharmacist: "diagnostics",
 "pharmacy-technician": "diagnostics",
 "stock-approver": "diagnostics",
 "lab-technician": "diagnostics",
 "lab-specimen-receiver": "diagnostics",
 "lab-verifier": "diagnostics",
 "lab-config-maker": "diagnostics",
 "lab-config-checker": "diagnostics",
 radiographer: "diagnostics",
 radiologist: "diagnostics",
 "radiologist-verifier": "diagnostics",
 "imaging-config-maker": "diagnostics",
 "imaging-config-checker": "diagnostics",
 "blood-bank-technician": "diagnostics",
 "blood-bank-reviewer": "diagnostics",
 "blood-bank-officer": "diagnostics",
 "blood-bank-senior-reviewer": "diagnostics",
 receptionist: "operations",
 "identity-verifier": "operations",
 scheduler: "operations",
 "waitlist-coordinator": "operations",
 "scheduling-supervisor": "operations",
 accountant: "operations",
 cashier: "operations",
 "billing-approver": "operations",
 "billing-supervisor": "operations",
 "prices-proposer": "operations",
 "prices-approver": "governance",
 "insurance-clerk": "operations",
 "claims-officer": "operations",
 "payer-configurer": "operations",
 "payer-activator": "operations",
 "claims-adjudicator": "operations",
 "adjudication-checker": "operations",
 "hr-manager": "operations",
 "hr-officer": "operations",
 "hr-approver": "operations",
 "roster-planner": "operations",
 "roster-reviewer": "operations",
 "payroll-officer": "operations",
 "payroll-approver": "operations",
 "labour-rules-maker": "operations",
 "labour-rules-checker": "operations",
 "gate-attendant": "operations",
 "credential-recorder": "governance",
 "credential-verifier": "governance",
 procurement: "operations",
 "procurement-approver": "operations",
 buyer: "operations",
 "goods-receiver": "operations",
 "supplier-qualifier": "operations",
 stores: "operations",
 "stores-clerk": "operations",
 "stores-approver": "operations",
 "stores-supervisor": "operations",
 facilities: "operations",
 "asset-officer": "operations",
 "asset-approver": "operations",
 "biomedical-technician": "operations",
 "asset-manager": "operations",
 "maintenance-approver": "operations",
 driver: "operations",
 "transport-desk": "operations",
 dispatcher: "operations",
 "transport-supervisor": "operations",
 dietitian: "operations",
 "clinical-dietitian": "operations",
 "diet-planner": "operations",
 "diet-checker": "operations",
 "nutrition-approver": "operations",
 "kitchen-staff": "operations",
 kitchen: "operations",
 "meal-porter": "operations",
 mortuary: "operations",
 "mortuary-attendant": "operations",
 "mortuary-intake": "operations",
 "mortuary-reviewer": "operations",
 "mortuary-authorizer": "operations",
 "mortuary-handover": "operations",
 "mortuary-custody": "operations",
 "custody-receiver": "operations",
 "mortality-reference": "operations",
 "mortuary-evidence-requester": "operations",
 "mortuary-evidence-issuer": "operations",
 "document-author": "governance",
 "template-approver": "governance",
 "hospital-director": "governance",
 statistician: "governance",
 "statistics-approver": "governance",
 "statistics-submitter": "governance",
 "analytics-engineer": "governance",
 "report-designer": "governance",
 "facility-admin": "governance",
 "facility-approver": "governance",
 "evidence-requester": "governance",
 "evidence-issuer": "governance",
 "content-author": "governance",
 "content-clinical-reviewer": "governance",
 "content-policy-reviewer": "governance",
 "privacy-intake": "governance",
 "privacy-reviewer": "governance",
 "consent-clerk": "governance",
 "directive-maker": "governance",
 "directive-checker": "governance",
 "directive-activator": "governance",
 "privacy-evidence-requester": "governance",
 "privacy-evidence-issuer": "governance",
 "access-approver": "governance",
 auditor: "governance",
 "audit-reviewer": "governance",
 "audit-clerk": "governance",
 "it-admin": "governance",
 "reliability-operator": "governance",
 "reliability-approver": "governance",
 "fleet-operator": "governance",
 "fleet-approver": "governance",
 "integration-engineer": "governance",
 "integration-approver": "governance",
 "integration-operator": "governance",
 "device-enrolment": "governance",
 "device-reviewer": "governance",
 "device-technician": "governance",
 "device-approver": "governance",
 "notification-composer": "governance",
 "notification-approver": "governance",
 "notification-recipient": "governance",
 "route-proposer": "governance",
 "route-activator": "governance",
 "offline-clerk": "operations",
 "offline-supervisor": "operations",
 "offline-checker": "operations",
 "offline-device-operator": "operations",
 "offline-device-verifier": "operations",
 "offline-contract-author": "operations",
 "programmes-coverage": "governance",
 "programmes-coverage-checker": "governance",
 "programmes-finance": "governance",
 "programmes-finance-checker": "governance",
 "programmes-surveillance": "governance",
 "programmes-surveillance-checker": "governance",
 "programmes-exchange-maker": "governance",
 "programmes-exchange-checker": "governance",
 "programmes-feedback-owner": "governance",
 "department-requester": "operations",
 "occupational-health": "operations",
 "payroll-accountant": "operations",
 "payroll-director": "governance",
 "payroll-hr-manager": "operations",
 "payroll-staff-member": "operations",
 "acting-director": "governance",
 "deputy-director": "governance",
 "programme-lead": "governance",
 "community-agent": "governance",
 "staff-phone": "portal",
 "self-check-in": "portal",
 midwife: "clinical",
 "recovery-nurse": "clinical",
 "sterilisation-technician": "clinical",
 "imaging-reception": "diagnostics",
 "staff-self-service": "governance",
};

const DEPT_LABELS: Record<DeptId, { en: string; fr: string }> = {
 clinical: { en: "Clinical and wards", fr: "Clinique et services" },
 diagnostics: { en: "Diagnostics and pharmacy", fr: "Laboratoire, imagerie et pharmacie" },
 operations: { en: "Reception, billing and staff", fr: "Accueil, facturation et personnel" },
 governance: { en: "Management and IT", fr: "Direction et informatique" },
 portal: { en: "Patient portal", fr: "Portail patient" },
};

type TabKey = "quick" | DeptId | "all";
const TAB_ICONS: Record<TabKey, LucideIcon> = {
 quick: Zap,
 clinical: Stethoscope,
 diagnostics: FlaskConical,
 operations: BriefcaseBusiness,
 governance: Building2,
 portal: UserRound,
 all: Users,
};

const DEPT_ORDER: readonly DeptId[] = ["clinical", "diagnostics", "operations", "governance", "portal"];

const QUICK_ROLES = [
 "job-doctor",
 "job-nurse",
 "job-triagenurse",
 "job-receptionist",
 "job-surgeon",
 "job-pharmacist",
 "job-laboratoryscientist",
 "job-cashier",
 "job-hospitaldirector",
 "job-statistician",
 "patient",
];

const TABS: readonly TabKey[] = ["quick", ...DEPT_ORDER, "all"];
const deptOf = (role: DemoRoleEntry): DeptId => ROLE_DEPT[role.like ?? role.id] ?? "operations";
/**
 * Kept out of the lists until asked for: the second person of a job (needed only for an approval) and the single-step accounts the
 * jobs replace (kept for testing one step at a time). The patient portal is always shown.
 */
const isExtra = (role: DemoRoleEntry): boolean => role.job ? Boolean(role.second) : !role.portal;

export function LoginRolePicker({
 roles,
 locale,
 available,
 signInAsLabel,
}: {
 roles: readonly DemoRoleEntry[];
 locale: "en" | "fr";
 available: boolean;
 signInAsLabel: string;
}) {
 const fr = locale === "fr";
 const [query, setQuery] = useState("");
 const [dept, setDept] = useState<TabKey>("quick");
 const uid = useId();
 const searchId = `${uid}-search`;
 const panelId = `${uid}-panel`;
 const tabId = (key: TabKey) => `${uid}-tab-${key}`;

 const q = query.trim().toLowerCase();
 const hasQuery = Boolean(q);

 const quickList = useMemo(
  () => QUICK_ROLES.map((id) => roles.find((r) => r.id === id)).filter((r): r is DemoRoleEntry => !!r),
  [roles],
 );

 /** Roles of the chosen tab, before the approver and checker roles are taken out. */
 const inTab = useMemo(
  () => (dept === "quick" || dept === "all" ? roles : roles.filter((r) => deptOf(r) === dept)),
  [roles, dept],
 );
 /** What the fold-out holds: on Quick access every other account, elsewhere the second persons and test accounts of the tab. */
 const extras = useMemo(
  () => (dept === "quick" ? roles.filter((r) => !quickList.includes(r)) : inTab.filter(isExtra)),
  [roles, dept, quickList, inTab],
 );

 const shown = useMemo(() => {
  if (q) return roles.filter((r) => r.en.toLowerCase().includes(q) || r.fr.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
  if (dept === "quick") return quickList;
  return inTab.filter((r) => !isExtra(r));
 }, [roles, q, dept, quickList, inTab]);

 const grouped = useMemo(
  () => DEPT_ORDER.map((d) => ({ id: d, label: DEPT_LABELS[d][locale], items: shown.filter((r) => deptOf(r) === d) })).filter((g) => g.items.length > 0),
  [shown, locale],
 );

 const renderRoleButton = (role: DemoRoleEntry) => {
  const Icon = ICONS[role.like ?? role.id] ?? UserRound;
  return (
   <li key={role.id}>
    <form method="post" action="/api/operations/auth/demo-start">
     <input type="hidden" name="role" value={role.id} />
     <button
      type="submit"
      disabled={!available}
      className={styles.role}
      data-demo-role={role.id}
      aria-label={`${signInAsLabel} ${role[locale]}`}
     >
      <span className={styles.roleBadge} aria-hidden="true"><Icon className={styles.roleIcon} /></span>
      <span className={styles.roleLabel}>{role[locale]}</span>
      <ArrowRight className={styles.roleArrow} aria-hidden="true" />
     </button>
    </form>
   </li>
  );
 };

 const selectTab = (key: TabKey, focus = false) => {
  setQuery("");
  setDept(key);
  if (focus) document.getElementById(tabId(key))?.focus();
 };

 return (
  <div className={styles.pickerWrap} data-role-picker>
   <div className={styles.pickerSearch}>
    <label htmlFor={searchId}>{fr ? "Trouver un rôle" : "Find a role"}</label>
    <div className={styles.pickerSearchBox}>
     <Search aria-hidden="true" />
     <input
      id={searchId}
      type="search"
      value={query}
      autoComplete="off"
      onChange={(e) => setQuery(e.target.value)}
      placeholder={fr ? "Par exemple : médecin, accueil, patient" : "For example: doctor, reception, patient"}
     />
     {query && (
      <button type="button" onClick={() => setQuery("")} aria-label={fr ? "Effacer la recherche" : "Clear search"} className={styles.pickerClear}>
       <X aria-hidden="true" />
      </button>
     )}
    </div>
   </div>

   <div className={styles.deptFilter} role="tablist" aria-label={fr ? "Services" : "Departments"}>
    {TABS.map((tabKey, idx) => {
     const current = dept === tabKey;
     const TabIcon = TAB_ICONS[tabKey];
     const label = tabKey === "quick"
      ? (fr ? "Accès rapide" : "Quick access")
      : tabKey === "all"
      ? (fr ? "Tous les rôles" : "All roles")
      : DEPT_LABELS[tabKey][locale];
     return (
      <button
       key={tabKey}
       id={tabId(tabKey)}
       type="button"
       role="tab"
       aria-selected={current && !hasQuery}
       aria-controls={panelId}
       tabIndex={current ? 0 : -1}
       className={styles.deptTab}
       onClick={() => selectTab(tabKey)}
       onKeyDown={(e) => {
        if (e.key === "ArrowRight") { e.preventDefault(); selectTab(TABS[(idx + 1) % TABS.length], true); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); selectTab(TABS[(idx - 1 + TABS.length) % TABS.length], true); }
        else if (e.key === "Home") { e.preventDefault(); selectTab(TABS[0], true); }
        else if (e.key === "End") { e.preventDefault(); selectTab(TABS[TABS.length - 1], true); }
       }}
      >
       <TabIcon aria-hidden="true" />
       {label}
      </button>
     );
    })}
   </div>

   <div id={panelId} role="tabpanel" aria-labelledby={tabId(dept)} className={styles.pickerPanel}>
    <p className="visually-hidden" role="status">
     {fr ? `${shown.length} rôle(s) affiché(s)` : `${shown.length} role(s) shown`}
    </p>
    {!hasQuery && dept === "quick" ? (
     <div className={styles.deptGroup}>
      <h3 className={styles.subheading}>{fr ? "Rôles hospitaliers courants" : "Everyday hospital roles"}</h3>
      <ul className={styles.roles}>{quickList.map(renderRoleButton)}</ul>
     </div>
    ) : grouped.length === 0 ? (
     <p className={styles.pickerEmpty}>
      {fr ? "Aucun rôle ne correspond. Essayez un autre mot." : "No role matches. Try another word."}
     </p>
    ) : (
     grouped.map((g) => (
      <div key={g.id} className={styles.deptGroup}>
       <h3 className={styles.subheading}>
        {g.label} <small>({g.items.length})</small>
       </h3>
       <ul className={styles.roles}>{g.items.map(renderRoleButton)}</ul>
      </div>
     ))
    )}

    {!hasQuery && extras.length > 0 && (
     <details className={styles.deptMore} key={dept}>
      <summary className={`button-secondary ${styles.deptToggle}`}>
       <ChevronDown aria-hidden="true" />
       {dept === "quick"
        ? (fr ? `Tous les autres comptes (${extras.length})` : `All other accounts (${extras.length})`)
        : (fr ? `Deuxièmes personnes et comptes de test (${extras.length})` : `Second persons and test accounts (${extras.length})`)}
      </summary>
      <ul className={styles.roles}>{extras.map(renderRoleButton)}</ul>
     </details>
    )}
   </div>
  </div>
 );
}
