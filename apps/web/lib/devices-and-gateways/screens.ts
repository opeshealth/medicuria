/** The device screens and their names in English and French. */
export type Screen="M36-S01"|"M36-S02"|"M36-S03"|"M36-S04"|"M36-S05";
export const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M36-S01",en:"Device and gateway fleet",fr:"Parc d'appareils et passerelles"},
 {id:"M36-S02",en:"Device enrolment and mapping",fr:"Enrôlement et correspondance des appareils"},
 {id:"M36-S03",en:"Patient device association",fr:"Association patient-appareil"},
 {id:"M36-S04",en:"Device readings to check",fr:"Mesures d’appareils à vérifier"},
 {id:"M36-S05",en:"Gateway diagnostics",fr:"Diagnostic des passerelles"}
];
