// Generated from 21-records-corrections.html: labels, fields, states and steps of each register. No sample rows or values.
import type {DrawnSpec} from "../support-clinics/register/types";
export const SPEC_21:DrawnSpec={
 "key": "records",
 "setters": [
  "admin"
 ],
 "done": [
  "DONE",
  "CLOSED",
  "REJECTED"
 ],
 "st": {
  "QUEUED": [
   "Waiting to send",
   "En file",
   "warn"
  ],
  "OPEN": [
   "Open",
   "Ouvert",
   "warn"
  ],
  "NEW": [
   "New",
   "Nouveau",
   "warn"
  ],
  "PENDING": [
   "Waiting for a second person",
   "En attente",
   "warn"
  ],
  "OK": [
   "Accepted",
   "Accepté",
   "ok"
  ],
  "ACTIVE": [
   "Active",
   "Actif",
   "ok"
  ],
  "PROGRESS": [
   "In progress",
   "En cours",
   "rou"
  ],
  "SENT": [
   "Sent",
   "Envoyé",
   "rou"
  ],
  "DONE": [
   "Done",
   "Fait",
   "ok"
  ],
  "CLOSED": [
   "Closed",
   "Clos",
   "ok"
  ],
  "REJECTED": [
   "Refused",
   "Refusé",
   "urg"
  ],
  "HELD": [
   "Held",
   "Retenu",
   "urg"
  ],
  "ALERT": [
   "Needs action now",
   "Urgent",
   "urg"
  ],
  "OFF": [
   "Not in use",
   "Hors service",
   "rou"
  ]
 },
 "people": [
  {
   "id": "records",
   "en": "Medical records officer",
   "fr": "Agent des dossiers médicaux",
   "menu": [
    "duplicates",
    "merges",
    "workbench",
    "signing",
    "archive"
   ]
  },
  {
   "id": "doctor",
   "en": "Doctor",
   "fr": "Médecin",
   "menu": [
    "signing",
    "allergyfix",
    "medreassess",
    "workbench"
   ]
  },
  {
   "id": "nurse",
   "en": "Nurse",
   "fr": "Infirmière",
   "menu": [
    "obsverify",
    "obsfix",
    "medfix",
    "allergyfix"
   ]
  },
  {
   "id": "clerk",
   "en": "Appointments clerk",
   "fr": "Chargée des rendez-vous",
   "menu": [
    "availability",
    "waitlist",
    "duplicates"
   ]
  },
  {
   "id": "store",
   "en": "Storekeeper",
   "fr": "Magasinier",
   "menu": [
    "transfers",
    "returns"
   ]
  },
  {
   "id": "admin",
   "en": "Administrator",
   "fr": "Administrateur",
   "menu": [
    "merges",
    "availability",
    "archive"
   ]
  }
 ],
 "screens": {
  "duplicates": {
   "icon": "users",
   "n": [
    "Possible duplicate patients",
    "Doublons possibles"
   ],
   "sub": [
    "Two records that look like one person.",
    "Deux dossiers pour une personne."
   ],
   "pre": "DUP",
   "start": "NEW",
   "create": {
    "en": "Report a duplicate",
    "fr": "Signaler",
    "by": [
     "records",
     "clerk"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "First record",
     "fr": "Premier dossier",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Second record",
     "fr": "Second dossier",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "What matches",
     "fr": "Ce qui concorde",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "What differs",
     "fr": "Ce qui diffère",
     "type": "area",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Same person: propose merge",
     "fr": "Même personne : proposer",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "SENT",
     "by": [
      "records"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Different people",
     "fr": "Personnes différentes",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "REJECTED",
     "by": [
      "records"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "merges": {
   "icon": "git-merge",
   "n": [
    "Merge approval and history",
    "Fusion et traçabilité"
   ],
   "sub": [
    "Approved by a second person unless the hospital chose otherwise; both histories are kept and it can be undone.",
    "Seconde personne sauf choix contraire de l’hôpital, historique gardé, réversible."
   ],
   "pre": "MRG",
   "start": "PENDING",
   "create": {
    "en": "Propose a merge",
    "fr": "Proposer",
    "by": [
     "records"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Record kept",
     "fr": "Dossier conservé",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Record merged into it",
     "fr": "Dossier fusionné",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Fields chosen",
     "fr": "Champs retenus",
     "type": "area",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Approve the merge",
     "fr": "Approuver",
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "DONE",
     "by": [
      "admin",
      "records"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Refuse",
     "fr": "Refuser",
     "icon": "x",
     "from": [
      "PENDING"
     ],
     "to": "REJECTED",
     "by": [
      "admin",
      "records"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Undo the merge",
     "fr": "Annuler la fusion",
     "icon": "arrow-right",
     "from": [
      "DONE"
     ],
     "to": "CLOSED",
     "by": [
      "admin"
     ],
     "second": true,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "workbench": {
   "icon": "file-text",
   "n": [
    "Document workbench",
    "Atelier de documents"
   ],
   "sub": [
    "A document written from an approved template.",
    "Document rédigé depuis un modèle."
   ],
   "pre": "DOC",
   "start": "NEW",
   "create": {
    "en": "New document",
    "fr": "Nouveau",
    "by": [
     "records",
     "doctor"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Patient record",
     "fr": "Dossier",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Template",
     "fr": "Modèle",
     "type": "select",
     "opts": [
      [
       "Medical certificate",
       "Certificat médical"
      ],
      [
       "Referral letter",
       "Lettre de référence"
      ],
      [
       "Attendance slip",
       "Attestation de présence"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Content",
     "fr": "Contenu",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Language",
     "fr": "Langue",
     "type": "select",
     "opts": [
      [
       "Français",
       "Français"
      ],
      [
       "English",
       "English"
      ]
     ],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Ready to sign",
     "fr": "Prêt à signer",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PENDING",
     "by": [
      "records",
      "doctor"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Discard",
     "fr": "Abandonner",
     "icon": "x",
     "from": [
      "NEW"
     ],
     "to": "REJECTED",
     "by": [
      "records",
      "doctor"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "signing": {
   "icon": "signature",
   "n": [
    "Signature and amendment",
    "Signature et amendement"
   ],
   "sub": [
    "A signed document is never edited; an amendment is added.",
    "Jamais modifié après signature."
   ],
   "pre": "SIG",
   "start": "PENDING",
   "create": null,
   "f": [
    {
     "k": "f0",
     "en": "Document",
     "fr": "Document",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Signer",
     "fr": "Signataire",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Amendment text",
     "fr": "Texte de l’amendement",
     "type": "area",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Sign",
     "fr": "Signer",
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "DONE",
     "by": [
      "doctor"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Send back",
     "fr": "Renvoyer",
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "OPEN",
     "by": [
      "doctor"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Add an amendment",
     "fr": "Amender",
     "icon": "arrow-right",
     "from": [
      "DONE"
     ],
     "to": "PENDING",
     "by": [
      "doctor",
      "records"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Void with reason",
     "fr": "Invalider",
     "icon": "arrow-right",
     "from": [
      "DONE"
     ],
     "to": "CLOSED",
     "by": [
      "doctor"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "archive": {
   "icon": "archive",
   "n": [
    "Document archive and print",
    "Archives et impression"
   ],
   "sub": [
    "Every signed version; reprints are marked as copies.",
    "Versions signées ; réimpressions marquées."
   ],
   "pre": "ARV",
   "start": "DONE",
   "create": null,
   "f": [
    {
     "k": "f0",
     "en": "Document",
     "fr": "Document",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Patient record",
     "fr": "Dossier",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Version",
     "fr": "Version",
     "type": "number",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Signed on",
     "fr": "Signé le",
     "type": "date",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Print a copy",
     "fr": "Imprimer une copie",
     "icon": "arrow-right",
     "from": [
      "DONE"
     ],
     "to": "",
     "by": [
      "records",
      "admin"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Release to patient",
     "fr": "Remettre au patient",
     "icon": "arrow-right",
     "from": [
      "DONE"
     ],
     "to": "",
     "by": [
      "records"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    }
   ],
   "note": [
    "A reprint always shows DUPLICATA.",
    "Toute réimpression porte DUPLICATA."
   ]
  },
  "allergyfix": {
   "icon": "alert-triangle",
   "n": [
    "Allergy status correction",
    "Correction d’allergie"
   ],
   "sub": [
    "Entered in error or disproved: kept in history, not deleted.",
    "Erreur ou infirmée : conservée."
   ],
   "pre": "ALF",
   "start": "PENDING",
   "create": {
    "en": "Ask to correct",
    "fr": "Demander",
    "by": [
     "nurse",
     "doctor"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Patient record",
     "fr": "Dossier",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Allergy",
     "fr": "Allergie",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "New status",
     "fr": "Nouveau statut",
     "type": "select",
     "opts": [
      [
       "Entered in error",
       "Saisie par erreur"
      ],
      [
       "Disproved",
       "Infirmée"
      ],
      [
       "Resolved",
       "Résolue"
      ]
     ],
     "req": true
    },
    {
     "k": "f3",
     "en": "Why",
     "fr": "Motif",
     "type": "area",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Confirm the correction",
     "fr": "Confirmer",
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "DONE",
     "by": [
      "doctor"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Refuse",
     "fr": "Refuser",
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
  "obsverify": {
   "icon": "eye-check",
   "n": [
    "Observations to verify",
    "Constantes à vérifier"
   ],
   "sub": [
    "Readings from devices or assistants are checked before they count.",
    "Vérifiées avant prise en compte."
   ],
   "pre": "OBV",
   "start": "NEW",
   "create": null,
   "f": [
    {
     "k": "f0",
     "en": "Patient record",
     "fr": "Dossier",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Reading",
     "fr": "Mesure",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Value",
     "fr": "Valeur",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Source",
     "fr": "Source",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Taken at",
     "fr": "Heure",
     "type": "time",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Verify",
     "fr": "Vérifier",
     "icon": "check",
     "from": [
      "NEW"
     ],
     "to": "DONE",
     "by": [
      "nurse"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Reject",
     "fr": "Rejeter",
     "icon": "x",
     "from": [
      "NEW"
     ],
     "to": "REJECTED",
     "by": [
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Measure again",
     "fr": "Reprendre",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "OPEN",
     "by": [
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Verify the new value",
     "fr": "Vérifier",
     "icon": "check",
     "from": [
      "OPEN"
     ],
     "to": "DONE",
     "by": [
      "nurse"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    }
   ]
  },
  "obsfix": {
   "icon": "pencil",
   "n": [
    "Observation correction",
    "Correction de constante"
   ],
   "sub": [
    "The old value stays visible, struck through.",
    "L’ancienne valeur reste visible."
   ],
   "pre": "OBC",
   "start": "PENDING",
   "create": {
    "en": "Correct a reading",
    "fr": "Corriger",
    "by": [
     "nurse"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Patient record",
     "fr": "Dossier",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Reading",
     "fr": "Mesure",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Wrong value",
     "fr": "Valeur fausse",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Right value",
     "fr": "Valeur juste",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Why",
     "fr": "Motif",
     "type": "area",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Confirm the correction",
     "fr": "Confirmer",
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "DONE",
     "by": [
      "nurse"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Refuse",
     "fr": "Refuser",
     "icon": "x",
     "from": [
      "PENDING"
     ],
     "to": "REJECTED",
     "by": [
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "medfix": {
   "icon": "pill-off",
   "n": [
    "Administration correction",
    "Correction d’administration"
   ],
   "sub": [
    "Dose records are only added to; a correction is a new entry.",
    "Ajout seulement."
   ],
   "pre": "ADC",
   "start": "PENDING",
   "create": {
    "en": "Correct an entry",
    "fr": "Corriger",
    "by": [
     "nurse"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Patient record",
     "fr": "Dossier",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Medicine and time",
     "fr": "Médicament et heure",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "What was recorded",
     "fr": "Saisi",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "What happened",
     "fr": "Réel",
     "type": "area",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Countersign",
     "fr": "Contresigner",
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "DONE",
     "by": [
      "nurse"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Refuse",
     "fr": "Refuser",
     "icon": "x",
     "from": [
      "PENDING"
     ],
     "to": "REJECTED",
     "by": [
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "medreassess": {
   "icon": "refresh",
   "n": [
    "Medication reassessment",
    "Réévaluation des traitements"
   ],
   "sub": [
    "Orders due for review: continue, change or stop.",
    "Poursuivre, modifier ou arrêter."
   ],
   "pre": "MRA",
   "start": "OPEN",
   "create": null,
   "f": [
    {
     "k": "f0",
     "en": "Patient record",
     "fr": "Dossier",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Medicine",
     "fr": "Médicament",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Started",
     "fr": "Début",
     "type": "date",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Review due",
     "fr": "À revoir le",
     "type": "date",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Continue",
     "fr": "Poursuivre",
     "icon": "arrow-right",
     "from": [
      "OPEN"
     ],
     "to": "DONE",
     "by": [
      "doctor"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Change dose or route",
     "fr": "Modifier",
     "icon": "arrow-right",
     "from": [
      "OPEN"
     ],
     "to": "DONE",
     "by": [
      "doctor"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Stop",
     "fr": "Arrêter",
     "icon": "arrow-right",
     "from": [
      "OPEN"
     ],
     "to": "CLOSED",
     "by": [
      "doctor"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "availability": {
   "icon": "calendar-time",
   "n": [
    "Doctor and room availability",
    "Disponibilités"
   ],
   "sub": [
    "When each service can be booked.",
    "Plages réservables."
   ],
   "pre": "AVL",
   "start": "ACTIVE",
   "create": {
    "en": "Add a slot",
    "fr": "Ajouter",
    "by": [
     "clerk",
     "admin"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Doctor or room",
     "fr": "Médecin ou salle",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Day",
     "fr": "Jour",
     "type": "select",
     "opts": [
      [
       "Monday",
       "Lundi"
      ],
      [
       "Tuesday",
       "Mardi"
      ],
      [
       "Wednesday",
       "Mercredi"
      ],
      [
       "Thursday",
       "Jeudi"
      ],
      [
       "Friday",
       "Vendredi"
      ],
      [
       "Saturday",
       "Samedi"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "From",
     "fr": "De",
     "type": "time",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "To",
     "fr": "À",
     "type": "time",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Places",
     "fr": "Places",
     "type": "number",
     "opts": [],
     "req": true
    },
    {
     "k": "f5",
     "en": "Away from",
     "fr": "Absent du",
     "type": "date",
     "opts": [],
     "req": false
    },
    {
     "k": "f6",
     "en": "Away until",
     "fr": "Au",
     "type": "date",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Stop bookings",
     "fr": "Fermer",
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "OFF",
     "by": [
      "clerk",
      "admin"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Open again",
     "fr": "Rouvrir",
     "icon": "arrow-right",
     "from": [
      "OFF"
     ],
     "to": "ACTIVE",
     "by": [
      "clerk",
      "admin"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "waitlist": {
   "icon": "hourglass",
   "n": [
    "Waiting list and moves",
    "Liste d’attente"
   ],
   "sub": [
    "Who waits for a slot and who must be moved.",
    "En attente et à déplacer."
   ],
   "pre": "WTL",
   "start": "NEW",
   "create": {
    "en": "Add to the list",
    "fr": "Ajouter",
    "by": [
     "clerk"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Patient record",
     "fr": "Dossier",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Service",
     "fr": "Service",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Priority",
     "fr": "Priorité",
     "type": "select",
     "opts": [
      [
       "Routine",
       "Routine"
      ],
      [
       "Soon",
       "Bientôt"
      ],
      [
       "Urgent",
       "Urgent"
      ]
     ],
     "req": true
    },
    {
     "k": "f3",
     "en": "Preferred day",
     "fr": "Jour souhaité",
     "type": "date",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Give a slot",
     "fr": "Attribuer",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "DONE",
     "by": [
      "clerk"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Patient informed",
     "fr": "Patient informé",
     "icon": "arrow-right",
     "from": [
      "DONE"
     ],
     "to": "CLOSED",
     "by": [
      "clerk"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a2",
     "en": "Remove",
     "fr": "Retirer",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "REJECTED",
     "by": [
      "clerk"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "transfers": {
   "icon": "arrows-exchange",
   "n": [
    "Stock transfer between stores",
    "Transfert entre magasins"
   ],
   "sub": [
    "Sent by one store, received by another.",
    "Envoyé puis réceptionné."
   ],
   "pre": "STR",
   "start": "NEW",
   "create": {
    "en": "New transfer",
    "fr": "Nouveau",
    "by": [
     "store"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "From store",
     "fr": "De",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "To store",
     "fr": "Vers",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Items and quantities",
     "fr": "Articles et quantités",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Batch",
     "fr": "Lot",
     "type": "text",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Send",
     "fr": "Expédier",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "SENT",
     "by": [
      "store"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Receive in full",
     "fr": "Reçu complet",
     "icon": "arrow-right",
     "from": [
      "SENT"
     ],
     "to": "DONE",
     "by": [
      "store"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a2",
     "en": "Receive with a shortage",
     "fr": "Reçu avec manque",
     "icon": "arrow-right",
     "from": [
      "SENT"
     ],
     "to": "ALERT",
     "by": [
      "store"
     ],
     "second": true,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Settle the shortage",
     "fr": "Régulariser",
     "icon": "arrow-right",
     "from": [
      "ALERT"
     ],
     "to": "DONE",
     "by": [
      "store"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "returns": {
   "icon": "arrow-back-up",
   "n": [
    "Return to store or supplier",
    "Retour magasin ou fournisseur"
   ],
   "sub": [
    "Unused, damaged or recalled stock goes back.",
    "Non utilisé, abîmé, rappelé."
   ],
   "pre": "SRT",
   "start": "PENDING",
   "create": {
    "en": "New return",
    "fr": "Nouveau",
    "by": [
     "store"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Returned by",
     "fr": "Rendu par",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "To",
     "fr": "À",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Items and quantities",
     "fr": "Articles",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Reason",
     "fr": "Motif",
     "type": "select",
     "opts": [
      [
       "Unused",
       "Non utilisé"
      ],
      [
       "Damaged",
       "Abîmé"
      ],
      [
       "Recalled",
       "Rappel"
      ],
      [
       "Near expiry",
       "Bientôt périmé"
      ]
     ],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Accept into stock",
     "fr": "Accepter",
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "DONE",
     "by": [
      "store"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Accept to quarantine",
     "fr": "Quarantaine",
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "HELD",
     "by": [
      "store"
     ],
     "second": true,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Refuse",
     "fr": "Refuser",
     "icon": "x",
     "from": [
      "PENDING"
     ],
     "to": "REJECTED",
     "by": [
      "store"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  }
 },
 "settings": [
  {
   "id": "rec",
   "icon": "folder",
   "name": [
    "Records",
    "Dossiers"
   ],
   "desc": null,
   "rows": [
    {
     "k": "two",
     "type": "toggle",
     "label": [
      "A second person approves a merge",
      "Seconde personne pour une fusion"
     ]
    },
    {
     "k": "obs",
     "type": "toggle",
     "label": [
      "Device readings must be verified",
      "Vérifier les mesures des appareils"
     ]
    },
    {
     "k": "copy",
     "type": "lock",
     "label": [
      "Reprints are marked as copies",
      "Réimpressions marquées"
     ]
    }
   ]
  }
 ]
};
