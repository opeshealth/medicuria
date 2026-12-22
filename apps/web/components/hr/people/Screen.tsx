"use client";
/** Client entry of each drawn HR page: the frame (language, role, dialogs) around one screen. */
import {Suspense} from "react";
import {PeopleFrame} from "./Frame";
import {AreaPage} from "./Hub";
import {MyDepartment} from "./MyDepartment";
import {WaitingPage,WorkHome} from "./Home";
import {ListPage} from "./ListPage";
import {RecordPage} from "./RecordPage";
import {Reports} from "./Reports";
import {StaffFile} from "./StaffFile";
import {StaffRegister} from "./StaffRegister";

export type Screen={kind:"home"}|{kind:"waiting"}|{kind:"reports"}|{kind:"register"}|{kind:"department"}|{kind:"area";id:string}|{kind:"list";key:string}|{kind:"record";key:string;id:string}|{kind:"file";id:string};
export function PeopleScreen({screen,profile}:{screen:Screen;profile:string|null}){
 return <PeopleFrame profile={profile} label="Human resources">
  <Suspense fallback={null}>
   {screen.kind==="home"?<WorkHome/>:screen.kind==="waiting"?<WaitingPage/>:screen.kind==="reports"?<Reports/>:screen.kind==="register"?<StaffRegister/>:screen.kind==="department"?<MyDepartment/>
    :screen.kind==="area"?<AreaPage areaId={screen.id}/>:screen.kind==="list"?<ListPage listKey={screen.key}/>:screen.kind==="record"?<RecordPage listKey={screen.key} id={screen.id}/>:<StaffFile id={screen.id}/>}
  </Suspense>
 </PeopleFrame>;
}