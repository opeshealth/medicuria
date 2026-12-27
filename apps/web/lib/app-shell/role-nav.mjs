/**
 * The role menus the shell uses: the designed menus of role-nav.json plus the hospital job menus of job-nav.json
 * (built by tools/build_job_menus.mjs from the menus of the accounts each job replaces). A menu grants nothing.
 * "like" names the designed profile a job menu behaves as when the home dashboard is chosen.
 */
import designed from "./role-nav.json" with {type:"json"};
import jobs from "./job-nav.json" with {type:"json"};
// The demo sign-ins for hospital titles use the menu of the account they copy.
import titles from "../demo-title-cards.json" with {type:"json"};
const roleNav={...designed,roles:{...designed.roles,...jobs.roles},personas:{...designed.personas,...jobs.personas,...Object.fromEntries(titles.map(card=>[card.persona,card.menu]))},homes:{...designed.homes,...jobs.homes},like:jobs.like??{}};
export default roleNav;
/** The designed profile whose dashboard this profile uses (itself unless it is a job menu). */
export function dashboardProfile(profile){return typeof profile==="string"&&Object.hasOwn(roleNav.like,profile)?roleNav.like[profile]:profile??null;}
