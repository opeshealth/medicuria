/**
 * SY-14: when a command is refused because the record changed after it was opened (HTTP 412, or 409 with a stale/conflict code), the
 * screen reloads the record and shows the shared banner instead of a generic refusal. Plain module so node tests can import it.
 */
export const STALE_TEXT={
 en:"Someone else changed this record after you opened it. The latest version is now shown. Check your changes against it, then submit again.",
 fr:"Quelqu'un d'autre a modifié ce dossier après son ouverture. La dernière version est affichée. Comparez vos modifications, puis soumettez à nouveau.",
} as const;
/** Error codes that mean "the record moved on". Other 409s (slot in use, bed occupied ...) remain refusals with their own reason. */
export const STALE_CODES:readonly string[]=["stale_version","stale_revision","stale_basis","stale_merge_basis","stale_impact_preview","conflict","version_conflict","policy_conflict","expected_version_mismatch","concurrent_update","policy_not_pending","already_decided"];
export function isStale(status:number,code?:string|null):boolean{
 return status===412||(status===409&&!!code&&STALE_CODES.includes(code));
}
