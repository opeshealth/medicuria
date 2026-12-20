/* Generated from the drawing's own register data (labels, states, steps, fields; no sample rows or names). Do not edit by hand. */
import type {RegSpec} from "./types";
export const SPEC16:RegSpec={
 "dw": 16,
 "key": "bloodmortuary",
 "setters": [
  "lead",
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
   "id": "tech",
   "l": {
    "en": "Blood bank technician",
    "fr": "Technicienne de banque du sang"
   },
   "menu": [
    "donors",
    "intake",
    "units",
    "requests",
    "compat",
    "issue",
    "reactions",
    "discards"
   ]
  },
  {
   "id": "nurse",
   "l": {
    "en": "Nurse",
    "fr": "Infirmière"
   },
   "menu": [
    "requests",
    "verify",
    "monitor",
    "reactions"
   ]
  },
  {
   "id": "lead",
   "l": {
    "en": "Blood bank lead",
    "fr": "Responsable banque du sang"
   },
   "menu": [
    "units",
    "intake",
    "compat",
    "reactions",
    "discards",
    "donors"
   ]
  },
  {
   "id": "morgue",
   "l": {
    "en": "Mortuary attendant",
    "fr": "Agent de morgue"
   },
   "menu": [
    "register",
    "mintake",
    "storage",
    "release",
    "handover"
   ]
  },
  {
   "id": "director",
   "l": {
    "en": "Hospital director",
    "fr": "Directeur"
   },
   "menu": [
    "register",
    "release",
    "reactions"
   ]
  }
 ],
 "screens": [
  {
   "id": "donors",
   "n": {
    "en": "Donors and collection",
    "fr": "Donneurs et collecte"
   },
   "sub": {
    "en": "Who gave, eligibility and the bag collected.",
    "fr": "Don, aptitude et poche."
   },
   "icon": "heart-handshake",
   "pre": "DON",
   "start": "NEW",
   "create": {
    "l": {
     "en": "New donor",
     "fr": "Nouveau donneur"
    },
    "by": [
     "tech"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Donor",
      "fr": "Donneur"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Sex",
      "fr": "Sexe"
     },
     "t": "select",
     "o": [
      {
       "v": "Male",
       "l": {
        "en": "Male",
        "fr": "Homme"
       }
      },
      {
       "v": "Female",
       "l": {
        "en": "Female",
        "fr": "Femme"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Age",
      "fr": "Âge"
     },
     "t": "number",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Telephone",
      "fr": "Téléphone"
     },
     "t": "tel",
     "r": false
    },
    {
     "k": "f4",
     "l": {
      "en": "Screening answers",
      "fr": "Questionnaire"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f5",
     "l": {
      "en": "Haemoglobin (g/dL)",
      "fr": "Hémoglobine"
     },
     "t": "number",
     "r": true
    },
    {
     "k": "f6",
     "l": {
      "en": "Bag number",
      "fr": "Numéro de poche"
     },
     "t": "text",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Record eligibility",
      "fr": "Noter l’aptitude"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "tech"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Record collection",
      "fr": "Noter le prélèvement"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "tech"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a2",
     "l": {
      "en": "Refuse donor",
      "fr": "Refuser le donneur"
     },
     "icon": "x",
     "from": [
      "NEW",
      "PROGRESS"
     ],
     "to": "REJECTED",
     "by": [
      "tech"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "intake",
   "n": {
    "en": "Unit intake and screening",
    "fr": "Réception et dépistage"
   },
   "sub": {
    "en": "Quarantine until every test is recorded and checked.",
    "fr": "Quarantaine jusqu’au contrôle."
   },
   "icon": "flask",
   "pre": "ITK",
   "start": "HELD",
   "create": {
    "l": {
     "en": "Receive a unit",
     "fr": "Réceptionner"
    },
    "by": [
     "tech"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Origin",
      "fr": "Origine"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Collected on",
      "fr": "Prélevée le"
     },
     "t": "date",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Component",
      "fr": "Composant"
     },
     "t": "select",
     "o": [
      {
       "v": "Whole blood",
       "l": {
        "en": "Whole blood",
        "fr": "Sang total"
       }
      },
      {
       "v": "Red cells",
       "l": {
        "en": "Red cells",
        "fr": "Globules rouges"
       }
      },
      {
       "v": "Plasma",
       "l": {
        "en": "Plasma",
        "fr": "Plasma"
       }
      },
      {
       "v": "Platelets",
       "l": {
        "en": "Platelets",
        "fr": "Plaquettes"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Blood group",
      "fr": "Groupe"
     },
     "t": "select",
     "o": [
      {
       "v": "O+",
       "l": {
        "en": "O+",
        "fr": "O+"
       }
      },
      {
       "v": "O-",
       "l": {
        "en": "O-",
        "fr": "O-"
       }
      },
      {
       "v": "A+",
       "l": {
        "en": "A+",
        "fr": "A+"
       }
      },
      {
       "v": "A-",
       "l": {
        "en": "A-",
        "fr": "A-"
       }
      },
      {
       "v": "B+",
       "l": {
        "en": "B+",
        "fr": "B+"
       }
      },
      {
       "v": "B-",
       "l": {
        "en": "B-",
        "fr": "B-"
       }
      },
      {
       "v": "AB+",
       "l": {
        "en": "AB+",
        "fr": "AB+"
       }
      },
      {
       "v": "AB-",
       "l": {
        "en": "AB-",
        "fr": "AB-"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Storage",
      "fr": "Stockage"
     },
     "t": "text",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Record screening results",
      "fr": "Noter le dépistage"
     },
     "icon": "arrow-right",
     "from": [
      "HELD"
     ],
     "to": "PENDING",
     "by": [
      "tech"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Release to stock",
      "fr": "Libérer au stock"
     },
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "DONE",
     "by": [
      "lead"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a2",
     "l": {
      "en": "Reject unit",
      "fr": "Rejeter la poche"
     },
     "icon": "x",
     "from": [
      "HELD",
      "PENDING"
     ],
     "to": "REJECTED",
     "by": [
      "lead",
      "tech"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "units",
   "n": {
    "en": "Blood unit inventory",
    "fr": "Stock de sang"
   },
   "sub": {
    "en": "Each unit from available to used, traced to the patient.",
    "fr": "Chaque poche tracée."
   },
   "icon": "droplet",
   "pre": "UNT",
   "start": "OK",
   "create": {
    "l": {
     "en": "Add a unit",
     "fr": "Ajouter"
    },
    "by": [
     "tech"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Unit number",
      "fr": "Numéro"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Product",
      "fr": "Produit"
     },
     "t": "select",
     "o": [
      {
       "v": "Whole blood",
       "l": {
        "en": "Whole blood",
        "fr": "Sang total"
       }
      },
      {
       "v": "Red cells",
       "l": {
        "en": "Red cells",
        "fr": "Globules rouges"
       }
      },
      {
       "v": "Plasma",
       "l": {
        "en": "Plasma",
        "fr": "Plasma"
       }
      },
      {
       "v": "Platelets",
       "l": {
        "en": "Platelets",
        "fr": "Plaquettes"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Group",
      "fr": "Groupe"
     },
     "t": "select",
     "o": [
      {
       "v": "O+",
       "l": {
        "en": "O+",
        "fr": "O+"
       }
      },
      {
       "v": "O-",
       "l": {
        "en": "O-",
        "fr": "O-"
       }
      },
      {
       "v": "A+",
       "l": {
        "en": "A+",
        "fr": "A+"
       }
      },
      {
       "v": "A-",
       "l": {
        "en": "A-",
        "fr": "A-"
       }
      },
      {
       "v": "B+",
       "l": {
        "en": "B+",
        "fr": "B+"
       }
      },
      {
       "v": "B-",
       "l": {
        "en": "B-",
        "fr": "B-"
       }
      },
      {
       "v": "AB+",
       "l": {
        "en": "AB+",
        "fr": "AB+"
       }
      },
      {
       "v": "AB-",
       "l": {
        "en": "AB-",
        "fr": "AB-"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Expiry",
      "fr": "Péremption"
     },
     "t": "date",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Storage",
      "fr": "Stockage"
     },
     "t": "text",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Hold the unit",
      "fr": "Bloquer"
     },
     "icon": "arrow-right",
     "from": [
      "OK",
      "ALERT"
     ],
     "to": "HELD",
     "by": [
      "tech",
      "lead"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Put back in stock",
      "fr": "Remettre"
     },
     "icon": "arrow-right",
     "from": [
      "HELD"
     ],
     "to": "OK",
     "by": [
      "lead"
     ],
     "second": true,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "l": {
      "en": "Discard",
      "fr": "Détruire"
     },
     "icon": "x",
     "from": [
      "OK",
      "ALERT",
      "HELD"
     ],
     "to": "CLOSED",
     "by": [
      "tech"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "requests",
   "n": {
    "en": "Blood requests",
    "fr": "Demandes de sang"
   },
   "sub": {
    "en": "Asked by the ward, answered by the blood bank.",
    "fr": "Demandé par le service."
   },
   "icon": "clipboard",
   "pre": "BRQ",
   "start": "NEW",
   "create": {
    "l": {
     "en": "Request blood",
     "fr": "Demander du sang"
    },
    "by": [
     "nurse",
     "tech"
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
      "en": "Ward",
      "fr": "Service"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Product",
      "fr": "Produit"
     },
     "t": "select",
     "o": [
      {
       "v": "Whole blood",
       "l": {
        "en": "Whole blood",
        "fr": "Sang total"
       }
      },
      {
       "v": "Red cells",
       "l": {
        "en": "Red cells",
        "fr": "Globules rouges"
       }
      },
      {
       "v": "Plasma",
       "l": {
        "en": "Plasma",
        "fr": "Plasma"
       }
      },
      {
       "v": "Platelets",
       "l": {
        "en": "Platelets",
        "fr": "Plaquettes"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Units",
      "fr": "Poches"
     },
     "t": "number",
     "r": true
    },
    {
     "k": "f4",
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
       "v": "Life-threatening",
       "l": {
        "en": "Life-threatening",
        "fr": "Vitale"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f5",
     "l": {
      "en": "Indication",
      "fr": "Indication"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f6",
     "l": {
      "en": "Prescriber",
      "fr": "Prescripteur"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f7",
     "l": {
      "en": "Transfusion consent obtained",
      "fr": "Consentement à la transfusion obtenu"
     },
     "t": "check",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Accept request",
      "fr": "Accepter"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "tech"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Mark fulfilled",
      "fr": "Satisfaite"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "tech"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a2",
     "l": {
      "en": "Cannot supply",
      "fr": "Indisponible"
     },
     "icon": "arrow-right",
     "from": [
      "NEW",
      "PROGRESS"
     ],
     "to": "REJECTED",
     "by": [
      "tech",
      "lead"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "compat",
   "n": {
    "en": "Compatibility and reservation",
    "fr": "Compatibilité et réservation"
   },
   "sub": {
    "en": "Sample, result and the unit kept for the patient.",
    "fr": "Échantillon, résultat, poche réservée."
   },
   "icon": "test-pipe",
   "pre": "XM",
   "start": "PENDING",
   "create": {
    "l": {
     "en": "New cross-match",
     "fr": "Nouvelle épreuve"
    },
    "by": [
     "tech"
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
      "en": "Sample number",
      "fr": "Échantillon"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Patient group",
      "fr": "Groupe patient"
     },
     "t": "select",
     "o": [
      {
       "v": "O+",
       "l": {
        "en": "O+",
        "fr": "O+"
       }
      },
      {
       "v": "O-",
       "l": {
        "en": "O-",
        "fr": "O-"
       }
      },
      {
       "v": "A+",
       "l": {
        "en": "A+",
        "fr": "A+"
       }
      },
      {
       "v": "A-",
       "l": {
        "en": "A-",
        "fr": "A-"
       }
      },
      {
       "v": "B+",
       "l": {
        "en": "B+",
        "fr": "B+"
       }
      },
      {
       "v": "B-",
       "l": {
        "en": "B-",
        "fr": "B-"
       }
      },
      {
       "v": "AB+",
       "l": {
        "en": "AB+",
        "fr": "AB+"
       }
      },
      {
       "v": "AB-",
       "l": {
        "en": "AB-",
        "fr": "AB-"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Unit number",
      "fr": "Poche"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Result",
      "fr": "Résultat"
     },
     "t": "select",
     "o": [
      {
       "v": "Compatible",
       "l": {
        "en": "Compatible",
        "fr": "Compatible"
       }
      },
      {
       "v": "Not compatible",
       "l": {
        "en": "Not compatible",
        "fr": "Incompatible"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f5",
     "l": {
      "en": "Reserved until",
      "fr": "Réservée jusqu’au"
     },
     "t": "date",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Second check",
      "fr": "Double contrôle"
     },
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "OK",
     "by": [
      "lead",
      "tech"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Release the reservation",
      "fr": "Libérer"
     },
     "icon": "arrow-right",
     "from": [
      "OK",
      "PENDING"
     ],
     "to": "CLOSED",
     "by": [
      "tech"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "issue",
   "n": {
    "en": "Issue and return",
    "fr": "Délivrance et retour"
   },
   "sub": {
    "en": "Custody from the fridge to the bed and back.",
    "fr": "Traçabilité frigo-lit."
   },
   "icon": "send",
   "pre": "ISS",
   "start": "NEW",
   "create": {
    "l": {
     "en": "Issue a unit",
     "fr": "Délivrer"
    },
    "by": [
     "tech"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Unit number",
      "fr": "Poche"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Patient record",
      "fr": "Dossier"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Carrier",
      "fr": "Porteur"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Issue time",
      "fr": "Heure"
     },
     "t": "time",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Transport box",
      "fr": "Glacière"
     },
     "t": "text",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Hand over to ward",
      "fr": "Remettre au service"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "SENT",
     "by": [
      "tech"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Receive on the ward",
      "fr": "Réceptionner"
     },
     "icon": "arrow-right",
     "from": [
      "SENT"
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
     "id": "a2",
     "l": {
      "en": "Return unused",
      "fr": "Retour non utilisé"
     },
     "icon": "arrow-right",
     "from": [
      "SENT",
      "DONE"
     ],
     "to": "HELD",
     "by": [
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "l": {
      "en": "Check return condition",
      "fr": "Contrôler le retour"
     },
     "icon": "check",
     "from": [
      "HELD"
     ],
     "to": "CLOSED",
     "by": [
      "tech"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    }
   ]
  },
  {
   "id": "verify",
   "n": {
    "en": "Bedside verification",
    "fr": "Vérification au lit"
   },
   "sub": {
    "en": "Two people check patient, unit and prescription.",
    "fr": "Deux personnes vérifient."
   },
   "icon": "scan",
   "pre": "BSV",
   "start": "PENDING",
   "create": {
    "l": {
     "en": "Start a check",
     "fr": "Commencer"
    },
    "by": [
     "nurse"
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
      "en": "Unit number",
      "fr": "Poche"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Prescription",
      "fr": "Prescription"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "First checker",
      "fr": "Premier contrôleur"
     },
     "t": "text",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Witness confirms identity and group",
      "fr": "Le témoin confirme"
     },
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
     "l": {
      "en": "Stop: does not match",
      "fr": "Arrêt : discordance"
     },
     "icon": "arrow-right",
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
  {
   "id": "monitor",
   "n": {
    "en": "Transfusion monitoring",
    "fr": "Surveillance transfusionnelle"
   },
   "sub": {
    "en": "Observations before, during and after.",
    "fr": "Avant, pendant, après."
   },
   "icon": "activity",
   "pre": "TFM",
   "start": "PROGRESS",
   "create": {
    "l": {
     "en": "Start a transfusion",
     "fr": "Démarrer"
    },
    "by": [
     "nurse"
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
      "en": "Unit number",
      "fr": "Poche"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Start",
      "fr": "Début"
     },
     "t": "time",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Observations before",
      "fr": "Constantes avant"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Volume (mL)",
      "fr": "Volume"
     },
     "t": "number",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Record observations",
      "fr": "Noter les constantes"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Finish",
      "fr": "Terminer"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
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
     "id": "a2",
     "l": {
      "en": "Suspected reaction: stop",
      "fr": "Réaction : arrêter"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "ALERT",
     "by": [
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "l": {
      "en": "Escalate to doctor",
      "fr": "Prévenir le médecin"
     },
     "icon": "arrow-right",
     "from": [
      "ALERT"
     ],
     "to": "CLOSED",
     "by": [
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "reactions",
   "n": {
    "en": "Transfusion reactions",
    "fr": "Réactions transfusionnelles"
   },
   "sub": {
    "en": "Investigation and conclusion.",
    "fr": "Enquête et conclusion."
   },
   "icon": "alert-triangle",
   "pre": "RCT",
   "start": "OPEN",
   "create": {
    "l": {
     "en": "Report a reaction",
     "fr": "Signaler"
    },
    "by": [
     "nurse",
     "tech"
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
      "en": "Unit number",
      "fr": "Poche"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Signs",
      "fr": "Signes"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Action taken",
      "fr": "Conduite"
     },
     "t": "area",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Start investigation",
      "fr": "Enquêter"
     },
     "icon": "arrow-right",
     "from": [
      "OPEN"
     ],
     "to": "PROGRESS",
     "by": [
      "tech",
      "lead"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a1",
     "l": {
      "en": "Conclude",
      "fr": "Conclure"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "CLOSED",
     "by": [
      "lead"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "discards",
   "n": {
    "en": "Discard register",
    "fr": "Registre des destructions"
   },
   "sub": {
    "en": "Every unit destroyed, with reason and witness.",
    "fr": "Motif et témoin."
   },
   "icon": "trash",
   "pre": "DSC",
   "start": "PENDING",
   "create": {
    "l": {
     "en": "Record a discard",
     "fr": "Déclarer"
    },
    "by": [
     "tech"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Unit number",
      "fr": "Poche"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Reason",
      "fr": "Motif"
     },
     "t": "select",
     "o": [
      {
       "v": "Expired",
       "l": {
        "en": "Expired",
        "fr": "Périmée"
       }
      },
      {
       "v": "Broken",
       "l": {
        "en": "Broken",
        "fr": "Cassée"
       }
      },
      {
       "v": "Screening positive",
       "l": {
        "en": "Screening positive",
        "fr": "Dépistage positif"
       }
      },
      {
       "v": "Returned warm",
       "l": {
        "en": "Returned warm",
        "fr": "Retour hors température"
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
      "en": "Witness the destruction",
      "fr": "Témoin de destruction"
     },
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "DONE",
     "by": [
      "tech",
      "lead"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    }
   ]
  },
  {
   "id": "register",
   "n": {
    "en": "Mortuary register",
    "fr": "Registre de la morgue"
   },
   "sub": {
    "en": "Who is here, where, identified or not.",
    "fr": "Présents et identité."
   },
   "icon": "book",
   "pre": "MRG",
   "start": "PROGRESS",
   "create": null,
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Name",
      "fr": "Nom"
     },
     "t": "text",
     "r": false
    },
    {
     "k": "f1",
     "l": {
      "en": "Record number",
      "fr": "Dossier"
     },
     "t": "text",
     "r": false
    },
    {
     "k": "f2",
     "l": {
      "en": "Received",
      "fr": "Reçu le"
     },
     "t": "date",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Storage place",
      "fr": "Case"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Identification",
      "fr": "Identification"
     },
     "t": "select",
     "o": [
      {
       "v": "Identified",
       "l": {
        "en": "Identified",
        "fr": "Identifié"
       }
      },
      {
       "v": "Unidentified",
       "l": {
        "en": "Unidentified",
        "fr": "Non identifié"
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
      "en": "Record identification",
      "fr": "Identifier"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "OK",
     "by": [
      "morgue"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Police notified",
      "fr": "Police informée"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "morgue",
      "director"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "mintake",
   "n": {
    "en": "Mortuary intake",
    "fr": "Admission à la morgue"
   },
   "sub": {
    "en": "Identity evidence, origin, authority and belongings.",
    "fr": "Identité, provenance, autorisation, effets."
   },
   "icon": "file-plus",
   "pre": "MIN",
   "start": "NEW",
   "create": {
    "l": {
     "en": "New intake",
     "fr": "Nouvelle admission"
    },
    "by": [
     "morgue"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Name",
      "fr": "Nom"
     },
     "t": "text",
     "r": false
    },
    {
     "k": "f1",
     "l": {
      "en": "Sex",
      "fr": "Sexe"
     },
     "t": "select",
     "o": [
      {
       "v": "Male",
       "l": {
        "en": "Male",
        "fr": "Masculin"
       }
      },
      {
       "v": "Female",
       "l": {
        "en": "Female",
        "fr": "Féminin"
       }
      }
     ],
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "From",
      "fr": "Provenance"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Authorising document",
      "fr": "Document d’autorisation"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Belongings",
      "fr": "Effets personnels"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f5",
     "l": {
      "en": "Identity evidence",
      "fr": "Preuve d’identité"
     },
     "t": "text",
     "r": false
    },
    {
     "k": "f6",
     "l": {
      "en": "Time received",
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
      "en": "Receive the body",
      "fr": "Réceptionner"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "DONE",
     "by": [
      "morgue"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Refuse: document missing",
      "fr": "Refuser : pièce manquante"
     },
     "icon": "x",
     "from": [
      "NEW"
     ],
     "to": "REJECTED",
     "by": [
      "morgue"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  {
   "id": "storage",
   "n": {
    "en": "Storage and custody transfer",
    "fr": "Conservation et transferts"
   },
   "sub": {
    "en": "Each move with seal, people, time and condition.",
    "fr": "Scellé, personnes, heure, état."
   },
   "icon": "arrows-exchange",
   "pre": "CUS",
   "start": "PENDING",
   "create": {
    "l": {
     "en": "Move a body",
     "fr": "Déplacer"
    },
    "by": [
     "morgue"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Name",
      "fr": "Nom"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "From",
      "fr": "De"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "To",
      "fr": "Vers"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Seal number",
      "fr": "Scellé"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Condition",
      "fr": "État"
     },
     "t": "area",
     "r": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Receiver confirms",
      "fr": "Le receveur confirme"
     },
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "DONE",
     "by": [
      "morgue",
      "director"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    }
   ]
  },
  {
   "id": "release",
   "n": {
    "en": "Release review",
    "fr": "Autorisation de sortie"
   },
   "sub": {
    "en": "Two checks before anyone leaves.",
    "fr": "Double contrôle."
   },
   "icon": "shield-check",
   "pre": "REL",
   "start": "PENDING",
   "create": {
    "l": {
     "en": "Ask for release",
     "fr": "Demander la sortie"
    },
    "by": [
     "morgue"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Name",
      "fr": "Nom"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Claimant",
      "fr": "Demandeur"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Relationship",
      "fr": "Lien"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Claimant identity document",
      "fr": "Pièce du demandeur"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Death certificate number",
      "fr": "Certificat de décès"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f5",
     "l": {
      "en": "Police or court clearance",
      "fr": "Autorisation police ou tribunal"
     },
     "t": "text",
     "r": false
    },
    {
     "k": "f6",
     "l": {
      "en": "Fees receipt",
      "fr": "Reçu des frais"
     },
     "t": "text",
     "r": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "l": {
      "en": "Check the documents",
      "fr": "Vérifier les pièces"
     },
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "PROGRESS",
     "by": [
      "morgue"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "l": {
      "en": "Authorise release",
      "fr": "Autoriser"
     },
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "OK",
     "by": [
      "director"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a2",
     "l": {
      "en": "Refuse",
      "fr": "Refuser"
     },
     "icon": "x",
     "from": [
      "PENDING",
      "PROGRESS"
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
   "id": "handover",
   "n": {
    "en": "Handover record",
    "fr": "Remise du corps"
   },
   "sub": {
    "en": "Recipient, authority, belongings and witnesses.",
    "fr": "Destinataire, effets, témoins."
   },
   "icon": "file-certificate",
   "pre": "HND",
   "start": "NEW",
   "create": {
    "l": {
     "en": "Record handover",
     "fr": "Enregistrer"
    },
    "by": [
     "morgue"
    ]
   },
   "f": [
    {
     "k": "f0",
     "l": {
      "en": "Name",
      "fr": "Nom"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f1",
     "l": {
      "en": "Release reference",
      "fr": "Référence de sortie"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f2",
     "l": {
      "en": "Recipient",
      "fr": "Destinataire"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f3",
     "l": {
      "en": "Belongings returned",
      "fr": "Effets remis"
     },
     "t": "area",
     "r": true
    },
    {
     "k": "f4",
     "l": {
      "en": "Witness",
      "fr": "Témoin"
     },
     "t": "text",
     "r": true
    },
    {
     "k": "f5",
     "l": {
      "en": "Time",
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
      "en": "Sign the handover",
      "fr": "Signer la remise"
     },
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "DONE",
     "by": [
      "morgue"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    }
   ]
  }
 ],
 "settings": [
  {
   "id": "bb",
   "icon": "droplet",
   "name": {
    "en": "Blood bank",
    "fr": "Banque du sang"
   },
   "desc": {
    "en": "Samples for the hospital to set.",
    "fr": "Exemples."
   },
   "rows": [
    {
     "k": "warn",
     "type": "number",
     "unit": {
      "en": "days",
      "fr": "jours"
     },
     "label": {
      "en": "Warn before expiry",
      "fr": "Alerte avant péremption"
     }
    },
    {
     "k": "res",
     "type": "number",
     "unit": {
      "en": "hours",
      "fr": "h"
     },
     "label": {
      "en": "Keep a reservation for",
      "fr": "Durée de réservation"
     }
    },
    {
     "k": "tests",
     "type": "chips",
     "label": {
      "en": "Screening tests required",
      "fr": "Tests de dépistage"
     }
    },
    {
     "k": "two",
     "type": "lock",
     "label": {
      "en": "Two people verify at the bedside",
      "fr": "Double vérification au lit"
     }
    }
   ]
  },
  {
   "id": "mm",
   "icon": "file-certificate",
   "name": {
    "en": "Mortuary",
    "fr": "Morgue"
   },
   "rows": [
    {
     "k": "places",
     "type": "number",
     "label": {
      "en": "Cold places",
      "fr": "Cases froides"
     }
    },
    {
     "k": "fee",
     "type": "number",
     "unit": {
      "en": "{currency}",
      "fr": "{currency}"
     },
     "label": {
      "en": "Daily storage fee",
      "fr": "Frais journaliers"
     }
    },
    {
     "k": "dual",
     "type": "lock",
     "label": {
      "en": "A second person authorises every release",
      "fr": "Seconde personne pour toute sortie"
     }
    }
   ]
  }
 ]
};
