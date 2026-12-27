// Generated from 18-support-services-clinics.html: labels, fields, states and steps of each register. No sample rows or values.
import type {DrawnSpec} from "./register/types";
export const SPEC_18:DrawnSpec={
 "key": "support",
 "setters": [
  "chief",
  "director"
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
  "READY": [
   "Cooked, waiting to leave",
   "Cuit, en attente de départ",
   "warn"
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
   "id": "diet",
   "en": "Dietitian",
   "fr": "Diététicienne",
   "menu": [
    "patients",
    "orders",
    "production",
    "delivery",
    "subst",
    "kincident"
   ]
  },
  {
   "id": "kitchen",
   "en": "Kitchen lead",
   "fr": "Chef de cuisine",
   "menu": [
    "production",
    "delivery",
    "subst",
    "kincident"
   ]
  },
  {
   "id": "nurse",
   "en": "Nurse",
   "fr": "Infirmière",
   "menu": [
    "patients",
    "orders",
    "delivery",
    "kincident",
    "obg",
    "ped",
    "car",
    "den",
    "der",
    "end",
    "onc",
    "reh",
    "work"
   ]
  },
  {
   "id": "biomed",
   "en": "Biomedical technician",
   "fr": "Technicien biomédical",
   "menu": [
    "assets",
    "commissioning",
    "work",
    "execution",
    "returns"
   ]
  },
  {
   "id": "specialist",
   "en": "Specialist doctor",
   "fr": "Médecin spécialiste",
   "menu": [
    "obg",
    "ped",
    "car",
    "den",
    "der",
    "end",
    "onc",
    "reh"
   ]
  },
  {
   "id": "chief",
   "en": "Department head",
   "fr": "Cheffe de service",
   "menu": [
    "assets",
    "commissioning",
    "work",
    "returns",
    "operations",
    "clinical",
    "history"
   ]
  },
  {
   "id": "director",
   "en": "Hospital director",
   "fr": "Directeur",
   "menu": [
    "operations",
    "clinical",
    "financial",
    "indicators",
    "schedules",
    "catalogue",
    "history",
    "returns",
    "submissions"
   ]
  },
  {
   "id": "stat",
   "en": "Statistician",
   "fr": "Statisticien",
   "menu": [
    "operations",
    "clinical",
    "financial",
    "indicators",
    "schedules",
    "catalogue",
    "history",
    "areas",
    "quality",
    "submissions",
    "archive",
    "reportforms"
   ]
  }
 ],
 "screens": {
  "patients": {
   "icon": "users",
   "n": [
    "Patients and diets",
    "Patients et régimes"
   ],
   "sub": [
    "Diet, restrictions and fasting now.",
    "Régime, restrictions, jeûne."
   ],
   "pre": "DPT",
   "start": "ACTIVE",
   "create": {
    "en": "Add a patient",
    "fr": "Ajouter",
    "by": [
     "nurse",
     "diet"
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
     "en": "Location",
     "fr": "Lit",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Diet",
     "fr": "Régime",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Restrictions and allergies",
     "fr": "Restrictions",
     "type": "text",
     "opts": [],
     "req": false
    },
    {
     "k": "f4",
     "en": "Fasting",
     "fr": "À jeun",
     "type": "select",
     "opts": [
      [
       "No",
       "Non"
      ],
      [
       "Yes",
       "Oui"
      ]
     ],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Update fasting",
     "fr": "Modifier le jeûne",
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "",
     "by": [
      "diet",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Discharged: close",
     "fr": "Sortie : clore",
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "CLOSED",
     "by": [
      "diet",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "orders": {
   "icon": "clipboard",
   "n": [
    "Diet orders",
    "Prescriptions de régime"
   ],
   "sub": [
    "Prescribed, checked and dated.",
    "Prescrit, vérifié, daté."
   ],
   "pre": "DIO",
   "start": "PENDING",
   "create": {
    "en": "New diet order",
    "fr": "Nouveau régime",
    "by": [
     "diet",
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
     "en": "Diet",
     "fr": "Régime",
     "type": "select",
     "opts": [
      [
       "Normal",
       "Normal"
      ],
      [
       "Diabetic",
       "Diabétique"
      ],
      [
       "Low salt",
       "Sans sel"
      ],
      [
       "Soft",
       "Mou"
      ],
      [
       "Liquid",
       "Liquide"
      ],
      [
       "Nil by mouth",
       "À jeun"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Texture",
     "fr": "Texture",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Restrictions",
     "fr": "Restrictions",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f4",
     "en": "From",
     "fr": "Du",
     "type": "date",
     "opts": [],
     "req": true
    },
    {
     "k": "f5",
     "en": "Prescriber",
     "fr": "Prescripteur",
     "type": "text",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Check restrictions and allergies",
     "fr": "Vérifier",
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "ACTIVE",
     "by": [
      "diet"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Change the diet",
     "fr": "Modifier",
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "PENDING",
     "by": [
      "diet"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Stop the diet",
     "fr": "Arrêter",
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "CLOSED",
     "by": [
      "diet",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "production": {
   "icon": "chef-hat",
   "n": [
    "Meal production",
    "Production des repas"
   ],
   "sub": [
    "Portions by meal and ward, with a cut-off.",
    "Portions et heure limite."
   ],
   "pre": "MPL",
   "start": "NEW",
   "create": {
    "en": "Plan a meal",
    "fr": "Planifier",
    "by": [
     "kitchen",
     "diet"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Meal",
     "fr": "Repas",
     "type": "select",
     "opts": [
      [
       "Breakfast",
       "Petit-déjeuner"
      ],
      [
       "Lunch",
       "Déjeuner"
      ],
      [
       "Dinner",
       "Dîner"
      ]
     ],
     "req": true
    },
    {
     "k": "f1",
     "en": "Ward",
     "fr": "Service",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Portions",
     "fr": "Portions",
     "type": "number",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Special diets",
     "fr": "Régimes",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Cut-off",
     "fr": "Heure limite",
     "type": "time",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Close the list at cut-off",
     "fr": "Arrêter la liste",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "kitchen",
      "diet"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Ready",
     "fr": "Prêt",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "READY",
     "by": [
      "kitchen"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Allow to leave",
     "fr": "Autoriser le départ",
     "icon": "arrow-right",
     "from": [
      "READY"
     ],
     "to": "DONE",
     "by": [
      "diet"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a3",
     "en": "Add late patients",
     "fr": "Ajouter les patients arrivés",
     "icon": "arrow-right",
     "from": [
      "NEW",
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "kitchen",
      "diet"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  "subst": {
   "icon": "replace",
   "n": [
    "Meal substitutions",
    "Remplacements de repas"
   ],
   "sub": [
    "Proposed by one person, decided by another.",
    "Proposé par l’un, décidé par l’autre."
   ],
   "pre": "SUB",
   "start": "PENDING",
   "create": {
    "en": "Propose a substitution",
    "fr": "Proposer",
    "by": [
     "kitchen",
     "diet"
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
     "en": "Planned meal",
     "fr": "Repas prévu",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Replacement",
     "fr": "Remplacement",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Reason",
     "fr": "Motif",
     "type": "area",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Approve",
     "fr": "Approuver",
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "OK",
     "by": [
      "diet"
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
      "diet"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "kincident": {
   "icon": "alert-circle",
   "n": [
    "Kitchen incidents",
    "Incidents de cuisine"
   ],
   "sub": [
    "Food safety and delivery problems, escalated and resolved.",
    "Hygiène et distribution, signalés et résolus."
   ],
   "pre": "KIN",
   "start": "OPEN",
   "create": {
    "en": "Report an incident",
    "fr": "Signaler",
    "by": [
     "kitchen",
     "diet",
     "nurse"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "What happened",
     "fr": "Faits",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Severity",
     "fr": "Gravité",
     "type": "select",
     "opts": [
      [
       "Low",
       "Faible"
      ],
      [
       "High",
       "Élevée"
      ],
      [
       "Critical",
       "Critique"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Meal or ward",
     "fr": "Repas ou service",
     "type": "text",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Escalate",
     "fr": "Signaler plus haut",
     "icon": "arrow-right",
     "from": [
      "OPEN"
     ],
     "to": "ALERT",
     "by": [
      "kitchen",
      "diet",
      "chief"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Resolve",
     "fr": "Résoudre",
     "icon": "arrow-right",
     "from": [
      "OPEN",
      "ALERT"
     ],
     "to": "DONE",
     "by": [
      "chief",
      "diet"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "delivery": {
   "icon": "tray",
   "n": [
    "Meal delivery",
    "Distribution"
   ],
   "sub": [
    "Right patient, right tray, or why not.",
    "Bon patient, bon plateau."
   ],
   "pre": "MDL",
   "start": "NEW",
   "create": {
    "en": "Load a tray",
    "fr": "Charger un plateau",
    "by": [
     "kitchen"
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
     "en": "Meal",
     "fr": "Repas",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Diet on tray",
     "fr": "Régime du plateau",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Time",
     "fr": "Heure",
     "type": "time",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Confirm delivered",
     "fr": "Livré",
     "icon": "check",
     "from": [
      "NEW"
     ],
     "to": "DONE",
     "by": [
      "nurse",
      "kitchen"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Not delivered",
     "fr": "Non livré",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "REJECTED",
     "by": [
      "nurse",
      "kitchen"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Wrong tray: stop",
     "fr": "Mauvais plateau",
     "icon": "arrow-right",
     "from": [
      "NEW"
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
     "en": "Replaced",
     "fr": "Remplacé",
     "icon": "arrow-right",
     "from": [
      "ALERT"
     ],
     "to": "DONE",
     "by": [
      "kitchen"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "assets": {
   "icon": "device-desktop",
   "n": [
    "Equipment register",
    "Registre des équipements"
   ],
   "sub": [
    "Where it is and when it is next serviced. The machines of the laboratory, imaging and sterilisation are followed in their own registers.",
    "Lieu et prochain entretien. Les appareils du laboratoire, de l’imagerie et de la stérilisation sont suivis dans leurs propres registres."
   ],
   "pre": "AST",
   "start": "OK",
   "create": {
    "en": "Register equipment",
    "fr": "Enregistrer",
    "by": [
     "biomed"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Asset",
     "fr": "Équipement",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Type",
     "fr": "Type",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Serial",
     "fr": "Série",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Location",
     "fr": "Lieu",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Next maintenance",
     "fr": "Prochain entretien",
     "type": "date",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Mark unsafe",
     "fr": "Déclarer dangereux",
     "icon": "arrow-right",
     "from": [
      "OK"
     ],
     "to": "ALERT",
     "by": [
      "biomed",
      "chief"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Made safe",
     "fr": "Remis en état",
     "icon": "arrow-right",
     "from": [
      "ALERT"
     ],
     "to": "OK",
     "by": [
      "biomed"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "commissioning": {
   "icon": "certificate",
   "n": [
    "Commissioning",
    "Mise en service"
   ],
   "sub": [
    "Supplier, warranty, installation and safety.",
    "Fournisseur, garantie, sécurité."
   ],
   "pre": "COM",
   "start": "NEW",
   "create": {
    "en": "Commission",
    "fr": "Mettre en service",
    "by": [
     "biomed"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Asset",
     "fr": "Équipement",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Supplier",
     "fr": "Fournisseur",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Warranty until",
     "fr": "Garantie",
     "type": "date",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Installed on",
     "fr": "Installé le",
     "type": "date",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Test evidence",
     "fr": "Preuves d’essai",
     "type": "area",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Record tests",
     "fr": "Noter les essais",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PENDING",
     "by": [
      "biomed"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Accept into service",
     "fr": "Mettre en service",
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "OK",
     "by": [
      "chief"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a2",
     "en": "Reject",
     "fr": "Refuser",
     "icon": "x",
     "from": [
      "NEW",
      "PENDING"
     ],
     "to": "REJECTED",
     "by": [
      "chief"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "work": {
   "icon": "tool",
   "n": [
    "Work orders",
    "Ordres de travail"
   ],
   "sub": [
    "Fault, severity, technician and due time.",
    "Panne, gravité, technicien."
   ],
   "pre": "WO",
   "start": "NEW",
   "create": {
    "en": "Report a fault",
    "fr": "Signaler une panne",
    "by": [
     "nurse",
     "biomed",
     "chief"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Asset",
     "fr": "Équipement",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Fault",
     "fr": "Panne",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Severity",
     "fr": "Gravité",
     "type": "select",
     "opts": [
      [
       "Low",
       "Faible"
      ],
      [
       "High",
       "Élevée"
      ],
      [
       "Unsafe",
       "Dangereux"
      ]
     ],
     "req": true
    },
    {
     "k": "f3",
     "en": "Technician",
     "fr": "Technicien",
     "type": "text",
     "opts": [],
     "req": false
    },
    {
     "k": "f4",
     "en": "Due",
     "fr": "Échéance",
     "type": "date",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Start work",
     "fr": "Commencer",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "biomed"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Waiting for parts",
     "fr": "Attente de pièces",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "HELD",
     "by": [
      "biomed"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Parts arrived",
     "fr": "Pièces reçues",
     "icon": "arrow-right",
     "from": [
      "HELD"
     ],
     "to": "PROGRESS",
     "by": [
      "biomed"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Finish",
     "fr": "Terminer",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "biomed"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a4",
     "en": "Escalate overdue",
     "fr": "Signaler le retard",
     "icon": "arrow-right",
     "from": [
      "NEW",
      "PROGRESS",
      "HELD"
     ],
     "to": "ALERT",
     "by": [
      "biomed",
      "chief"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a5",
     "en": "Resume work",
     "fr": "Reprendre",
     "icon": "arrow-right",
     "from": [
      "ALERT"
     ],
     "to": "PROGRESS",
     "by": [
      "biomed"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  "execution": {
   "icon": "checklist",
   "n": [
    "Maintenance records",
    "Comptes rendus"
   ],
   "sub": [
    "Findings, parts, calibration and tests.",
    "Constats, pièces, étalonnage."
   ],
   "pre": "MEX",
   "start": "NEW",
   "create": {
    "en": "Write a record",
    "fr": "Rédiger",
    "by": [
     "biomed"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Work order",
     "fr": "Ordre",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Findings",
     "fr": "Constats",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Parts used",
     "fr": "Pièces",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f3",
     "en": "Calibration",
     "fr": "Étalonnage",
     "type": "text",
     "opts": [],
     "req": false
    },
    {
     "k": "f4",
     "en": "Tests after",
     "fr": "Essais",
     "type": "area",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Sign the record",
     "fr": "Signer",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "DONE",
     "by": [
      "biomed"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    }
   ]
  },
  "returns": {
   "icon": "shield-check",
   "n": [
    "Return to service or retirement",
    "Retour ou réforme"
   ],
   "sub": [
    "Safety test reviewed by another person.",
    "Contrôle par un tiers."
   ],
   "pre": "RTS",
   "start": "PENDING",
   "create": {
    "en": "Ask for return",
    "fr": "Demander",
    "by": [
     "biomed"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Asset",
     "fr": "Équipement",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Safety tests",
     "fr": "Essais de sécurité",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Restrictions",
     "fr": "Restrictions",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f3",
     "en": "Disposal evidence",
     "fr": "Preuve de destruction",
     "type": "text",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Return to service",
     "fr": "Remettre en service",
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "OK",
     "by": [
      "chief",
      "director"
     ],
     "second": true,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Retire",
     "fr": "Réformer",
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "CLOSED",
     "by": [
      "chief",
      "director"
     ],
     "second": true,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "obg": {
   "icon": "stethoscope",
   "n": [
    "Obstetrics and gynaecology",
    "Gynéco-obstétrique"
   ],
   "sub": [
    "Assessment, treatment and follow-up of each episode.",
    "Évaluation, traitement et suivi."
   ],
   "pre": "OBG",
   "start": "NEW",
   "create": {
    "en": "Enrol a patient",
    "fr": "Inscrire",
    "by": [
     "specialist",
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
     "en": "Sex",
     "fr": "Sexe",
     "type": "select",
     "opts": [
      [
       "Male",
       "Masculin"
      ],
      [
       "Female",
       "Féminin"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Referral",
     "fr": "Référence",
     "type": "text",
     "opts": [],
     "req": false
    },
    {
     "k": "f3",
     "en": "Team",
     "fr": "Équipe",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Assessment: Pregnancy dating, history, antenatal findings",
     "fr": "Évaluation",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f5",
     "en": "Treatment: Labour events or procedure",
     "fr": "Traitement",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f6",
     "en": "Follow-up: Postnatal outcome, newborn link",
     "fr": "Suivi",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f7",
     "en": "Next visit",
     "fr": "Prochaine visite",
     "type": "date",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Sign the assessment",
     "fr": "Signer l’évaluation",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Record treatment",
     "fr": "Noter le traitement",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Record follow-up",
     "fr": "Noter le suivi",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Close with outcome",
     "fr": "Clore",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a4",
     "en": "Transfer care",
     "fr": "Transférer",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "CLOSED",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a5",
     "en": "Visit done or missed",
     "fr": "Visite faite ou manquée",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  "ped": {
   "icon": "stethoscope",
   "n": [
    "Paediatrics and neonatology",
    "Pédiatrie et néonatologie"
   ],
   "sub": [
    "Assessment, treatment and follow-up of each episode.",
    "Évaluation, traitement et suivi."
   ],
   "pre": "PED",
   "start": "NEW",
   "create": {
    "en": "Enrol a patient",
    "fr": "Inscrire",
    "by": [
     "specialist",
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
     "en": "Sex",
     "fr": "Sexe",
     "type": "select",
     "opts": [
      [
       "Male",
       "Masculin"
      ],
      [
       "Female",
       "Féminin"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Referral",
     "fr": "Référence",
     "type": "text",
     "opts": [],
     "req": false
    },
    {
     "k": "f3",
     "en": "Team",
     "fr": "Équipe",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Assessment: Guardian, birth history, age, growth",
     "fr": "Évaluation",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f5",
     "en": "Treatment: Weight and its source, feeding, observations",
     "fr": "Traitement",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f6",
     "en": "Follow-up: Growth, immunisation, development",
     "fr": "Suivi",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f7",
     "en": "Next visit",
     "fr": "Prochaine visite",
     "type": "date",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Sign the assessment",
     "fr": "Signer l’évaluation",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Record treatment",
     "fr": "Noter le traitement",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Record follow-up",
     "fr": "Noter le suivi",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Close with outcome",
     "fr": "Clore",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a4",
     "en": "Transfer care",
     "fr": "Transférer",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "CLOSED",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a5",
     "en": "Visit done or missed",
     "fr": "Visite faite ou manquée",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  "car": {
   "icon": "stethoscope",
   "n": [
    "Cardiology",
    "Cardiologie"
   ],
   "sub": [
    "Assessment, treatment and follow-up of each episode.",
    "Évaluation, traitement et suivi."
   ],
   "pre": "CAR",
   "start": "NEW",
   "create": {
    "en": "Enrol a patient",
    "fr": "Inscrire",
    "by": [
     "specialist",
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
     "en": "Sex",
     "fr": "Sexe",
     "type": "select",
     "opts": [
      [
       "Male",
       "Masculin"
      ],
      [
       "Female",
       "Féminin"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Referral",
     "fr": "Référence",
     "type": "text",
     "opts": [],
     "req": false
    },
    {
     "k": "f3",
     "en": "Team",
     "fr": "Équipe",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Assessment: History, symptoms, investigations",
     "fr": "Évaluation",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f5",
     "en": "Treatment: ECG or study, procedure, monitoring",
     "fr": "Traitement",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f6",
     "en": "Follow-up: Symptoms, outcome, monitoring plan",
     "fr": "Suivi",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f7",
     "en": "Next visit",
     "fr": "Prochaine visite",
     "type": "date",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Sign the assessment",
     "fr": "Signer l’évaluation",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Record treatment",
     "fr": "Noter le traitement",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Record follow-up",
     "fr": "Noter le suivi",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Close with outcome",
     "fr": "Clore",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a4",
     "en": "Transfer care",
     "fr": "Transférer",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "CLOSED",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a5",
     "en": "Visit done or missed",
     "fr": "Visite faite ou manquée",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  "den": {
   "icon": "stethoscope",
   "n": [
    "Dentistry",
    "Dentisterie"
   ],
   "sub": [
    "Assessment, treatment and follow-up of each episode.",
    "Évaluation, traitement et suivi."
   ],
   "pre": "DEN",
   "start": "NEW",
   "create": {
    "en": "Enrol a patient",
    "fr": "Inscrire",
    "by": [
     "specialist",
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
     "en": "Sex",
     "fr": "Sexe",
     "type": "select",
     "opts": [
      [
       "Male",
       "Masculin"
      ],
      [
       "Female",
       "Féminin"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Referral",
     "fr": "Référence",
     "type": "text",
     "opts": [],
     "req": false
    },
    {
     "k": "f3",
     "en": "Team",
     "fr": "Équipe",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Assessment: Tooth chart, findings, consent",
     "fr": "Évaluation",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f5",
     "en": "Treatment: Tooth, procedure, materials, anaesthetic",
     "fr": "Traitement",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f6",
     "en": "Follow-up: Healing, complications, recall",
     "fr": "Suivi",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f7",
     "en": "Next visit",
     "fr": "Prochaine visite",
     "type": "date",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Sign the assessment",
     "fr": "Signer l’évaluation",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Record treatment",
     "fr": "Noter le traitement",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Record follow-up",
     "fr": "Noter le suivi",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Close with outcome",
     "fr": "Clore",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a4",
     "en": "Transfer care",
     "fr": "Transférer",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "CLOSED",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a5",
     "en": "Visit done or missed",
     "fr": "Visite faite ou manquée",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  "der": {
   "icon": "stethoscope",
   "n": [
    "Dermatology",
    "Dermatologie"
   ],
   "sub": [
    "Assessment, treatment and follow-up of each episode.",
    "Évaluation, traitement et suivi."
   ],
   "pre": "DER",
   "start": "NEW",
   "create": {
    "en": "Enrol a patient",
    "fr": "Inscrire",
    "by": [
     "specialist",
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
     "en": "Sex",
     "fr": "Sexe",
     "type": "select",
     "opts": [
      [
       "Male",
       "Masculin"
      ],
      [
       "Female",
       "Féminin"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Referral",
     "fr": "Référence",
     "type": "text",
     "opts": [],
     "req": false
    },
    {
     "k": "f3",
     "en": "Team",
     "fr": "Équipe",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Assessment: Lesion location, findings, image consent",
     "fr": "Évaluation",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f5",
     "en": "Treatment: Procedure, specimen, treatment",
     "fr": "Traitement",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f6",
     "en": "Follow-up: Lesion changes, response",
     "fr": "Suivi",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f7",
     "en": "Next visit",
     "fr": "Prochaine visite",
     "type": "date",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Sign the assessment",
     "fr": "Signer l’évaluation",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Record treatment",
     "fr": "Noter le traitement",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Record follow-up",
     "fr": "Noter le suivi",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Close with outcome",
     "fr": "Clore",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a4",
     "en": "Transfer care",
     "fr": "Transférer",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "CLOSED",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a5",
     "en": "Visit done or missed",
     "fr": "Visite faite ou manquée",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  "end": {
   "icon": "stethoscope",
   "n": [
    "Chronic disease and endocrinology",
    "Maladies chroniques et endocrinologie"
   ],
   "sub": [
    "Assessment, treatment and follow-up of each episode.",
    "Évaluation, traitement et suivi."
   ],
   "pre": "END",
   "start": "NEW",
   "create": {
    "en": "Enrol a patient",
    "fr": "Inscrire",
    "by": [
     "specialist",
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
     "en": "Sex",
     "fr": "Sexe",
     "type": "select",
     "opts": [
      [
       "Male",
       "Masculin"
      ],
      [
       "Female",
       "Féminin"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Referral",
     "fr": "Référence",
     "type": "text",
     "opts": [],
     "req": false
    },
    {
     "k": "f3",
     "en": "Team",
     "fr": "Équipe",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Assessment: Condition, markers, risk",
     "fr": "Évaluation",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f5",
     "en": "Treatment: Goals, medicines, education",
     "fr": "Traitement",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f6",
     "en": "Follow-up: Trends, adherence, complications",
     "fr": "Suivi",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f7",
     "en": "Next visit",
     "fr": "Prochaine visite",
     "type": "date",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Sign the assessment",
     "fr": "Signer l’évaluation",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Record treatment",
     "fr": "Noter le traitement",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Record follow-up",
     "fr": "Noter le suivi",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Close with outcome",
     "fr": "Clore",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a4",
     "en": "Transfer care",
     "fr": "Transférer",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "CLOSED",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a5",
     "en": "Visit done or missed",
     "fr": "Visite faite ou manquée",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  "onc": {
   "icon": "stethoscope",
   "n": [
    "Oncology",
    "Oncologie"
   ],
   "sub": [
    "Assessment, treatment and follow-up of each episode.",
    "Évaluation, traitement et suivi."
   ],
   "pre": "ONC",
   "start": "NEW",
   "create": {
    "en": "Enrol a patient",
    "fr": "Inscrire",
    "by": [
     "specialist",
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
     "en": "Sex",
     "fr": "Sexe",
     "type": "select",
     "opts": [
      [
       "Male",
       "Masculin"
      ],
      [
       "Female",
       "Féminin"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Referral",
     "fr": "Référence",
     "type": "text",
     "opts": [],
     "req": false
    },
    {
     "k": "f3",
     "en": "Team",
     "fr": "Équipe",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Assessment: Pathology, stage, team decision, protocol",
     "fr": "Évaluation",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f5",
     "en": "Treatment: Regimen, cycle, checks",
     "fr": "Traitement",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f6",
     "en": "Follow-up: Response, toxicity, supportive care",
     "fr": "Suivi",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f7",
     "en": "Next visit",
     "fr": "Prochaine visite",
     "type": "date",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Sign the assessment",
     "fr": "Signer l’évaluation",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Record treatment",
     "fr": "Noter le traitement",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Record follow-up",
     "fr": "Noter le suivi",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Close with outcome",
     "fr": "Clore",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a4",
     "en": "Transfer care",
     "fr": "Transférer",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "CLOSED",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a5",
     "en": "Visit done or missed",
     "fr": "Visite faite ou manquée",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  "reh": {
   "icon": "stethoscope",
   "n": [
    "Rehabilitation",
    "Rééducation"
   ],
   "sub": [
    "Assessment, treatment and follow-up of each episode.",
    "Évaluation, traitement et suivi."
   ],
   "pre": "REH",
   "start": "NEW",
   "create": {
    "en": "Enrol a patient",
    "fr": "Inscrire",
    "by": [
     "specialist",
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
     "en": "Sex",
     "fr": "Sexe",
     "type": "select",
     "opts": [
      [
       "Male",
       "Masculin"
      ],
      [
       "Female",
       "Féminin"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Referral",
     "fr": "Référence",
     "type": "text",
     "opts": [],
     "req": false
    },
    {
     "k": "f3",
     "en": "Team",
     "fr": "Équipe",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Assessment: Function, scales, goals, precautions",
     "fr": "Évaluation",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f5",
     "en": "Treatment: Session, intervention, therapist",
     "fr": "Traitement",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f6",
     "en": "Follow-up: Functional change, aids, home plan",
     "fr": "Suivi",
     "type": "area",
     "opts": [],
     "req": false
    },
    {
     "k": "f7",
     "en": "Next visit",
     "fr": "Prochaine visite",
     "type": "date",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Sign the assessment",
     "fr": "Signer l’évaluation",
     "icon": "arrow-right",
     "from": [
      "NEW"
     ],
     "to": "PROGRESS",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Record treatment",
     "fr": "Noter le traitement",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Record follow-up",
     "fr": "Noter le suivi",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Close with outcome",
     "fr": "Clore",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "DONE",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a4",
     "en": "Transfer care",
     "fr": "Transférer",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "CLOSED",
     "by": [
      "specialist"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a5",
     "en": "Visit done or missed",
     "fr": "Visite faite ou manquée",
     "icon": "arrow-right",
     "from": [
      "PROGRESS"
     ],
     "to": "",
     "by": [
      "specialist",
      "nurse"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  "indicators": {
   "icon": "chart-bar",
   "n": [
    "Indicators",
    "Indicateurs"
   ],
   "sub": [
    "Defined, approved by another person, then measured.",
    "Défini, approuvé par un tiers, puis mesuré."
   ],
   "pre": "IND",
   "start": "PENDING",
   "create": {
    "en": "Propose an indicator",
    "fr": "Proposer",
    "by": [
     "stat"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Indicator",
     "fr": "Indicateur",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Numerator",
     "fr": "Numérateur",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Denominator",
     "fr": "Dénominateur",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "How often",
     "fr": "Fréquence",
     "type": "select",
     "opts": [
      [
       "Weekly",
       "Hebdomadaire"
      ],
      [
       "Monthly",
       "Mensuelle"
      ],
      [
       "Quarterly",
       "Trimestrielle"
      ]
     ],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Approve",
     "fr": "Approuver",
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "ACTIVE",
     "by": [
      "director",
      "chief"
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
      "director",
      "chief"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a2",
     "en": "Calculate now",
     "fr": "Calculer",
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "",
     "by": [
      "stat"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Retire",
     "fr": "Retirer",
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "OFF",
     "by": [
      "stat"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "schedules": {
   "icon": "calendar",
   "n": [
    "Report schedules",
    "Envois programmés"
   ],
   "sub": [
    "Which report runs, when and for whom.",
    "Quel rapport, quand, pour qui."
   ],
   "pre": "SCH",
   "start": "ACTIVE",
   "create": {
    "en": "Schedule a report",
    "fr": "Programmer",
    "by": [
     "stat"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Report",
     "fr": "Rapport",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "How often",
     "fr": "Fréquence",
     "type": "select",
     "opts": [
      [
       "Daily",
       "Quotidienne"
      ],
      [
       "Weekly",
       "Hebdomadaire"
      ],
      [
       "Monthly",
       "Mensuelle"
      ]
     ],
     "req": true
    },
    {
     "k": "f2",
     "en": "Next run",
     "fr": "Prochain envoi",
     "type": "date",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "For",
     "fr": "Destinataires",
     "type": "text",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Stop",
     "fr": "Arrêter",
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "OFF",
     "by": [
      "stat",
      "director"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Start again",
     "fr": "Reprendre",
     "icon": "arrow-right",
     "from": [
      "OFF"
     ],
     "to": "ACTIVE",
     "by": [
      "stat"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    }
   ]
  },
  "operations": {
   "icon": "chart-bar",
   "n": [
    "Hospital operations",
    "Activité de l’hôpital"
   ],
   "sub": [
    "Activity, capacity and how fresh each figure is.",
    "Activité, capacité, fraîcheur."
   ],
   "pre": "OPS",
   "start": "ACTIVE",
   "create": null,
   "f": [
    {
     "k": "f0",
     "en": "Measure",
     "fr": "Indicateur",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Value",
     "fr": "Valeur",
     "type": "number",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Definition",
     "fr": "Définition",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Period",
     "fr": "Période",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Updated",
     "fr": "Mis à jour",
     "type": "time",
     "opts": [],
     "req": true
    }
   ],
   "acts": []
  },
  "clinical": {
   "icon": "chart-dots",
   "n": [
    "Clinical analytics",
    "Analyses cliniques"
   ],
   "sub": [
    "Numerators, denominators and exclusions.",
    "Numérateurs, dénominateurs, exclusions."
   ],
   "pre": "CAN",
   "start": "ACTIVE",
   "create": null,
   "f": [
    {
     "k": "f0",
     "en": "Measure",
     "fr": "Indicateur",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Numerator",
     "fr": "Numérateur",
     "type": "number",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Denominator",
     "fr": "Dénominateur",
     "type": "number",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Exclusions",
     "fr": "Exclusions",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f4",
     "en": "Period",
     "fr": "Période",
     "type": "text",
     "opts": [],
     "req": true
    }
   ],
   "acts": []
  },
  "financial": {
   "icon": "cash",
   "n": [
    "Financial analytics",
    "Analyses financières"
   ],
   "sub": [
    "Revenue, receivables and reconciliation.",
    "Recettes, créances, rapprochement."
   ],
   "pre": "FAN",
   "start": "ACTIVE",
   "create": null,
   "f": [
    {
     "k": "f0",
     "en": "Measure",
     "fr": "Indicateur",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Amount ({currency})",
     "fr": "Montant ({currency})",
     "type": "number",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Reconciled",
     "fr": "Rapproché",
     "type": "select",
     "opts": [
      [
       "Yes",
       "Oui"
      ],
      [
       "No",
       "Non"
      ]
     ],
     "req": true
    },
    {
     "k": "f3",
     "en": "Period",
     "fr": "Période",
     "type": "text",
     "opts": [],
     "req": true
    }
   ],
   "acts": []
  },
  "catalogue": {
   "icon": "report",
   "n": [
    "Report catalogue",
    "Catalogue des rapports"
   ],
   "sub": [
    "What can be run, by whom and how often.",
    "Qui lance quoi."
   ],
   "pre": "RPT",
   "start": "ACTIVE",
   "create": {
    "en": "Add a report",
    "fr": "Ajouter",
    "by": [
     "stat"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Report",
     "fr": "Rapport",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Who may run it",
     "fr": "Qui peut",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Parameters",
     "fr": "Paramètres",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Refresh",
     "fr": "Actualisation",
     "type": "text",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Run the report",
     "fr": "Lancer",
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "",
     "by": [
      "stat",
      "director"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Stop offering",
     "fr": "Retirer",
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "OFF",
     "by": [
      "stat"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "history": {
   "icon": "file-export",
   "n": [
    "Report exports",
    "Exports"
   ],
   "sub": [
    "Scope, format, approval and expiry.",
    "Portée, format, approbation."
   ],
   "pre": "EXR",
   "start": "PENDING",
   "create": {
    "en": "Ask for an export",
    "fr": "Demander un export",
    "by": [
     "stat",
     "chief"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Report",
     "fr": "Rapport",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Scope",
     "fr": "Portée",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Format",
     "fr": "Format",
     "type": "select",
     "opts": [
      [
       "PDF",
       "PDF"
      ],
      [
       "CSV",
       "CSV"
      ]
     ],
     "req": true
    },
    {
     "k": "f3",
     "en": "Expires",
     "fr": "Expire",
     "type": "date",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Approve",
     "fr": "Approuver",
     "icon": "check",
     "from": [
      "PENDING"
     ],
     "to": "DONE",
     "by": [
      "director",
      "chief"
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
      "director",
      "chief"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "areas": {
   "icon": "layout-grid",
   "n": [
    "Reporting areas",
    "Domaines de déclaration"
   ],
   "sub": [
    "Figures per area and what was not captured.",
    "Chiffres et manques."
   ],
   "pre": "ARE",
   "start": "OPEN",
   "create": {
    "en": "Add a figure",
    "fr": "Ajouter",
    "by": [
     "stat"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Area",
     "fr": "Domaine",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Period",
     "fr": "Période",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Figure",
     "fr": "Chiffre",
     "type": "number",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Not captured",
     "fr": "Non saisi",
     "type": "area",
     "opts": [],
     "req": false
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Enter paper register total",
     "fr": "Saisir le total papier",
     "icon": "arrow-right",
     "from": [
      "OPEN"
     ],
     "to": "",
     "by": [
      "stat"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Validate",
     "fr": "Valider",
     "icon": "arrow-right",
     "from": [
      "OPEN"
     ],
     "to": "DONE",
     "by": [
      "stat"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    }
   ]
  },
  "quality": {
   "icon": "alert-circle",
   "n": [
    "Data needing attention",
    "Données à vérifier"
   ],
   "sub": [
    "Checks and correction requests.",
    "Contrôles et corrections."
   ],
   "pre": "DQA",
   "start": "OPEN",
   "create": {
    "en": "Raise a check",
    "fr": "Signaler",
    "by": [
     "stat"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Check",
     "fr": "Contrôle",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Record or figure",
     "fr": "Fiche ou chiffre",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Problem",
     "fr": "Problème",
     "type": "area",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Asked of",
     "fr": "Demandé à",
     "type": "text",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Ask for correction",
     "fr": "Demander",
     "icon": "arrow-right",
     "from": [
      "OPEN"
     ],
     "to": "SENT",
     "by": [
      "stat"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a1",
     "en": "Corrected",
     "fr": "Corrigé",
     "icon": "arrow-right",
     "from": [
      "SENT",
      "OPEN"
     ],
     "to": "DONE",
     "by": [
      "stat"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    }
   ]
  },
  "submissions": {
   "icon": "send",
   "n": [
    "Prepare and submit reports",
    "Préparer et transmettre"
   ],
   "sub": [
    "Content, approval and submission.",
    "Contenu, approbation, envoi."
   ],
   "pre": "SBM",
   "start": "NEW",
   "create": {
    "en": "New report",
    "fr": "Nouveau rapport",
    "by": [
     "stat"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Report type",
     "fr": "Type",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Period",
     "fr": "Période",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Content",
     "fr": "Contenu",
     "type": "area",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Send for approval",
     "fr": "Soumettre",
     "icon": "check",
     "from": [
      "NEW"
     ],
     "to": "PENDING",
     "by": [
      "stat"
     ],
     "second": false,
     "reason": false,
     "confirm": true
    },
    {
     "id": "a1",
     "en": "Approve",
     "fr": "Approuver",
     "icon": "check",
     "from": [
      "PENDING"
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
     "en": "Send back",
     "fr": "Renvoyer",
     "icon": "arrow-right",
     "from": [
      "PENDING"
     ],
     "to": "NEW",
     "by": [
      "director"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a3",
     "en": "Submit",
     "fr": "Transmettre",
     "icon": "arrow-right",
     "from": [
      "OK"
     ],
     "to": "SENT",
     "by": [
      "stat"
     ],
     "second": false,
     "reason": false,
     "confirm": false
    },
    {
     "id": "a4",
     "en": "Record the receipt",
     "fr": "Accusé de réception",
     "icon": "arrow-right",
     "from": [
      "SENT"
     ],
     "to": "DONE",
     "by": [
      "stat"
     ],
     "second": false,
     "reason": true,
     "confirm": false
    },
    {
     "id": "a5",
     "en": "Revise",
     "fr": "Réviser",
     "icon": "arrow-right",
     "from": [
      "DONE"
     ],
     "to": "NEW",
     "by": [
      "stat"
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
    "Report archive",
    "Archives"
   ],
   "sub": [
    "Submitted versions and transmissions.",
    "Versions transmises."
   ],
   "pre": "ARC",
   "start": "CLOSED",
   "create": null,
   "f": [
    {
     "k": "f0",
     "en": "Report",
     "fr": "Rapport",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Revision",
     "fr": "Révision",
     "type": "number",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Sent on",
     "fr": "Envoyé le",
     "type": "date",
     "opts": [],
     "req": true
    },
    {
     "k": "f3",
     "en": "Recipient",
     "fr": "Destinataire",
     "type": "text",
     "opts": [],
     "req": true
    }
   ],
   "acts": []
  },
  "reportforms": {
   "icon": "forms",
   "n": [
    "Report forms",
    "Formulaires de rapport"
   ],
   "sub": [
    "Form versions, cells and national codes.",
    "Versions, cases, codes."
   ],
   "pre": "RFM",
   "start": "ACTIVE",
   "create": {
    "en": "New version",
    "fr": "Nouvelle version",
    "by": [
     "stat"
    ]
   },
   "f": [
    {
     "k": "f0",
     "en": "Form",
     "fr": "Formulaire",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f1",
     "en": "Version",
     "fr": "Version",
     "type": "text",
     "opts": [],
     "req": true
    },
    {
     "k": "f2",
     "en": "Cells and codes",
     "fr": "Cases et codes",
     "type": "area",
     "opts": [],
     "req": true
    }
   ],
   "acts": [
    {
     "id": "a0",
     "en": "Retire",
     "fr": "Retirer",
     "icon": "arrow-right",
     "from": [
      "ACTIVE"
     ],
     "to": "OFF",
     "by": [
      "stat"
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
   "id": "diet",
   "icon": "tray",
   "name": [
    "Meals",
    "Repas"
   ],
   "rows": [
    {
     "k": "cut",
     "type": "time",
     "label": [
      "Lunch list closes at",
      "Liste du déjeuner à"
     ]
    },
    {
     "k": "two",
     "type": "lock",
     "label": [
      "Allergies are checked on every diet order",
      "Allergies toujours vérifiées"
     ]
    }
   ]
  },
  {
   "id": "eq",
   "icon": "tool",
   "name": [
    "Equipment",
    "Équipements"
   ],
   "rows": [
    {
     "k": "warn",
     "type": "number",
     "label": [
      "Warn before maintenance",
      "Alerte avant entretien"
     ],
     "unit": [
      "days",
      "jours"
     ]
    },
    {
     "k": "u",
     "type": "lock",
     "label": [
      "Unsafe equipment cannot be used",
      "Équipement dangereux interdit"
     ]
    }
   ]
  },
  {
   "id": "sp",
   "icon": "stethoscope",
   "name": [
    "Specialty clinics",
    "Cliniques spécialisées"
   ],
   "rows": [
    {
     "k": "on",
     "type": "chips",
     "label": [
      "Clinics switched on",
      "Cliniques activées"
     ],
     "chips": [
      [
       "Obstetrics and gynaecology",
       "Gynéco-obstétrique"
      ],
      [
       "Paediatrics and neonatology",
       "Pédiatrie et néonatologie"
      ],
      [
       "Cardiology",
       "Cardiologie"
      ],
      [
       "Dentistry",
       "Dentisterie"
      ],
      [
       "Dermatology",
       "Dermatologie"
      ],
      [
       "Chronic disease and endocrinology",
       "Maladies chroniques et endocrinologie"
      ],
      [
       "Oncology",
       "Oncologie"
      ],
      [
       "Rehabilitation",
       "Rééducation"
      ]
     ]
    }
   ]
  },
  {
   "id": "rep",
   "icon": "report",
   "name": [
    "Reporting",
    "Rapports"
   ],
   "rows": [
    {
     "k": "day",
     "type": "number",
     "label": [
      "Monthly report due on day",
      "Rapport dû le"
     ]
    }
   ]
  }
 ]
};
