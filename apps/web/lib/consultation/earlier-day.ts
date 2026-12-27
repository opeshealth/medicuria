import {ticketOfEarlierDay} from "../dashboards/doctor.mjs";
import {facilityDayOf} from "../facility-profile";
import {homeRules} from "./home-rules";
/** Whether a waiting ticket is of an earlier day of this hospital. One rule for the mark in the list and for every "next patient" button; a page that uses it calls useHomeRules. */
export const ofEarlierDay=(row:{state:string;queuedAt?:string|null;calledAt?:string|null})=>ticketOfEarlierDay(row,Date.now(),facilityDayOf,homeRules().oldTicketHours);
