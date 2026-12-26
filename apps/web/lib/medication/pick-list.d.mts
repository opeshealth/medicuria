export type ListKind="unit"|"frequency"|"duration";
export function listFor<T extends {systemUri:string;name:string}>(lists:readonly T[],kind:ListKind|undefined):T|null;
