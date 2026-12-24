// The hospital's own areas (duty room, wards, theatre and others) as its administrator named them.
// Types only: the code and the reasons are in areas.mjs; a change there is made here too.
export type AreaKind="DUTY_ROOM"|"OPD"|"IPD"|"EMERGENCY"|"THEATRE"|"MATERNITY"|"PAEDIATRICS"|"INTENSIVE_CARE"|"LABORATORY"|"IMAGING"|"PHARMACY"|"OTHER";
export type Area={code:string;kind:AreaKind;nameEn:string;nameFr:string;active:boolean;wardIds:string[];pointIds:string[];departmentIds:string[]};
export type DutyShift={staffId:string;familyName:string;staffNumber:string;templateCode:string;startsAt:string;endsAt:string};
export declare const KINDS:ReadonlyArray<Readonly<{kind:AreaKind;en:string;fr:string}>>;
export declare const MAX_AREAS:number,MAX_LINKS_PER_AREA:number,MAX_LINKS_TOTAL:number;
export declare function isKind(kind:unknown):kind is AreaKind;
export declare function kindLabel(kind:string,lang:"en"|"fr"):string;
export declare function areaName(area:Area,lang:"en"|"fr"):string;
export declare function slugOf(code:string):string;
export declare function codeFromSlug(slug:unknown):string|null;
export declare function areaHref(code:string):string;
export declare function readArea(v:unknown):Area|null;
export declare function readDisplay(v:unknown):{configured:boolean;areas:Area[]}|null;
export declare function readSettings(v:unknown):{version:number;areas:Area[];canEdit:boolean}|null;
export declare function firstProblem(areas:Area[]):{index:number;field:"code"|"kind"|"nameEn"|"nameFr"|"links"|"count"}|null;
export declare function codeFromName(name:unknown):string;
export declare function sortAreas(areas:Area[],lang:"en"|"fr"):Area[];
export declare function isMine(area:Area,mine:{pointIds:Iterable<string>;wardIds:Iterable<string>}):boolean;
export declare function onDutyNow(rosters:{status?:unknown;shifts?:unknown}[],now:number):DutyShift[];
export declare function rostersCovering(items:{id?:unknown;status?:unknown;periodStart?:unknown;periodEnd?:unknown}[],now:number):string[];
