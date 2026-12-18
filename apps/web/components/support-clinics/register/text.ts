/** A value that differs by language is stored as English, a unit separator, then French. */
export const bi=(en:string,fr:string)=>en+"\u001f"+fr;
export const lg=(v:string,lang:"en"|"fr")=>v.includes("\u001f")?v.split("\u001f")[lang==="fr"?1:0]:v;
