// Types only: the code and the reasons are in round-checks.mjs; a change there is made here too.
export const NOT_ASKED:Readonly<Record<"checkPain"|"checkPosition"|"checkToileting"|"checkPossessions"|"checkIvSite"|"checkSkinFalls",null>>;
export function checksWords(checks:Readonly<Record<string,boolean|null>>|null|undefined,lang:"en"|"fr"):string;
