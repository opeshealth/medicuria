/** The drawing's echography measurement groups (ECHO in 8-imaging.html): label and unit only, never its sample values. */
export const ECHO:Record<string,[string,string,string,string][]>={
 Obstetric:[["Number of fetuses","Nombre de fœtus",""],["Presentation","Présentation",""],["Fetal heart rate","Fréquence cardiaque fœtale","bpm"],["Biparietal diameter","Diamètre bipariétal","mm"],["Head circumference","Périmètre crânien","mm"],["Abdominal circumference","Périmètre abdominal","mm"],["Femur length","Longueur fémorale","mm"],["Estimated gestational age","Âge gestationnel estimé","weeks"],["Estimated fetal weight","Poids fœtal estimé","g"],["Placenta position","Position du placenta",""],["Amniotic fluid index","Index de liquide amniotique","cm"]].map(([a,b,c])=>[a,b,c,c==="weeks"?"semaines":c]),
 Abdominal:[["Liver span","Flèche hépatique","mm"],["Gallbladder wall","Paroi vésiculaire","mm"],["Common bile duct","Voie biliaire principale","mm"],["Right kidney length","Longueur du rein droit","mm"],["Left kidney length","Longueur du rein gauche","mm"],["Spleen length","Longueur de la rate","mm"],["Aorta diameter","Diamètre de l’aorte","mm"],["Free fluid","Épanchement libre",""]].map(([a,b,c])=>[a,b,c,c]),
 "Cardiac echo":[["LV end-diastolic diameter","Diamètre télédiastolique du VG","mm"],["LV end-systolic diameter","Diamètre télésystolique du VG","mm"],["Ejection fraction","Fraction d’éjection","%"],["Septal thickness","Épaisseur septale","mm"],["Left atrium","Oreillette gauche","mm"],["TAPSE","TAPSE","mm"],["Aortic valve","Valve aortique",""],["Mitral valve","Valve mitrale",""],["Pericardium","Péricarde",""]].map(([a,b,c])=>[a,b,c,c]),
 "Small parts":[["Right lobe / side","Lobe / côté droit","mm"],["Left lobe / side","Lobe / côté gauche","mm"],["Isthmus","Isthme","mm"],["Nodules counted","Nodules comptés",""],["Largest nodule","Plus gros nodule","mm"],["Vascularity","Vascularisation",""]].map(([a,b,c])=>[a,b,c,c]),
 Doppler:[["Side examined","Côté examiné",""],["Common femoral vein","Veine fémorale commune",""],["Femoral vein","Veine fémorale",""],["Popliteal vein","Veine poplitée",""],["Calf veins","Veines du mollet",""],["Flow with augmentation","Flux à la manœuvre",""],["Reflux time","Temps de reflux","s"]].map(([a,b,c])=>[a,b,c,c]),
};
/** Measurement code the service stores for a drawn row (from its English label). */
export const measurementCode=(en:string)=>("m_"+en.toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"")).slice(0,64);
/** A stored measurement in words: the drawn label of its code, English or French. A code the drawing does not have is written as words. */
export function measurementLabel(code:string,lang:"en"|"fr"):string{
 for(const rows of Object.values(ECHO))for(const [en,fr] of rows)if(measurementCode(en)===code)return lang==="fr"?fr:en;
 return code.replace(/^m_/,"").replace(/_+/g," ").replace(/^./,c=>c.toUpperCase());
}
/** The unit as drawn for that code (weeks is "semaines" in French); a unit the drawing does not have is written as stored. */
export function measurementUnit(code:string,unit:string|null|undefined,lang:"en"|"fr"):string{
 for(const rows of Object.values(ECHO))for(const [en,,uen,ufr] of rows)if(measurementCode(en)===code&&uen===unit)return lang==="fr"?ufr:uen;
 return unit??"";
}
