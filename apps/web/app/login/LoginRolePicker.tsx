import {Ambulance,Baby,Banknote,Bed,Building2,ConciergeBell,Droplet,FlaskConical,Flower2,Globe,HeartHandshake,Milk,MonitorCog,Package,Pill,ScanLine,Scissors,ShieldCheck,Siren,Stethoscope,Umbrella,UserRound,Users,Utensils,Wrench,type LucideIcon} from "lucide-react";
import type {SignInDepartment} from "../../lib/demo-login.mjs";
import {JobSearch,type JobSearchLabels} from "./JobSearch";
import styles from "./login.module.css";

/** One icon per department of demo-signin-departments.json. */
const ICONS: Readonly<Record<string, LucideIcon>> = {
 reception: ConciergeBell, emergency: Siren, consultations: Stethoscope, maternity: Baby, children: Milk, wards: Bed, theatre: Scissors,
 laboratory: FlaskConical, imaging: ScanLine, pharmacy: Pill, "blood-bank": Droplet, billing: Banknote, insurance: Umbrella, stores: Package,
 kitchen: Utensils, equipment: Wrench, transport: Ambulance, security: ShieldCheck, "human-resources": Users, management: Building2,
 "it-privacy": MonitorCog, mortuary: Flower2, programmes: HeartHandshake, "patient-portal": Globe,
};

/**
 * The job list: every job stands open under its department (owner 2026-12-27; in the closed drop-down of before, Maternity could not be seen).
 * One press posts the job to /api/operations/auth/demo-start. It is drawn on the server and works without JavaScript; only the search needs it.
 */
export function LoginRolePicker({groups, locale, available, labels}: {
 groups: readonly SignInDepartment[];
 locale: "en" | "fr";
 available: boolean;
 labels: JobSearchLabels;
}) {
 return (
  <JobSearch labels={labels}>
   <form method="post" action="/api/operations/auth/demo-start" className={styles.picker} data-role-picker>
    {groups.map((group) => {
     const Icon = ICONS[group.id] ?? UserRound, heading = "department-" + group.id;
     return (
      <div key={group.id} role="group" aria-labelledby={heading} className={styles.department} data-department={group.id}>
       <h3 id={heading}><Icon aria-hidden="true" />{group[locale]}</h3>
       <ul className={styles.jobList}>
        {group.roles.map((job) => (
         <li key={job.id} data-job-words={job.words}>
          <button type="submit" name="role" value={job.id} data-demo-role={job.id} disabled={!available} className={styles.job}>{job[locale]}</button>
         </li>
        ))}
       </ul>
      </div>
     );
    })}
   </form>
  </JobSearch>
 );
}
