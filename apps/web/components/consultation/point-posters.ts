// Check-in point printouts (wall poster A4 and door card): the words and the facts they carry. Pure, so it is unit tested without a browser.
// Every value comes from the point, its door (calling service) and the hospital profile; nothing about a hospital is written here.

export type PosterLang="en"|"fr";
export type PosterStaff={role:string;displayName:string};
export type PosterPoint={nameEn:string;nameFr:string;department:string;staff:PosterStaff[];
 /** Block and floor of the point (calling service, V506); shown only when set. */
 block?:unknown;floor?:unknown;
 /** The floor's French name (hospital list of floors), printed small under the English one on the drawn sheets. */
 floorFr?:string|null};
export type PlaceCell={key:"block"|"floor"|"door";en:string;fr:string;value:string;valueFr?:string};

/** Both languages are printed on every sheet: a patient reads the one they know. */
export const POSTER_TEXT={
 block:{en:"Block",fr:"Bloc"},floor:{en:"Floor",fr:"Étage"},door:{en:"Door",fr:"Porte"},
 scan:{en:"Scan to get your queue number",fr:"Scannez pour obtenir votre numéro"},
 scanShort:{en:"Scan for your number",fr:"Scannez pour votre numéro"},
 noAccount:{en:"No account needed",fr:"Sans compte"},
 noPhone:{en:"No phone? Go to reception.",fr:"Pas de téléphone ? Allez à l’accueil."},
 doctor:{en:"Doctor",fr:"Médecin"},nurse:{en:"Nurse",fr:"Infirmier(e)"},
 qr:{en:"Check-in QR code",fr:"Code QR d’enregistrement"},
} as const;

const text=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():null;

/** Block, floor and door, in that order, for the ones that are known. A missing value is left out, never guessed. */
export function placeCells(point:PosterPoint,door:string|null|undefined):PlaceCell[]{
 const out:PlaceCell[]=[];
 const add=(key:PlaceCell["key"],v:unknown)=>{const s=text(v);if(s)out.push({key,...POSTER_TEXT[key],value:s});};
 add("block",point.block);add("floor",point.floor);add("door",door);
 const floorFr=text(point.floorFr),floor=out.find(c=>c.key==="floor");
 if(floor&&floorFr&&floorFr!==floor.value)floor.valueFr=floorFr;
 return out;
}

/** The doctor and the assisting nurse assigned to the point, by name, for the door card. Several of one role are joined. */
export function pointTeam(staff:PosterStaff[]):{doctor:string|null;nurse:string|null}{
 const names=(role:string)=>{const l=staff.filter(s=>s.role===role).map(s=>text(s.displayName)).filter((x):x is string=>!!x);return l.length?l.join(", "):null;};
 return {doctor:names("DOCTOR"),nurse:names("NURSE")};
}

/** A line in both languages: the reader's language first, the other one under it. */
export function bilingual(lang:PosterLang,key:keyof typeof POSTER_TEXT):[string,string]{
 const v=POSTER_TEXT[key];return lang==="fr"?[v.fr,v.en]:[v.en,v.fr];
}

/** The look of one sheet on paper; its page, its size and its black and white copy are the print engine's. The poster is A4, the door card stands on A5
 *  with a cut line. The [data-drawn] rules at the end are the reception drawing's sheet: a navy band with the names, icons over the place, a grey foot. */
export function sheetCss(kind:"poster"|"card"):string{
 const big=kind==="poster",ink="var(--print-ink)",brand="var(--navy)",muted="var(--print-muted)",rule="var(--border)";
 // Each rule stands under .mp-point, so it never reaches another part of the paper.
 return `.mp-point{padding:${big?"12mm":"10mm"};color:${ink}}
[data-sheet]{width:${big?"100%":"120mm"};${big?"min-height:270mm;":""}margin:0 auto;border:${big?"0":"0.4mm dashed "+muted};padding:${big?"0":"6mm"};text-align:center;display:flex;flex-direction:column;gap:${big?"7mm":"4mm"}}
[data-part=head]{display:flex;align-items:center;justify-content:center;gap:4mm;border-bottom:0.4mm solid ${rule};padding-bottom:${big?"4mm":"2mm"}}
[data-part=head] img{width:${big?"22mm":"12mm"};height:${big?"22mm":"12mm"};object-fit:contain}
[data-part=hospital]{font-size:${big?"20pt":"12pt"};font-weight:700;color:${brand};margin:0}
[data-part=department]{font-size:${big?"14pt":"10pt"};color:${muted};margin:0}
[data-part=name]{font-size:${big?"40pt":"20pt"};font-weight:700;color:${brand};line-height:1.15;margin:0}
[data-part=name-other]{font-size:${big?"24pt":"13pt"};margin:0}
[data-part=place]{display:flex;justify-content:center;border:0.4mm solid ${rule};border-radius:2mm}
[data-part=place]>div{flex:1 1 0;padding:${big?"4mm 2mm":"2mm 1mm"}}
[data-part=place]>div+div{border-left:0.4mm solid ${rule}}
[data-part=place-label]{display:block;font-size:${big?"13pt":"9pt"};color:${muted}}
[data-part=place-value]{display:block;font-size:${big?"48pt":"26pt"};font-weight:700;color:${brand};line-height:1.1;font-variant-numeric:tabular-nums}
[data-part=qr-row]{display:flex;flex-direction:${big?"column":"row"};align-items:center;justify-content:center;gap:4mm}
[data-part=qr]{width:${big?"110mm":"38mm"};height:auto;image-rendering:pixelated}
[data-part=scan]{font-size:${big?"22pt":"12pt"};font-weight:700;color:${brand};margin:0}
[data-part=scan-other]{font-size:${big?"17pt":"10pt"};margin:0}
[data-part=note]{font-size:${big?"13pt":"9pt"};color:${muted};margin:0}
[data-part=foot]{margin-top:auto;border-top:0.4mm solid ${rule};padding-top:4mm;font-size:16pt;font-weight:600}
[data-part=foot] p{margin:0}
[data-part=team]{border-top:0.4mm solid ${rule};padding-top:2mm;font-size:10pt;text-align:left}
[data-part=team] p{margin:0 0 1mm}
[data-part=address]{font-size:9pt;color:${muted};margin:0}
svg{width:1.1em;height:1.1em;vertical-align:-.15em}
[data-drawn]{padding:0;gap:0;border:0.3mm solid ${rule}}
[data-drawn] [data-part=band]{background:${brand};color:white;padding:${big?"8mm 10mm":"4mm 5mm"};}
[data-drawn] [data-part=band] p{margin:0}
[data-drawn] [data-part=hospital]{font-size:${big?"16pt":"10pt"};font-weight:400;color:white}
[data-drawn] [data-part=name]{font-size:${big?"36pt":"18pt"};color:white}
[data-drawn] [data-part=name-other]{font-size:${big?"22pt":"12pt"}}
[data-drawn] [data-part=body]{display:flex;flex-direction:column;gap:${big?"7mm":"4mm"};padding:${big?"8mm 10mm":"5mm"}}
[data-drawn] [data-part=place-value][data-floor]{font-size:${big?"22pt":"13pt"};line-height:1.2}
[data-drawn] [data-part=place-value-fr]{display:block;font-size:${big?"13pt":"9pt"};font-weight:400}
[data-drawn] [data-part=foot]{border-top:0.3mm solid ${rule};background:whitesmoke;padding:4mm;font-size:13pt;font-weight:400}`.replace(/^(?=\[|svg)/gm,".mp-point ");
}
