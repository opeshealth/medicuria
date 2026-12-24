/** What the colours mean: the same words on the page and on the printed poster. */
import type { Bi } from '../../spec';
import type { DocWire } from '../types';
import { say } from './common';

/** Colours of the hospital's own signs, so they stay the same in every theme. */
export const SWATCH: Record<string, string> = { red: '#B42318', orange: '#C2410C', yellow: '#F2C200', green: '#166534', blue: '#073656', grey: '#8A97A6', black: '#111111' };
export const GUIDE: { heading: Bi; rows: { colour: keyof typeof SWATCH; name: Bi; meaning: Bi }[] }[] = [
  {
    heading: 'Triage priority|Priorité au tri', rows: [
      { colour: 'red', name: 'Red|Rouge', meaning: 'Life at risk. Act now, do not leave the patient.|Vie en danger. Agir tout de suite, ne pas laisser le patient.' },
      { colour: 'orange', name: 'Orange|Orange', meaning: 'Very urgent. See within minutes.|Très urgent. Voir en quelques minutes.' },
      { colour: 'yellow', name: 'Yellow|Jaune', meaning: 'Urgent. Can wait a short time. Check again.|Urgent. Peut attendre un peu. Revoir.' },
      { colour: 'green', name: 'Green|Vert', meaning: 'Not urgent. Wait in turn.|Non urgent. Attendre son tour.' },
    ],
  },
  {
    heading: 'Mass casualty tags|Étiquettes en cas d’afflux massif', rows: [
      { colour: 'red', name: 'Red|Rouge', meaning: 'Treat first.|Traiter en premier.' }, { colour: 'yellow', name: 'Yellow|Jaune', meaning: 'Serious, can be delayed.|Grave, peut être différé.' },
      { colour: 'green', name: 'Green|Vert', meaning: 'Walking wounded.|Blessés pouvant marcher.' }, { colour: 'black', name: 'Black|Noir', meaning: 'Died, or cannot be saved with what is available.|Décédé, ou impossible à sauver avec les moyens présents.' },
    ],
  },
  {
    heading: 'On the screens of this app|Sur les écrans de l’application', rows: [
      { colour: 'red', name: 'Red|Rouge', meaning: 'Alert: allergy, danger, overdue, refused. Read it before anything else.|Alerte : allergie, danger, retard, refus. À lire avant tout.' },
      { colour: 'yellow', name: 'Amber|Ambre', meaning: 'Needs attention: due, waiting, low stock, expiring.|À suivre : à faire, en attente, stock bas, bientôt périmé.' },
      { colour: 'green', name: 'Green|Vert', meaning: 'Done, valid or normal.|Fait, valable ou normal.' },
      { colour: 'blue', name: 'Dark blue|Bleu foncé', meaning: 'A button or a link. It does something when tapped.|Un bouton ou un lien. Il agit quand on le touche.' },
      { colour: 'grey', name: 'Grey|Gris', meaning: 'Information only, or not available.|Simple information, ou indisponible.' },
    ],
  },
];
export const GUIDE_NOTE: Bi = 'Triage levels and their names are set by the hospital. Confirm this guide with your clinical lead. Other colour codes (waste bins, gas cylinders, tubes, wristbands) follow the hospital’s own protocol and are not listed here.|Les niveaux de tri et leurs noms sont fixés par l’hôpital. Faites confirmer ce guide par le responsable clinique. Les autres codes (poubelles, bouteilles de gaz, tubes, bracelets) suivent le protocole de l’hôpital et ne sont pas listés ici.';
export const poster: DocWire = {
  kind: 'doc',
  load: async (ctx) => ({
    head: ['Where|Où', 'Colour|Couleur', 'Meaning|Sens'],
    lines: GUIDE.flatMap((g) => g.rows.map((r) => [say(g.heading, ctx.lang), say(r.name, ctx.lang), say(r.meaning, ctx.lang)])),
    text: [say('Never act on colour alone: read the word beside it.|Ne jamais agir sur la couleur seule : lire le mot à côté.', ctx.lang), say(GUIDE_NOTE, ctx.lang)],
  }),
};
