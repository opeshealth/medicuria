export type SignIn={at:string;succeeded:boolean;device:string;address:string|null};
export function parseSignIns(body:unknown):SignIn[]|null;
