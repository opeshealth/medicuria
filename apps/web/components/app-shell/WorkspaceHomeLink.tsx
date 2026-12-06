"use client";
import Link from "next/link";
import {ArrowLeft} from "lucide-react";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import styles from "./app-shell.module.css";

export function WorkspaceHomeLink({lang}:{lang:"en"|"fr"}){
 return <Link className={styles.workspaceReturn} href="/workforce#app-content" onClick={event=>workspaceNavigationIntent(event,"/workforce")}>
  <ArrowLeft size={20} strokeWidth={1.8} aria-hidden="true"/>
  <span>{lang==="fr"?"Retour à votre espace de travail":"Back to your workspace"}</span>
 </Link>;
}
