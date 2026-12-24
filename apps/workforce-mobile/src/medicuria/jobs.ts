/**
 * The person's job, as the hospital's sign-in names it (claim medicuria_persona of the session token), with the desk it works at and the rights it
 * holds. Nobody chooses a job in the app. The list only decides what is shown: every service checks the person's own rights on every call.
 */
import { DEMO_GROUPS } from './demoAccounts';
import raw from './jobRights.generated.json';

/** `also`: other desks of the same job, offered in the menu. `home`: the working page of a job the phone drawing has no desk for. */
export type Job = { desk?: string; home?: string; also?: readonly string[]; rights: readonly string[] };
const JOBS = raw as Record<string, Job>;
/** The hospital's reviewer accounts: they may open the other jobs (switchRole.ts). The hospital decides it, this only says whom to ask for. */
export const isReviewer = (key: string | null | undefined): key is string => /^hospitalreviewer[2-5]?$/.test(key ?? '');
/** The technical reviewers (3 to 5) hold the same rights as the first one. */
const sameAs = (key: string) => (Object.hasOwn(JOBS, key) || !isReviewer(key) ? key : 'hospitalreviewer');
export const jobOf = (key: string | null | undefined): Job | null => (key && Object.hasOwn(JOBS, sameAs(key)) ? JOBS[sameAs(key)] : null);

/** The job's own name at its own desk ("Ward manager" works at the ward nurse's desk); null when the desk's name is the right one. */
export function jobTitle(key: string | null | undefined, desk: string | null | undefined): string | null {
  if (!desk || jobOf(key)?.desk !== desk) return null;
  const own = key?.replace(/\d+$/, ''), j = DEMO_GROUPS.flatMap((g) => g.jobs).find((x) => x.account === own);
  // The one job that shares a desk and is not on that list.
  return j ? `${j.en}|${j.fr}` : own === 'jobmedicaldirector' ? 'Medical director|Directeur médical' : null;
}

/** Every desk of the job, its own first. */
export const desksOf = (key: string | null | undefined): string[] => { const j = jobOf(key); return j?.desk ? [j.desk, ...(j.also ?? [])] : []; };

/** The job key of a session token the app has just received from the hospital; it is not kept as proof of anything. */
export function jobInToken(token: string): string | null {
  try {
    const body = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const v = (JSON.parse(decodeURIComponent(escape(atob(body)))) as { medicuria_persona?: unknown }).medicuria_persona;
    return typeof v === 'string' ? v : null;
  } catch { return null; }
}
