"use client";
import {useMemo,useState} from "react";
import {
 Activity,Ambulance,Archive,ArrowRight,BadgeCheck,Banknote,BedDouble,Boxes,BriefcaseBusiness,
 Building2,CheckCheck,ClipboardCheck,Droplet,Eye,FileCheck,FileScan,FileSearch,FileSignature,
 FlaskConical,HandCoins,HeartHandshake,HeartPulse,History,Landmark,Microscope,Pill,Scale,
 ScanLine,ScrollText,Search,Settings,ShieldCheck,ShieldPlus,ShoppingCart,Stamp,Stethoscope,
 Syringe,UserCheck,UserCog,UserRound,Users,Utensils,Wallet,Wrench,X,type LucideIcon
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
 clinical: { en: "Clinical & Wards", fr: "Clinique & Services" },
 diagnostics: { en: "Diagnostics & Pharmacy", fr: "Labo, Radio & Pharmacie" },
 operations: { en: "Reception, Billing & HR", fr: "Accueil, Finances & RH" },
 governance: { en: "Management & IT", fr: "Direction & IT" },
 portal: { en: "Patient Portal", fr: "Portail Patient" },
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
 "patient",
];

 const CHECKER_ROLE_RE = /(?:checker|verifier|approver|requester|issuer|reviewer|activator|witness|authorizer)$/i;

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
 const [dept, setDept] = useState<"quick" | DeptId | "all">("quick");
 const [showAdvanced, setShowAdvanced] = useState(false);

 const quickList = useMemo(
  () => QUICK_ROLES.map((id) => roles.find((r) => r.id === id)).filter((r): r is DemoRoleEntry => !!r),
  [roles],
 );

 const hasQuery = Boolean(query.trim());
 const hiddenCheckerCount = useMemo(
  () => roles.filter((r) => CHECKER_ROLE_RE.test(r.id)).length,
  [roles],
 );

 const filtered = useMemo(() => {
  const q = query.trim().toLowerCase();
  return roles.filter((r) => {
   const d = ROLE_DEPT[r.id] ?? "operations";
   if (!q && dept !== "all" && dept !== "quick" && d !== dept) return false;
   if (!q && !showAdvanced && CHECKER_ROLE_RE.test(r.id)) return false;
   if (!q) return true;
   return r.en.toLowerCase().includes(q) || r.fr.toLowerCase().includes(q) || r.id.toLowerCase().includes(q);
  });
 }, [roles, query, dept, showAdvanced]);

 const grouped = useMemo(() => {
  return DEPT_ORDER.map((d) => ({
   id: d,
   label: DEPT_LABELS[d][locale],
   items: filtered.filter((r) => (ROLE_DEPT[r.id] ?? "operations") === d),
  })).filter((g) => g.items.length > 0);
 }, [filtered, locale]);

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
      <span className={styles.roleIcon} aria-hidden="true"><Icon size={18} /></span>
      <span className={styles.roleLabel}>{role[locale]}</span>
      <ArrowRight className={styles.roleArrow} size={16} aria-hidden="true" />
     </button>
    </form>
   </li>
  );
 };

 const tabs: readonly ("quick" | DeptId | "all")[] = ["quick", ...DEPT_ORDER, "all"];

 return (
  <div className={styles.pickerWrap} data-role-picker>
   <div className={styles.pickerSearchRow}>
    <div className={styles.pickerSearchBox}>
     <Search size={18} aria-hidden="true" />
     <input
      type="search"
      value={query}
      onChange={(e) => setQuery(e.target.value)}
      placeholder={fr ? "Rechercher un rôle (ex. médecin, accueil, patient)…" : "Search role (e.g. doctor, receptionist, patient)…"}
      aria-label={fr ? "Filtrer les comptes de démonstration" : "Filter staff roles"}
     />
     {query && (
      <button type="button" onClick={() => setQuery("")} aria-label={fr ? "Effacer" : "Clear"} className={styles.pickerClear}>
       <X size={16} aria-hidden="true" />
      </button>
     )}
    </div>
   </div>

   <div className={styles.deptFilter} role="tablist" aria-label={fr ? "Départements" : "Departments"}>
    {tabs.map((tabKey, idx, allTabs) => {
     const selected = !hasQuery && dept === tabKey;
     const move = (nextIdx: number) => {
      const target = allTabs[nextIdx];
      if (!target) return;
      setQuery("");
      setDept(target);
      const el = document.getElementById(`login-dept-tab-${target}`);
      el?.focus();
     };
     const label = tabKey === "quick"
      ? `${fr ? "Accès rapide" : "Quick access"} (${quickList.length})`
      : tabKey === "all"
      ? `${fr ? "Tous" : "All"} (${roles.length})`
      : DEPT_LABELS[tabKey][locale];
     return (
      <button
       key={tabKey}
       id={`login-dept-tab-${tabKey}`}
       type="button"
       role="tab"
       aria-selected={selected}
       aria-controls="role-picker-panel"
       tabIndex={selected ? 0 : -1}
       className={styles.deptTab}
       onClick={() => { setQuery(""); setDept(tabKey); }}
       onKeyDown={(e) => {
        if (e.key === "ArrowRight") { e.preventDefault(); move((idx + 1) % allTabs.length); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); move((idx - 1 + allTabs.length) % allTabs.length); }
        else if (e.key === "Home") { e.preventDefault(); move(0); }
        else if (e.key === "End") { e.preventDefault(); move(allTabs.length - 1); }
       }}
      >
       {label}
      </button>
     );
    })}
   </div>

   <div id="role-picker-panel" role="tabpanel">
    {!hasQuery && dept === "quick" ? (
     <div className={styles.deptGroup}>
      <h3 className={styles.subheading}>{fr ? "Rôles hospitaliers fréquents" : "Everyday hospital roles"}</h3>
      <ul className={styles.roles}>{quickList.map(renderRoleButton)}</ul>
     </div>
    ) : grouped.length === 0 ? (
     <p className={styles.pickerEmpty}>
      {fr ? "Aucun rôle ne correspond à cette recherche." : "No roles match your search."}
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

    {!hasQuery && dept !== "quick" && hiddenCheckerCount > 0 && (
     <div className={styles.deptGroup} style={{marginTop:"12px"}}>
      <button
       type="button"
       className={styles.deptToggle}
       aria-expanded={showAdvanced}
       onClick={() => setShowAdvanced((v) => !v)}
      >
       {showAdvanced
        ? (fr ? `Masquer les rôles vérificateurs / approbateurs (${hiddenCheckerCount})` : `Hide dual-control / checker roles (${hiddenCheckerCount})`)
        : (fr ? `Afficher tous les rôles vérificateurs / approbateurs (+${hiddenCheckerCount})` : `Show dual-control / checker roles (+${hiddenCheckerCount})`)}
      </button>
     </div>
    )}
   </div>
  </div>
 );
}
