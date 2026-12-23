/** How long a phone waits for an answer before it says there is none. The same 20 seconds as the app's gateway client and the M38 transport. */
export const ANSWER_LIMIT_MS = 20_000;

/** The result of `work`, or an error once `ms` have passed. The work itself is not stopped: a later answer is ignored, so a retry must keep its key. */
export function within<T>(work: Promise<T>, ms: number = ANSWER_LIMIT_MS): Promise<T> {
 let timer: ReturnType<typeof setTimeout> | undefined;
 const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("no_answer_in_time")), ms); });
 return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
