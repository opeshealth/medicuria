/**
 * The icon in front of a field label or a column heading, chosen from its words as the drawings do (FIELD in 3-nurse.html), in English and
 * French. The first rule that fits wins. Hidden from screen readers.
 */
import {AlertCircle,Building2,CalendarDays,CircleCheck,ClipboardList,Clock,Droplet,FileText,FlaskConical,GlassWater,Hash,History,KeyRound,MapPin,MousePointerClick,Pencil,Phone,Pill,Repeat,Route,ScanLine,Stethoscope,TriangleAlert,User,Users,type LucideIcon} from "lucide-react";
import {ActivityBeatIcon,BedIcon,HeartbeatIcon,LungsIcon,MessageIcon,NotesIcon,SadIcon,ScaleIcon,TemperatureIcon} from "./drawn-glyphs";
import s from "./word-icon.module.css";

const RULES:readonly (readonly [RegExp,LucideIcon])[]=[
 [/^actions?$/i,MousePointerClick],
 [/\bpin\b|password|mot de passe/i,KeyRound],
 [/scan|code\b|label number|étiquette/i,ScanLine],
 [/\bbeds?\b|\blits?\b|\bward\b/i,BedIcon],
 [/allerg|reaction|réaction|harm|préjudice|dommage/i,TriangleAlert],
 [/temp[ée]rature|\btemp\b/i,TemperatureIcon],
 [/\bpain\b|douleur/i,SadIcon],
 [/weight|height|poids|taille/i,ScaleIcon],
 [/spo|oxyg/i,Droplet],
 [/breathing|respiration|\brr\b|^fr \//i,LungsIcon],
 [/pressure|tension|\bsbp\b|\bpas\b/i,ActivityBeatIcon],
 [/pulse|pouls|\bhr\b|\bfc\b|vital|constantes|reading|mesure|news2|warning score|score/i,HeartbeatIcon],
 [/blood|sang|\bbag\b|poche/i,Droplet],
 [/why|reason|motif|raison|pourquoi|complaint|question|message|asked/i,MessageIcon],
 [/comment|note|detail|détail|instruction|remarque|consigne/i,NotesIcon],
 [/diagnos|problem|problème|assessment|conclusion|\btasks?\b|tâche|\borders?\b|prescription|what|quoi|handover|transmission|^in for/i,ClipboardList],
 [/medicine|médicament|dose|route|voie|amount|quantit|\bsite\b|volume/i,Pill],
 [/repeat|how often|often|fréquence|répét|times/i,Repeat],
 [/plan\b|goal|objectif|advice|conseil/i,Route],
 [/priority|priorité|urgen|severity|gravité|acuity/i,AlertCircle],
 [/history|antécédent/i,History],
 [/state|status|état|statut|outcome|résultat obtenu|check|vérif|review status|effect|effet/i,CircleCheck],
 [/date|days?\b|jour|duration|durée|review|révision|réévaluation/i,CalendarDays],
 [/time|heure|due|prévu|échéance|since|depuis|when|quand|late|retard|received|reçu|sent$|envoyé|given$|donné|shift|poste|valid|hour|onset|début/i,Clock],
 [/phone|téléphone/i,Phone],
 [/number|numéro|\bn°|\bid\b|mrn|matricule/i,Hash],
 [/test|examen|analy|result|résultat|sample|prélèvement|tube/i,FlaskConical],
 [/staff|personnel|team|équipe|\bwho\b|\bqui\b|by$|par$|given to|confié|assign|attribu|pass (it )?to|colleague|collègue/i,Users],
 [/patient|surname|\bnom\b|\bname/i,User],
 [/fluid|liquide|drink/i,GlassWater],
 [/examination|finding|doctor|médecin|clinician|clinicien/i,Stethoscope],
 [/where|\boù\b|place|lieu|area/i,MapPin],
 [/from|service|\bto\b|with|vers\b|department|supplied|fourni/i,Building2],
 [/document|type|paper|papier|platform|plateforme|field|champ|value|valeur|source|kind|genre/i,FileText],
];
/** The icon for these words. A label no rule knows gets the drawing's pencil. */
export const iconFor=(words:string):LucideIcon=>RULES.find(([r])=>r.test(words.trim()))?.[1]??Pencil;
export function WordIcon({words}:{words:string}){const I=iconFor(words);return <I aria-hidden="true" className={s.word} data-word-icon=""/>;}
