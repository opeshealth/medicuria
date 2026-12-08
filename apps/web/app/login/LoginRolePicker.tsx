"use client";
import {useId,useMemo,useState} from "react";
import {
 Activity,Ambulance,Archive,ArrowRight,BadgeCheck,Banknote,BarChart3,BedDouble,Boxes,BriefcaseBusiness,
 Building2,CheckCheck,ChevronDown,ChevronUp,ClipboardCheck,Droplet,Eye,FileCheck,FileScan,FileSearch,FileSignature,
 FlaskConical,HandCoins,HeartHandshake,HeartPulse,History,Landmark,Microscope,Pill,Scale,
 ScanLine,ScrollText,Search,Settings,ShieldCheck,ShieldPlus,ShoppingCart,Stamp,Stethoscope,
 Syringe,UserCheck,UserCog,UserRound,Users,Utensils,Wallet,Wrench,X,Zap,type LucideIcon
} from "lucide-react";
import styles from "./login.module.css";

export type DemoRoleEntry = {
 readonly id: string;
 readonly en: string;
 readonly fr: string;
 readonly portal?: boolean;
};

type DeptId = "clinical" | "diagnostics" | "operations" | "governance" | "portal";

const ICONS: Record<string, LucideIcon> = {
 doctor: Stethoscope,
 "emergency-physician": HeartPulse,
 surgeon: Activity,
 "specialty-physician": Stethoscope,
 nurse: ClipboardCheck,
 "triage-nurse": HeartPulse,
 "prescription-authorizer": FileSignature,
 "dose-witness": Eye,
 "transfusion-nurse": Syringe,
 "transfusion-physician": Activity,
 "ward-manager": BedDouble,
 "ward-clerk": BedDouble,
 "admission-approver": BadgeCheck,
 pharmacist: Pill,
 "pharmacy-technician": Pill,
 "stock-approver": ShieldCheck,
 "lab-technician": FlaskConical,
 "lab-verifier": CheckCheck,
 "lab-config-maker": FlaskConical,
 "lab-config-checker": ShieldCheck,
 radiographer: ScanLine,
 radiologist: FileScan,
 "radiologist-verifier": CheckCheck,
 "blood-bank-technician": Droplet,
 "blood-bank-reviewer": Microscope,
 receptionist: Users,
 "identity-verifier": BadgeCheck,
 accountant: Wallet,
 cashier: Banknote,
 "billing-approver": BadgeCheck,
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
 procurement: ShoppingCart,
 stores: Boxes,
 facilities: Wrench,
 driver: Ambulance,
 dietitian: Utensils,
 mortuary: Archive,
 "hospital-director": Building2,
 statistician: BarChart3,
 "statistics-approver": BarChart3,
 "statistics-submitter": BarChart3,
 "facility-admin": Building2,
 "facility-approver": ShieldCheck,
 "evidence-requester": Stamp,
 "evidence-issuer": FileCheck,
 "it-admin": Settings,
 "reliability-approver": ShieldCheck,
 auditor: History,
 "audit-reviewer": ScrollText,
 "programmes-coverage": HeartHandshake,
 "programmes-finance": HandCoins,
 "programmes-surveillance": Activity,
 "portal-support": UserCog,
 "portal-verifier": UserCheck,
 "portal-activator": ShieldCheck,
 patient: UserRound,
};

const ROLE_DEPT: Record<string, DeptId> = {
 doctor: "clinical",
 "emergency-physician": "clinical",
 surgeon: "clinical",
 "specialty-physician": "clinical",
 nurse: "clinical",
 "triage-nurse": "clinical",
 "ward-manager": "clinical",
 "ward-clerk": "clinical",
 "admission-approver": "clinical",
 "prescription-authorizer": "clinical",
 "dose-witness": "clinical",
 "transfusion-nurse": "clinical",
 "transfusion-physician": "clinical",
 pharmacist: "diagnostics",
 "pharmacy-technician": "diagnostics",
 "stock-approver": "diagnostics",
 "lab-technician": "diagnostics",
 "lab-verifier": "diagnostics",
 "lab-config-maker": "diagnostics",
 "lab-config-checker": "diagnostics",
 radiographer: "diagnostics",
 radiologist: "diagnostics",
 "radiologist-verifier": "diagnostics",
 "blood-bank-technician": "diagnostics",
 "blood-bank-reviewer": "diagnostics",
 receptionist: "operations",
 "identity-verifier": "operations",
 accountant: "operations",
 cashier: "operations",
 "billing-approver": "operations",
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
 procurement: "operations",
 stores: "operations",
 facilities: "operations",
 driver: "operations",
 dietitian: "operations",
 mortuary: "operations",
 "hospital-director": "governance",
 statistician: "governance",
 "statistics-approver": "governance",
 "statistics-submitter": "governance",
 "facility-admin": "governance",
 "facility-approver": "governance",
 "evidence-requester": "governance",
 "evidence-issuer": "governance",
 "it-admin": "governance",
 "reliability-approver": "governance",
 auditor: "governance",
 "audit-reviewer": "governance",
 "programmes-coverage": "governance",
 "programmes-finance": "governance",
 "programmes-surveillance": "governance",
 "portal-support": "portal",
 "portal-verifier": "portal",
 "portal-activator": "portal",
 patient: "portal",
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
 "doctor",
 "nurse",
 "triage-nurse",
 "receptionist",
 "surgeon",
 "pharmacist",
 "lab-technician",
 "cashier",
 "hospital-director",
 "statistician",
 "statistics-approver",
 "statistics-submitter",
 "patient",
];

/** Second-person roles (approve, verify, witness, issue). Kept out of the lists until asked for, so the everyday roles are easy to find. */
const CHECKER_ROLE_RE = /(?:checker|verifier|approver|requester|issuer|reviewer|activator|witness|authorizer)$/i;
const TABS: readonly TabKey[] = ["quick", ...DEPT_ORDER, "all"];
const deptOf = (role: DemoRoleEntry): DeptId => ROLE_DEPT[role.id] ?? "operations";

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
 const [showAdvanced, setShowAdvanced] = useState(false);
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
 const advancedCount = useMemo(() => inTab.filter((r) => CHECKER_ROLE_RE.test(r.id)).length, [inTab]);

 const shown = useMemo(() => {
  if (q) return roles.filter((r) => r.en.toLowerCase().includes(q) || r.fr.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
  if (dept === "quick") return quickList;
  return showAdvanced ? inTab : inTab.filter((r) => !CHECKER_ROLE_RE.test(r.id));
 }, [roles, q, dept, quickList, inTab, showAdvanced]);

 const grouped = useMemo(
  () => DEPT_ORDER.map((d) => ({ id: d, label: DEPT_LABELS[d][locale], items: shown.filter((r) => deptOf(r) === d) })).filter((g) => g.items.length > 0),
  [shown, locale],
 );

 const renderRoleButton = (role: DemoRoleEntry) => {
  const Icon = ICONS[role.id] ?? UserRound;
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

    {!hasQuery && dept !== "quick" && advancedCount > 0 && (
     <button
      type="button"
      className={`button-secondary ${styles.deptToggle}`}
      aria-expanded={showAdvanced}
      aria-controls={panelId}
      onClick={() => setShowAdvanced((v) => !v)}
     >
      {showAdvanced ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
      {showAdvanced
       ? (fr ? `Masquer les rôles d’approbation et de vérification (${advancedCount})` : `Hide approver and checker roles (${advancedCount})`)
       : (fr ? `Afficher les rôles d’approbation et de vérification (${advancedCount})` : `Show approver and checker roles (${advancedCount})`)}
     </button>
    )}
   </div>
  </div>
 );
}
