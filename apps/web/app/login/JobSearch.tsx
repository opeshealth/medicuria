"use client";
import {useRef,useState,type ReactNode} from "react";
import {Search} from "lucide-react";
import {matchesJob} from "../../lib/demo-job-search.mjs";
import styles from "./login.module.css";

export type JobSearchLabels = {search: string; hint: string; none: string; one: string; many: string};

/**
 * The search box over the job list. The list is the server's own HTML and never drawn again here: typing only hides what does not match, so
 * this script holds no job and no second name. The box stands outside the form, so Enter never signs anybody in.
 */
export function JobSearch({labels, children}: {labels: JobSearchLabels; children: ReactNode}) {
 const list = useRef<HTMLDivElement>(null);
 const [found, setFound] = useState("");
 const filter = (query: string) => {
  let count = 0;
  for (const department of list.current?.querySelectorAll<HTMLElement>("[data-department]") ?? []) {
   let here = 0;
   for (const job of department.querySelectorAll<HTMLElement>("[data-job-words]")) {
    const match = matchesJob(query, job.dataset.jobWords ?? "");
    job.hidden = !match;
    if (match) here++;
   }
   department.hidden = here === 0;
   count += here;
  }
  setFound(!query.trim() ? "" : count === 0 ? labels.none : count === 1 ? labels.one : labels.many.replace("{n}", String(count)));
 };
 return (
  <div className={styles.jobs}>
   <div className={styles.search}>
    <label htmlFor="job-search" className={styles.searchLabel}>{labels.search}</label>
    <p id="job-search-hint" className={styles.searchHint}>{labels.hint}</p>
    <div className={styles.searchBox}>
     <Search aria-hidden="true" />
     <input id="job-search" type="search" autoComplete="off" spellCheck={false} enterKeyHint="search" aria-describedby="job-search-hint" onChange={(event) => filter(event.target.value)} />
    </div>
    <p role="status" className={styles.searchFound} data-job-found>{found}</p>
   </div>
   <div ref={list}>{children}</div>
  </div>
 );
}
