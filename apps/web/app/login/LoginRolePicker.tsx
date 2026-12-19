import {LogIn} from "lucide-react";
import styles from "./login.module.css";

export type DemoRoleEntry = {readonly id: string; readonly en: string; readonly fr: string};
export type DemoRoleGroup = {readonly drawing: string; readonly en: string; readonly fr: string; readonly roles: readonly DemoRoleEntry[]};

/**
 * Demo role sign-in (synthetic stack only): one labelled native drop-down, grouped by drawn dashboard (docs/drawings, owner 2026-12-19),
 * and one button. It posts the chosen role to the same /api/operations/auth/demo-start route as before.
 */
export function LoginRolePicker({
 groups,
 locale,
 available,
 labels,
}: {
 groups: readonly DemoRoleGroup[];
 locale: "en" | "fr";
 available: boolean;
 labels: {select: string; hint: string; submit: string};
}) {
 const first = groups.find((g) => g.roles.length > 0)?.roles[0]?.id;
 return (
  <form method="post" action="/api/operations/auth/demo-start" className={styles.picker} data-role-picker>
   <label htmlFor="demo-role" className={styles.pickerLabel}>{labels.select}</label>
   <p id="demo-role-hint" className={styles.pickerHint}>{labels.hint}</p>
   <div className={styles.pickerRow}>
    <select id="demo-role" name="role" required defaultValue={first} disabled={!available} aria-describedby="demo-role-hint" className={styles.pickerSelect}>
     {groups.filter((g) => g.roles.length > 0).map((g) => (
      <optgroup key={g.drawing} label={g[locale]} data-drawing={g.drawing}>
       {g.roles.map((r) => <option key={r.id} value={r.id} data-demo-role={r.id}>{r[locale]}</option>)}
      </optgroup>
     ))}
    </select>
    <button type="submit" className={styles.pickerSubmit} disabled={!available}>
     <LogIn aria-hidden="true" />{labels.submit}
    </button>
   </div>
  </form>
 );
}
