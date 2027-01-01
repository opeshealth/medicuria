/** The head of a panel or page: its title on the left, its actions on the right, above the list. A page's create actions ("New ...",
 * "Add ...", "Propose ...") stand here and open their form in front; no form and no create button stands under a list
 * (AGENTS.md section 6; tests/page_actions_in_page_head_care.test.mjs). */
import type {LucideIcon} from "lucide-react";
import type {ReactNode} from "react";
import styles from "./panel-head.module.css";

export function PanelHead({children,actions}:{children:ReactNode;/** HeadAction buttons; nothing is drawn when there is none. */actions?:ReactNode}){
 return <div className={styles.head} data-panel-head="">
  <div className={styles.title}>{children}</div>
  {actions&&<div className="button-row" data-head-actions="">{actions}</div>}
 </div>;
}
/** One action of a head: an icon and its words. The main action of the page is filled, the others outlined. It opens a form in front. */
export function HeadAction({label,icon:Icon,onClick,primary=false,disabled=false,hook}:{label:string;icon:LucideIcon;onClick:()=>void;primary?:boolean;disabled?:boolean;
 /** A stable name for tests and for the page (data-head-action). */hook?:string}){
 return <button type="button" className={primary?"button-primary":"button-secondary"} aria-haspopup="dialog" disabled={disabled} data-head-action={hook} onClick={onClick}>
  <Icon aria-hidden="true"/><span>{label}</span>
 </button>;
}
