export type RoomStaff={staff?:readonly {role:string}[]|null;doctorAssigned?:boolean};
type Room=RoomStaff&{pointId:string;nameEn:string;nameFr:string;department?:string|null};
export function hasDoctor(room:RoomStaff|null|undefined):boolean|null;
export function doctorRoomsFirst<R extends RoomStaff>(rooms:readonly R[]):R[];
export function withRoomStaff<R extends {pointId:string}>(rooms:readonly R[],points:readonly (RoomStaff&{pointId:string})[]|null|undefined):(R&RoomStaff)[];
export function usualRoom(rooms:readonly Room[]|null|undefined,asked?:string|null,emergency?:boolean):string;
export function roomLabel(room:Room,lang:string):string;
export function roomWarning(rooms:readonly Room[]|null|undefined,chosen:string|null|undefined,lang:string):string;
export function sexWarning(rooms:readonly Room[]|null|undefined,chosen:string|null|undefined,sex:string|null|undefined,lang:string):string;
