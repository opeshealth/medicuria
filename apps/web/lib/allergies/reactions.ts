/**
 * The usual allergic reactions, in the words staff use, so that nobody is asked for a terminology system or a code. A reaction that is not in the
 * list is written in words and kept as OTHER with those words. The list only names reactions: it grades nothing and warns of nothing.
 */
export const REACTION_SYSTEM="urn:medicuria:allergy-reactions",OTHER_REACTION="OTHER";
type Words={en:string;fr:string};
export const REACTIONS:Readonly<Record<string,Words>>={
 RASH:{en:"Skin rash",fr:"Éruption cutanée"},ITCHING:{en:"Itching",fr:"Démangeaisons"},HIVES:{en:"Hives",fr:"Urticaire"},
 SWELLING:{en:"Swelling of the face, lips or tongue",fr:"Gonflement du visage, des lèvres ou de la langue"},
 BREATHING:{en:"Difficulty breathing or wheezing",fr:"Difficulté à respirer ou sifflement"},ANAPHYLAXIS:{en:"Anaphylaxis",fr:"Choc anaphylactique"},
 BLISTERS:{en:"Blisters or peeling skin",fr:"Cloques ou peau qui se décolle"},VOMITING:{en:"Nausea or vomiting",fr:"Nausées ou vomissements"},
 DIARRHOEA:{en:"Diarrhoea",fr:"Diarrhée"},FAINTING:{en:"Dizziness or fainting",fr:"Vertige ou évanouissement"},
};
type Reaction={system:string;code:string;display?:string|null};
const ours=(r:Reaction)=>r.system===REACTION_SYSTEM;
/** Written in words by the person who recorded it. */
export const inWords=(r:Reaction)=>ours(r)&&r.code===OTHER_REACTION;
/** What a person reads: our own word in their language, else the words recorded, and only a reaction recorded elsewhere without words shows its code. */
export const reactionName=(r:Reaction,lang:"en"|"fr"):string=>(ours(r)&&REACTIONS[r.code]?.[lang])||r.display||r.code;
