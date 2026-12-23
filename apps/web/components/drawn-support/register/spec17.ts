/* Generated from the drawing's own register data (labels, states, steps, fields; no sample rows or names). Do not edit by hand. */
import type {RegSpec} from "./types";
export const SPEC17:RegSpec={
 "dw": 17,
 "key": "claimsmoves",
 "setters": [
  "billing",
  "director"
 ],
 "done": [
  "DONE",
  "CLOSED",
  "REJECTED"
 ],
 "states": {
  "QUEUED": {
   "l": {
    "en": "Waiting to send",
    "fr": "En file"
   },
   "tone": "warn"
  },
  "OPEN": {
   "l": {
    "en": "Open",
    "fr": "Ouvert"
   },
   "tone": "warn"
  },
  "NEW": {
   "l": {
    "en": "New",
    "fr": "Nouveau"
   },
   "tone": "warn"
  },
  "PENDING": {
   "l": {
    "en": "Waiting for a second person",
    "fr": "En attente"
   },
   "tone": "warn"
  },
  "OK": {
   "l": {
    "en": "Accepted",
    "fr": "Accepté"
   },
   "tone": "ok"
  },
  "ACTIVE": {
   "l": {
    "en": "Active",
    "fr": "Actif"
   },
   "tone": "ok"
  },
  "PROGRESS": {
   "l": {
    "en": "In progress",
    "fr": "En cours"
   },
   "tone": "rou"
  },
  "SENT": {
   "l": {
    "en": "Sent",
    "fr": "Envoyé"
   },
   "tone": "rou"
  },
  "DONE": {
   "l": {
    "en": "Done",
    "fr": "Fait"
   },
   "tone": "ok"
  },
  "CLOSED": {
   "l": {
    "en": "Closed",
    "fr": "Clos"
   },
   "tone": "ok"
  },
  "REJECTED": {
   "l": {
    "en": "Refused",
    "fr": "Refusé"
   },
   "tone": "urg"
  },
  "HELD": {
   "l": {
    "en": "Held",
    "fr": "Retenu"
   },
   "tone": "urg"
  },
  "ALERT": {
   "l": {
    "en": "Needs action now",
    "fr": "Urgent"
   },
   "tone": "urg"
  },
  "OFF": {
   "l": {
    "en": "Not in use",
    "fr": "Hors service"
   },
   "tone": "rou"
  }
 },
 "roles": [
  {
   "id": "billing",
   "l": {
    "en": "Insurance officer",
    "fr": "Agent d’assurance"
   },
   "menu": [
    "payers",
    "eligibility",
    "preauth",
    "tracking",
    "claims",
    "submissions",
    "appeals"
   ]
  },
  {
   "id": "director",
   "l": {
    "en": "Hospital director",
    "fr": "Directeur"
   },
   "menu": [
    "tripcost",
    "payers",
    "claims",
    "appeals"
   ]
  },
  {
   "id": "doctor",
   "l": {
    "en": "Doctor",
    "fr": "Médecin"
   },
   "menu": [
    "preauth",
    "rprep",
    "rworklist",
    "raccept",
    "rfollow"
   ]
  },
  {
   "id": "coord",
   "l": {
    "en": "Referral coordinator",
    "fr": "Coordinatrice des références"
   },
   "menu": [
    "rworklist",
    "rprep",
    "raccept",
    "rhandover",
    "rfollow",
    "trequest"
   ]
  },
  {
   "id": "dispatch",
   "l": {
    "en": "Transport dispatcher",
    "fr": "Régulateur"
   },
   "menu": [
    "board",
    "trequest",
    "assign",
    "trips",
    "exceptions",
    "fleet",
    "tripcost"
   ]
  },
  {
   "id": "crew",
   "l": {
    "en": "Ambulance crew",
    "fr": "Équipage"
   },
   "menu": [
    "board",
    "trips",
    "exceptions",
    "checks",
    "tripcost"
   ]
  }
 ],
 "screens": [
  {
   "id": "payers",
   "n": {
    "en": "Payers and plans",
    "fr": "Assureurs et régimes"
   },
   "sub": {
    "en": "Coverage rules by plan.",
    "fr": "Règles de couverture."
   },
   "icon": "building-bank",
   "pre": "PAY",
   "start": "ACTIVE",
   "create": {
    "l": {
     "en": "New payer or plan",
     "fr": "Nouveau régime"
    },
    "by": [
     "billing"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Payer",
      "fr": "Assureur"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Plan",
      "fr": "Régime"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Covers",
      "fr": "Couvre"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Patient share (%)",
      "fr": "Ticket modérateur"
     },
     "t": "number",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Exclusions",
      "fr": "Exclusions"
     },
     "t": "area",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Suspend",
      "fr": "Suspendre"
     },
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "OFF",
     "by": [
      "billing",
      "director"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Reactivate",
      "fr": "Réactiver"
     },
     "icon": "arrow-right",
     "from": [
      "OFF"
     ],
     "to": "ACTIVE",
     "by": [
      "director"
     ],
     "second": true,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "eligibility",
   "n": {
    "en": "Eligibility",
    "fr": "Vérification des droits"
   },
   "sub": {
    "en": "Is the patient covered on the date of care?",
    "fr": "Le patient est-il couvert ?"
   },
   "icon": "id-badge",
   "pre": "ELG",
   "start": "NEW",
   "create": {
    "l": {
     "en": "Check eligibility",
     "fr": "Vérifier"
    },
    "by": [
     "billing"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Patient record",
      "fr": "Dossier"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Payer",
      "fr": "Assureur"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Policy number",
      "fr": "Police"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Beneficiary",
      "fr": "Bénéficiaire"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Valid from",
      "fr": "Du"
     },
     "t": "date",
     "r": true
    },
    {
     "k": "f5",
     "l": {
      "en": "Valid to",
      "fr": "Au"
     },
     "t": "date",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Record covered",
      "fr": "Couvert"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "OK",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Record not covered",
      "fr": "Non couvert"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "REJECTED",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "preauth",
   "n": {
    "en": "Authorisation requests",
    "fr": "Demandes de prise en charge"
   },
   "sub": {
    "en": "Services, clinical support, estimate and dates.",
    "fr": "Actes, justificatif, devis, dates."
   },
   "icon": "file-check",
   "pre": "PA",
   "start": "NEW",
   "create": {
    "l": {
     "en": "New request",
     "fr": "Nouvelle demande"
    },
    "by": [
     "billing",
     "doctor"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Patient record",
      "fr": "Dossier"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Payer",
      "fr": "Assureur"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Services asked",
      "fr": "Actes demandés"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Clinical reason",
      "fr": "Motif clinique"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Estimate ({currency})",
      "fr": "Devis"
     },
     "t": "number",
     "r": true
    },
    {
     "k": "f5",
     "l": {
      "en": "Wanted date",
      "fr": "Date souhaitée"
     },
     "t": "date",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Send to payer",
      "fr": "Envoyer"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "SENT",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Payer approved",
      "fr": "Accord"
     },
     "icon": "check",
     "from": [
      "SENT"
     ],
     "to": "OK",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "l": {
      "en": "Payer refused",
      "fr": "Refus"
     },
     "icon": "x",
     "from": [
      "SENT"
     ],
     "to": "REJECTED",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "tracking",
   "n": {
    "en": "Authorisation tracking",
    "fr": "Suivi des accords"
   },
   "sub": {
    "en": "Deadlines, limits and denials.",
    "fr": "Échéances et plafonds."
   },
   "icon": "clock",
   "pre": "AT",
   "start": "PROGRESS",
   "create": {
    "l": {
     "en": "Follow a request",
     "fr": "Suivre"
    },
    "by": [
     "billing"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Request",
      "fr": "Demande"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Answer due",
      "fr": "Réponse attendue"
     },
     "t": "date",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Approved limit ({currency})",
      "fr": "Plafond"
     },
     "t": "number",
     "r": false
    },
    {
     "k": "f3",
     "l": {
      "en": "Valid until",
      "fr": "Valable jusqu’au"
     },
     "t": "date",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Chase the payer",
      "fr": "Relancer"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Record the answer",
      "fr": "Noter la réponse"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "claims",
   "n": {
    "en": "Claim preparation",
    "fr": "Préparation des factures assurance"
   },
   "sub": {
    "en": "Encounter, codes, charges and evidence.",
    "fr": "Séjour, codes, lignes, pièces."
   },
   "icon": "receipt",
   "pre": "CLM",
   "start": "NEW",
   "create": {
    "l": {
     "en": "New claim",
     "fr": "Nouvelle facture"
    },
    "by": [
     "billing"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Patient record",
      "fr": "Dossier"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Payer",
      "fr": "Assureur"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Encounter",
      "fr": "Épisode"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Diagnosis code",
      "fr": "Code diagnostic"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Itemised charges",
      "fr": "Lignes"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f5",
     "l": {
      "en": "Total ({currency})",
      "fr": "Total"
     },
     "t": "number",
     "r": true
    },
    {
     "k": "f6",
     "l": {
      "en": "Authorisation reference",
      "fr": "Accord"
     },
     "t": "text",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Check the claim",
      "fr": "Contrôler"
     },
     "icon": "check",
     "from": [
      "NEW"
     ],
     "to": "PENDING",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Approve for sending",
      "fr": "Valider"
     },
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "OK",
     "by": [
      "director",
      "billing"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a2",
     "l": {
      "en": "Send back",
      "fr": "Renvoyer"
     },
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "NEW",
     "by": [
      "director",
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "submissions",
   "n": {
    "en": "Submission and answers",
    "fr": "Envois et réponses"
   },
   "sub": {
    "en": "The exact version sent is kept.",
    "fr": "La version envoyée est conservée."
   },
   "icon": "send",
   "pre": "SUB",
   "start": "SENT",
   "create": {
    "l": {
     "en": "Record a submission",
     "fr": "Noter un envoi"
    },
    "by": [
     "billing"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Claim",
      "fr": "Facture"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Version",
      "fr": "Version"
     },
     "t": "number",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Sent on",
      "fr": "Envoyée le"
     },
     "t": "date",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Payer answer",
      "fr": "Réponse"
     },
     "t": "area",
     "r": false
    },
    {
     "k": "f4",
     "l": {
      "en": "Paid ({currency})",
      "fr": "Payé"
     },
     "t": "number",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Paid in full",
      "fr": "Payée"
     },
     "icon": "arrow-right",
     "from": [
      "SENT"
     ],
     "to": "DONE",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Partly paid or refused",
      "fr": "Partielle ou refusée"
     },
     "icon": "x",
     "from": [
      "SENT"
     ],
     "to": "ALERT",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "l": {
      "en": "Correct and send again",
      "fr": "Corriger et renvoyer"
     },
     "icon": "arrow-right",
     "from": [
      "ALERT"
     ],
     "to": "SENT",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "appeals",
   "n": {
    "en": "Appeals and settlement",
    "fr": "Recours et règlement"
   },
   "sub": {
    "en": "Grounds, evidence, amount and payment.",
    "fr": "Motifs, preuves, montant."
   },
   "icon": "gavel",
   "pre": "APL",
   "start": "NEW",
   "create": {
    "l": {
     "en": "New appeal",
     "fr": "Nouveau recours"
    },
    "by": [
     "billing"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Claim",
      "fr": "Facture"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Refused items",
      "fr": "Lignes refusées"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Grounds",
      "fr": "Motifs"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Amount claimed ({currency})",
      "fr": "Montant"
     },
     "t": "number",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Send appeal",
      "fr": "Envoyer"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "SENT",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Won",
      "fr": "Accepté"
     },
     "icon": "arrow-right",
     "from": [
      "SENT"
     ],
     "to": "DONE",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "l": {
      "en": "Lost, write off asked",
      "fr": "Rejeté, abandon demandé"
     },
     "icon": "arrow-right",
     "from": [
      "SENT"
     ],
     "to": "PENDING",
     "by": [
      "billing"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "l": {
      "en": "Approve write-off",
      "fr": "Approuver l’abandon"
     },
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "CLOSED",
     "by": [
      "director"
     ],
     "second": true,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "rworklist",
   "n": {
    "en": "Referral worklist",
    "fr": "Références à traiter"
   },
   "sub": {
    "en": "Urgency, destination and answer deadline.",
    "fr": "Urgence, destination, délai."
   },
   "icon": "list-check",
   "pre": "RFL",
   "start": "NEW",
   "create": {
    "l": {
     "en": "Record a referral",
     "fr": "Enregistrer"
    },
    "by": [
     "coord",
     "doctor"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Patient record",
      "fr": "Dossier"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Direction",
      "fr": "Sens"
     },
     "t": "select",
     "o": [
      {
       "v": "Outgoing",
       "l": {
        "en": "Outgoing",
        "fr": "Sortante"
       }
      },
      {
       "v": "Incoming",
       "l": {
        "en": "Incoming",
        "fr": "Entrante"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Other hospital",
      "fr": "Autre établissement"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Urgency",
      "fr": "Urgence"
     },
     "t": "select",
     "o": [
      {
       "v": "Routine",
       "l": {
        "en": "Routine",
        "fr": "Routine"
       }
      },
      {
       "v": "Urgent",
       "l": {
        "en": "Urgent",
        "fr": "Urgent"
       }
      },
      {
       "v": "Emergency",
       "l": {
        "en": "Emergency",
        "fr": "Urgence"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Answer by",
      "fr": "Réponse avant"
     },
     "t": "date",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Take charge",
      "fr": "Prendre en charge"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "coord",
      "doctor"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Close",
      "fr": "Clore"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "CLOSED",
     "by": [
      "coord"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "rprep",
   "n": {
    "en": "Referral preparation",
    "fr": "Préparer une référence"
   },
   "sub": {
    "en": "Reason, summary, treatment, attachments and consent.",
    "fr": "Motif, résumé, traitement, consentement."
   },
   "icon": "file-text",
   "pre": "RPR",
   "start": "NEW",
   "create": {
    "l": {
     "en": "Prepare a referral",
     "fr": "Préparer"
    },
    "by": [
     "doctor",
     "coord"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Patient record",
      "fr": "Dossier"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "To",
      "fr": "Vers"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Reason",
      "fr": "Motif"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Clinical summary",
      "fr": "Résumé"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Current treatment",
      "fr": "Traitement"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f5",
     "l": {
      "en": "Disclosure basis",
      "fr": "Base de communication"
     },
     "t": "select",
     "o": [
      {
       "v": "Patient consent",
       "l": {
        "en": "Patient consent",
        "fr": "Consentement"
       }
      },
      {
       "v": "Emergency",
       "l": {
        "en": "Emergency",
        "fr": "Urgence"
       }
      }
     ],
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Sign the referral",
      "fr": "Signer"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PENDING",
     "by": [
      "doctor"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Send",
      "fr": "Envoyer"
     },
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "SENT",
     "by": [
      "coord",
      "doctor"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a2",
     "l": {
      "en": "Patient refuses",
      "fr": "Refus du patient"
     },
     "icon": "x",
     "from": [
      "NEW",
      "PENDING"
     ],
     "to": "REJECTED",
     "by": [
      "doctor"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "raccept",
   "n": {
    "en": "Acceptance",
    "fr": "Acceptation"
   },
   "sub": {
    "en": "Capacity and a named receiver, or a reason.",
    "fr": "Capacité et receveur nommé."
   },
   "icon": "check",
   "pre": "RAC",
   "start": "PENDING",
   "create": {
    "l": {
     "en": "Review a referral",
     "fr": "Étudier"
    },
    "by": [
     "coord",
     "doctor"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Referral",
      "fr": "Référence"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Receiving person",
      "fr": "Receveur"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Bed or slot",
      "fr": "Place"
     },
     "t": "text",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Accept",
      "fr": "Accepter"
     },
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "OK",
     "by": [
      "doctor",
      "coord"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Refuse",
      "fr": "Refuser"
     },
     "icon": "x",
     "from": [
      "PENDING"
     ],
     "to": "REJECTED",
     "by": [
      "doctor"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "rhandover",
   "n": {
    "en": "Transition handover",
    "fr": "Transmission au départ"
   },
   "sub": {
    "en": "Transport, risks, pending results, receiver.",
    "fr": "Transport, risques, résultats."
   },
   "icon": "ambulance",
   "pre": "RHO",
   "start": "NEW",
   "create": {
    "l": {
     "en": "New handover",
     "fr": "Nouvelle transmission"
    },
    "by": [
     "coord"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Patient record",
      "fr": "Dossier"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Transport",
      "fr": "Transport"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Clinical risks",
      "fr": "Risques"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Results still awaited",
      "fr": "Résultats attendus"
     },
     "t": "area",
     "r": false
    },
    {
     "k": "f4",
     "l": {
      "en": "Receiver",
      "fr": "Receveur"
     },
     "t": "text",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Patient leaves",
      "fr": "Départ"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "SENT",
     "by": [
      "coord"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Receiver acknowledges",
      "fr": "Réception confirmée"
     },
     "icon": "arrow-right",
     "from": [
      "SENT"
     ],
     "to": "DONE",
     "by": [
      "coord"
     ],
     "second": true,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "rfollow",
   "n": {
    "en": "Follow-up and closure",
    "fr": "Suivi et clôture"
   },
   "sub": {
    "en": "Attended, advice received, tasks left.",
    "fr": "Venue, avis, tâches."
   },
   "icon": "refresh",
   "pre": "RFU",
   "start": "OPEN",
   "create": {
    "l": {
     "en": "New follow-up",
     "fr": "Nouveau suivi"
    },
    "by": [
     "coord"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Referral",
      "fr": "Référence"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Attended",
      "fr": "Venu"
     },
     "t": "select",
     "o": [
      {
       "v": "Yes",
       "l": {
        "en": "Yes",
        "fr": "Oui"
       }
      },
      {
       "v": "No",
       "l": {
        "en": "No",
        "fr": "Non"
       }
      },
      {
       "v": "Unknown",
       "l": {
        "en": "Unknown",
        "fr": "Inconnu"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Advice returned",
      "fr": "Avis reçu"
     },
     "t": "area",
     "r": false
    },
    {
     "k": "f3",
     "l": {
      "en": "Open tasks",
      "fr": "Tâches"
     },
     "t": "area",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Record news",
      "fr": "Noter des nouvelles"
     },
     "icon": "arrow-right",
     "from": [
      "OPEN"
     ],
     "to": "",
     "by": [
      "coord",
      "doctor"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Escalate",
      "fr": "Relancer"
     },
     "icon": "arrow-right",
     "from": [
      "OPEN"
     ],
     "to": "ALERT",
     "by": [
      "coord",
      "doctor"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "l": {
      "en": "Answered",
      "fr": "Répondu"
     },
     "icon": "arrow-right",
     "from": [
      "ALERT"
     ],
     "to": "OPEN",
     "by": [
      "coord"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "l": {
      "en": "Close",
      "fr": "Clore"
     },
     "icon": "arrow-right",
     "from": [
      "OPEN",
      "ALERT"
     ],
     "to": "CLOSED",
     "by": [
      "coord",
      "doctor"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "board",
   "n": {
    "en": "Dispatch board",
    "fr": "Tableau de régulation"
   },
   "sub": {
    "en": "Vehicles, crew and last known position.",
    "fr": "Véhicules et équipages."
   },
   "icon": "map-2",
   "pre": "VEH",
   "start": "OK",
   "create": null,
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Vehicle",
      "fr": "Véhicule"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Crew",
      "fr": "Équipage"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Last position",
      "fr": "Dernière position"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Position time",
      "fr": "Heure"
     },
     "t": "time",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Mark busy",
      "fr": "Occupé"
     },
     "icon": "arrow-right",
     "from": [
      "OK"
     ],
     "to": "PROGRESS",
     "by": [
      "dispatch"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Back and free",
      "fr": "Libre"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "OK",
     "by": [
      "dispatch",
      "crew"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a2",
     "l": {
      "en": "Out of service",
      "fr": "Hors service"
     },
     "icon": "arrow-right",
     "from": [
      "OK"
     ],
     "to": "OFF",
     "by": [
      "dispatch"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "l": {
      "en": "Return to service",
      "fr": "Remise en service"
     },
     "icon": "arrow-right",
     "from": [
      "OFF"
     ],
     "to": "OK",
     "by": [
      "dispatch"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "trequest",
   "n": {
    "en": "Transport requests",
    "fr": "Demandes de transport"
   },
   "sub": {
    "en": "Patient, pickup, destination and needs.",
    "fr": "Patient, départ, arrivée, besoins."
   },
   "icon": "phone-call",
   "pre": "TRQ",
   "start": "NEW",
   "create": {
    "l": {
     "en": "Ask for transport",
     "fr": "Demander"
    },
    "by": [
     "coord",
     "dispatch"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Patient record",
      "fr": "Dossier"
     },
     "t": "text",
     "r": false
    },
    {
     "k": "f1",
     "l": {
      "en": "Pickup",
      "fr": "Départ"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Destination",
      "fr": "Destination"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Clinical needs",
      "fr": "Besoins"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Time wanted",
      "fr": "Heure"
     },
     "t": "time",
     "r": true
    },
    {
     "k": "f5",
     "l": {
      "en": "Requester",
      "fr": "Demandeur"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f6",
     "l": {
      "en": "Emergency",
      "fr": "Urgence"
     },
     "t": "select",
     "o": [
      {
       "v": "Yes",
       "l": {
        "en": "Yes",
        "fr": "Oui"
       }
      },
      {
       "v": "No",
       "l": {
        "en": "No",
        "fr": "Non"
       }
      }
     ],
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Accept",
      "fr": "Accepter"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "dispatch"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Cancel",
      "fr": "Annuler"
     },
     "icon": "x",
     "from": [
      "NEW",
      "PROGRESS"
     ],
     "to": "REJECTED",
     "by": [
      "dispatch",
      "coord"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "assign",
   "n": {
    "en": "Dispatch assignment",
    "fr": "Affectation"
   },
   "sub": {
    "en": "Vehicle, crew, route and equipment check.",
    "fr": "Véhicule, équipage, matériel."
   },
   "icon": "route",
   "pre": "ASN",
   "start": "NEW",
   "create": {
    "l": {
     "en": "New assignment",
     "fr": "Nouvelle affectation"
    },
    "by": [
     "dispatch"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Request",
      "fr": "Demande"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Vehicle",
      "fr": "Véhicule"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Crew",
      "fr": "Équipage"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Route",
      "fr": "Trajet"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Receiving site",
      "fr": "Site receveur"
     },
     "t": "text",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Equipment checked",
      "fr": "Matériel vérifié"
     },
     "icon": "check",
     "from": [
      "NEW"
     ],
     "to": "OK",
     "by": [
      "dispatch",
      "crew"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Dispatch",
      "fr": "Envoyer"
     },
     "icon": "arrow-right",
     "from": [
      "OK"
     ],
     "to": "SENT",
     "by": [
      "dispatch"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  {
   "id": "checks",
   "n": {
    "en": "Vehicle checks",
    "fr": "Contrôles du véhicule"
   },
   "sub": {
    "en": "Before each shift.",
    "fr": "Avant chaque service."
   },
   "icon": "checklist",
   "pre": "VCK",
   "start": "NEW",
   "create": {
    "l": {
     "en": "New check",
     "fr": "Nouveau contrôle"
    },
    "by": [
     "crew"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Vehicle",
      "fr": "Véhicule"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Fuel",
      "fr": "Carburant"
     },
     "t": "select",
     "o": [
      {
       "v": "Full",
       "l": {
        "en": "Full",
        "fr": "Plein"
       }
      },
      {
       "v": "Half",
       "l": {
        "en": "Half",
        "fr": "Moitié"
       }
      },
      {
       "v": "Low",
       "l": {
        "en": "Low",
        "fr": "Bas"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Oxygen",
      "fr": "Oxygène"
     },
     "t": "select",
     "o": [
      {
       "v": "Full",
       "l": {
        "en": "Full",
        "fr": "Plein"
       }
      },
      {
       "v": "Low",
       "l": {
        "en": "Low",
        "fr": "Bas"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Kit complete",
      "fr": "Trousse complète"
     },
     "t": "select",
     "o": [
      {
       "v": "Yes",
       "l": {
        "en": "Yes",
        "fr": "Oui"
       }
      },
      {
       "v": "No",
       "l": {
        "en": "No",
        "fr": "Non"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Faults",
      "fr": "Défauts"
     },
     "t": "area",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Sign the check",
      "fr": "Signer"
     },
     "icon": "check",
     "from": [
      "NEW"
     ],
     "to": "DONE",
     "by": [
      "crew"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Report a fault",
      "fr": "Signaler"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "ALERT",
     "by": [
      "crew"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "l": {
      "en": "Fault fixed",
      "fr": "Réparé"
     },
     "icon": "arrow-right",
     "from": [
      "ALERT"
     ],
     "to": "DONE",
     "by": [
      "dispatch"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "trips",
   "n": {
    "en": "Trips and handover",
    "fr": "Trajets et remise"
   },
   "sub": {
    "en": "Departure, events, care notes, receiver.",
    "fr": "Départ, faits, soins, receveur."
   },
   "icon": "truck",
   "pre": "TRP",
   "start": "SENT",
   "create": {
    "l": {
     "en": "Start a trip",
     "fr": "Démarrer"
    },
    "by": [
     "crew",
     "dispatch"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Assignment",
      "fr": "Affectation"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Departure",
      "fr": "Départ"
     },
     "t": "time",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Arrival",
      "fr": "Arrivée"
     },
     "t": "time",
     "r": false
    },
    {
     "k": "f3",
     "l": {
      "en": "Events and care",
      "fr": "Faits et soins"
     },
     "t": "area",
     "r": false
    },
    {
     "k": "f4",
     "l": {
      "en": "Receiver",
      "fr": "Receveur"
     },
     "t": "text",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Add an event",
      "fr": "Ajouter un fait"
     },
     "icon": "arrow-right",
     "from": [
      "SENT",
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "crew"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Arrived",
      "fr": "Arrivé"
     },
     "icon": "arrow-right",
     "from": [
      "SENT"
     ],
     "to": "PROGRESS",
     "by": [
      "crew"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a2",
     "l": {
      "en": "Hand over patient",
      "fr": "Remettre le patient"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "crew"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    }
   ]
  },
  {
   "id": "tripcost",
   "n": {
    "en": "Trip costs",
    "fr": "Coûts des trajets"
   },
   "sub": {
    "en": "Fuel, tolls and other costs of each trip, checked by another person.",
    "fr": "Carburant, péages et frais, vérifiés par un tiers."
   },
   "icon": "cash",
   "pre": "TCO",
   "start": "PENDING",
   "create": {
    "l": {
     "en": "Add a cost",
     "fr": "Ajouter"
    },
    "by": [
     "dispatch",
     "crew"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Trip",
      "fr": "Trajet"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Kind",
      "fr": "Nature"
     },
     "t": "select",
     "o": [
      {
       "v": "Fuel",
       "l": {
        "en": "Fuel",
        "fr": "Carburant"
       }
      },
      {
       "v": "Toll",
       "l": {
        "en": "Toll",
        "fr": "Péage"
       }
      },
      {
       "v": "Repair",
       "l": {
        "en": "Repair",
        "fr": "Réparation"
       }
      },
      {
       "v": "Other",
       "l": {
        "en": "Other",
        "fr": "Autre"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Amount ({currency})",
      "fr": "Montant"
     },
     "t": "number",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Receipt",
      "fr": "Justificatif"
     },
     "t": "text",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Approve",
      "fr": "Approuver"
     },
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "DONE",
     "by": [
      "director"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Refuse",
      "fr": "Refuser"
     },
     "icon": "x",
     "from": [
      "PENDING"
     ],
     "to": "REJECTED",
     "by": [
      "director"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "exceptions",
   "n": {
    "en": "Delays and exceptions",
    "fr": "Retards et incidents"
   },
   "sub": {
    "en": "Delays, cancellations, vehicle trouble.",
    "fr": "Retards, annulations, pannes."
   },
   "icon": "alert-triangle",
   "pre": "EXC",
   "start": "OPEN",
   "create": {
    "l": {
     "en": "Report",
     "fr": "Signaler"
    },
    "by": [
     "crew",
     "dispatch"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Trip or vehicle",
      "fr": "Trajet ou véhicule"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "What happened",
      "fr": "Faits"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Delay (minutes)",
      "fr": "Retard"
     },
     "t": "number",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Escalate",
      "fr": "Alerter"
     },
     "icon": "arrow-right",
     "from": [
      "OPEN"
     ],
     "to": "ALERT",
     "by": [
      "dispatch",
      "crew"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Resolve",
      "fr": "Résoudre"
     },
     "icon": "arrow-right",
     "from": [
      "OPEN",
      "ALERT"
     ],
     "to": "CLOSED",
     "by": [
      "dispatch"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "fleet",
   "n": {
    "en": "Fleet",
    "fr": "Parc automobile"
   },
   "sub": {
    "en": "Vehicles, insurance and service dates.",
    "fr": "Assurance et entretien."
   },
   "icon": "car",
   "pre": "FLT",
   "start": "OK",
   "create": {
    "l": {
     "en": "Add a vehicle",
     "fr": "Ajouter"
    },
    "by": [
     "dispatch"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Registration",
      "fr": "Immatriculation"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Type",
      "fr": "Type"
     },
     "t": "select",
     "o": [
      {
       "v": "Ambulance",
       "l": {
        "en": "Ambulance",
        "fr": "Ambulance"
       }
      },
      {
       "v": "Utility",
       "l": {
        "en": "Utility",
        "fr": "Utilitaire"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Insurance until",
      "fr": "Assurance"
     },
     "t": "date",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Next service",
      "fr": "Entretien"
     },
     "t": "date",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Send for service",
      "fr": "En entretien"
     },
     "icon": "arrow-right",
     "from": [
      "OK"
     ],
     "to": "OFF",
     "by": [
      "dispatch"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Back from service",
      "fr": "Retour"
     },
     "icon": "arrow-right",
     "from": [
      "OFF"
     ],
     "to": "OK",
     "by": [
      "dispatch"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  }
 ],
 "settings": [
  {
   "id": "ins",
   "icon": "building-bank",
   "name": {
    "en": "Insurance",
    "fr": "Assurance"
   },
   "rows": [
    {
     "k": "due",
     "type": "number",
     "unit": {
      "en": "days",
      "fr": "jours"
     },
     "label": {
      "en": "Chase a payer after",
      "fr": "Relance après"
     }
    },
    {
     "k": "two",
     "type": "toggle",
     "label": {
      "en": "A second person approves claims",
      "fr": "Seconde personne pour les factures"
     }
    }
   ]
  },
  {
   "id": "mv",
   "icon": "ambulance",
   "name": {
    "en": "Referrals and transport",
    "fr": "Références et transport"
   },
   "rows": [
    {
     "k": "ans",
     "type": "number",
     "unit": {
      "en": "hours",
      "fr": "h"
     },
     "label": {
      "en": "Urgent referral answered within",
      "fr": "Réponse à une urgence sous"
     }
    },
    {
     "k": "chk",
     "type": "toggle",
     "label": {
      "en": "Vehicle check needed before dispatch",
      "fr": "Contrôle avant départ"
     }
    },
    {
     "k": "free",
     "type": "lock",
     "label": {
      "en": "Emergency transport never waits for payment",
      "fr": "Urgence sans attente de paiement"
     }
    }
   ]
  }
 ]
};
