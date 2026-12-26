/**
 * The fixed list of controlled medicines, by the beginning of a word of the name. The same list as the ward (clinical-core V1390) and the pharmacy service
 * (ControlledNames.java); tests/pharmacy_changed_medicine_and_controlled_names.test.mjs compares the three. The service decides: the screens and the imports only
 * say it beforehand. Tramadol, diazepam and phenobarbital are not on it: the hospital classifies those itself.
 */
export const CONTROLLED_NAMES=[
 "morphin","diamorphin","heroin","hydromorphon","oxymorphon","oxycodon","hydrocodon","dihydrocodein",
 "codein","ethylmorphin","pholcodin","fentanyl","sufentanil","alfentanil","remifentanil","carfentanil",
 "pethidin","meperidin","methadon","levomethadon","dextromoramid","piritramid","levorphanol","opium",
 "cocain","buprenorphin","pentazocin","amphetamin","amfetamin","dexamphetamin","dexamfetamin","lisdexamfetamin",
 "methylphenidat","secobarbital","pentobarbital","amobarbital","flunitrazepam","skenan","actiskenan","moscontin",
 "sevredol","oramorph","durogesic","actiq","abstral","instanyl","sufenta","rapifen",
 "ultiva","oxycontin","oxynorm","dilaudid","dolosal","dolantin","palfium","temgesic",
 "subutex","suboxone","fortal","ritalin",
];
/** True when a word of the name begins with one of the list, without regard to accents and capital letters. */
export function isControlledName(...names){
 return names.some(name=>String(name??"").normalize("NFD").replace(/\p{M}+/gu,"").toLowerCase().split(/[^a-z]+/).some(word=>CONTROLLED_NAMES.some(stem=>word.startsWith(stem))));
}
