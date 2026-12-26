/**
 * Every visible word of the stock office pages drawn in 7-stock-office.html (13 December 2026) whose data no service gives yet, in English
 * and French: title, line, head buttons, count tiles, chips, filters, table columns, cards, the drawn empty line, and what is missing.
 * Generated from the drawing; sample names (people, kits, stores, item categories) are left out because they are data, not words.
 * Labels only: they decide nothing.
 */
import type {PageText} from "../drawn-work/DrawnWork";

export type StockSpecPage="issue-notes"|"ward-par-levels"|"transfers"|"returns"|"loans-and-consignment"|"items"|"batches-and-expiry"|"stores-and-bins"|"cold-chain"|"kits"|"receiving-queue"|"suppliers"|"supplier-returns"|"donations"|"stock-counts"|"adjustments"|"recall-and-quarantine"|"disposal"|"quality-complaints"|"store-inspections"|"count-reconciliation"|"issued-vs-received"|"controlled-register"|"batch-trace"|"reports"|"reorder"|"purchase-requisitions"|"purchase-orders"|"supplier-categories"|"stock-ledger"|"period-close"|"three-way-match"|"ward-consumption"|"supplier-statements"|"stock-and-accounts"|"settings"|"quotations"|"invoice-matching"|"contracts"|"budgets"|"audit-trail";
export const STOCK_SPEC:Record<StockSpecPage,{en:PageText;fr:PageText}>={
 "issue-notes": {
  "en": {
   "title": "Issue notes",
   "sub": "Every time stock left the store for a department",
   "chips": [
    "All",
    "Awaiting receipt",
    "Received",
    "Part received"
   ],
   "filters": [
    "Category",
    "Store",
    "Department",
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Issue note",
      "Department",
      "Lines",
      "Value",
      "Status",
      ""
     ]
    }
   ],
   "missing": "issue notes are printed from each request, but no list of them exists yet."
  },
  "fr": {
   "title": "Bons de sortie",
   "sub": "Chaque sortie du magasin vers un département",
   "chips": [
    "Tout",
    "En attente de réception",
    "Reçu",
    "Reçu en partie"
   ],
   "filters": [
    "Catégorie",
    "Magasin",
    "Département",
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Bon de sortie",
      "Département",
      "Lignes",
      "Valeur",
      "État",
      ""
     ]
    }
   ],
   "missing": "les bons de sortie s’impriment depuis chaque demande, mais aucune liste n’existe encore."
  }
 },
 "ward-par-levels": {
  "en": {
   "title": "Ward par levels",
   "sub": "Cupboard stock the departments should always hold",
   "chips": [
    "All",
    "Below par",
    "At par"
   ],
   "filters": [
    "Category",
    "Store"
   ],
   "lists": [
    {
     "cols": [
      "Item",
      "Department",
      "Par level",
      "In cupboard",
      "To top up",
      ""
     ]
    },
    {
     "title": "Top-up days",
     "cols": [
      "Department",
      "Top-up day"
     ]
    }
   ],
   "missing": "no ward cupboard par levels exist yet."
  },
  "fr": {
   "title": "Niveaux des services",
   "sub": "Stock d’armoire que les services doivent toujours avoir",
   "chips": [
    "Tout",
    "Sous le niveau",
    "Au niveau"
   ],
   "filters": [
    "Catégorie",
    "Magasin"
   ],
   "lists": [
    {
     "cols": [
      "Article",
      "Département",
      "Niveau de dotation",
      "Dans l’armoire",
      "À compléter",
      ""
     ]
    },
    {
     "title": "Jours de réappro",
     "cols": [
      "Département",
      "Jour de réappro"
     ]
    }
   ],
   "missing": "aucun niveau d’armoire des unités n’existe encore."
  }
 },
 "transfers": {
  "en": {
   "title": "Transfers",
   "sub": "Between stores. Stock is in transit until the receiving store accepts it",
   "actions": [
    "New transfer"
   ],
   "chips": [
    "All",
    "In transit",
    "Received"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Transfer",
      "Item",
      "From and to",
      "Quantity",
      "Status",
      ""
     ]
    }
   ],
   "missing": "transfers between stores are not in a list yet (today: bin to bin inside one store, on the transfer screen)."
  },
  "fr": {
   "title": "Transferts",
   "sub": "Entre magasins. Le stock est en transit jusqu’à acceptation",
   "actions": [
    "Nouveau transfert"
   ],
   "chips": [
    "Tout",
    "En transit",
    "Reçu"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Transfert",
      "Article",
      "De et vers",
      "Quantité",
      "État",
      ""
     ]
    }
   ],
   "missing": "les transferts entre magasins ne sont pas encore listés (aujourd’hui : d’emplacement à emplacement dans un magasin, sur l’écran des transferts)."
  }
 },
 "returns": {
  "en": {
   "title": "Returns",
   "sub": "Inspect returned stock before it goes back on the shelf",
   "chips": [
    "All",
    "Waiting inspection",
    "Restocked",
    "Quarantine"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Return",
      "Item",
      "Department",
      "Quantity",
      "Status",
      ""
     ]
    }
   ],
   "missing": "returns are not in a list yet (today: quarantine and disposition on the transfer and return screen)."
  },
  "fr": {
   "title": "Retours",
   "sub": "Inspecter le stock retourné avant remise en rayon",
   "chips": [
    "Tout",
    "En attente d’inspection",
    "Remis en rayon",
    "Quarantaine"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Retour",
      "Article",
      "Département",
      "Quantité",
      "État",
      ""
     ]
    }
   ],
   "missing": "les retours ne sont pas encore listés (aujourd’hui : quarantaine et décision sur l’écran des transferts et retours)."
  }
 },
 "loans-and-consignment": {
  "en": {
   "title": "Loans and consignment",
   "sub": "Stock lent, borrowed or held on consignment, each with a due date",
   "actions": [
    "New record"
   ],
   "chips": [
    "All",
    "Waiting approval",
    "Open",
    "Returned",
    "We lend",
    "We borrow",
    "Consignment"
   ],
   "lists": [
    {
     "cols": [
      "Record",
      "Partner",
      "Item",
      "Due",
      "Status",
      ""
     ]
    }
   ],
   "empty": "No loan or consignment recorded",
   "missing": "no loan or consignment record exists yet."
  },
  "fr": {
   "title": "Prêts et consignation",
   "sub": "Stock prêté, emprunté ou en consignation, avec échéance",
   "actions": [
    "Nouvel enregistrement"
   ],
   "chips": [
    "Tout",
    "En attente d’approbation",
    "Ouvert",
    "Retourné",
    "Nous prêtons",
    "Nous empruntons",
    "Consignation"
   ],
   "lists": [
    {
     "cols": [
      "Dossier",
      "Partenaire",
      "Article",
      "Échéance",
      "État",
      ""
     ]
    }
   ],
   "empty": "Aucun prêt ni consignation",
   "missing": "aucun enregistrement de prêt ou de dépôt n’existe encore."
  }
 },
 "items": {
  "en": {
   "title": "Items",
   "sub": "Item master: one record for every thing the hospital stocks",
   "kpis": [
    "Active items",
    "At or below reorder",
    "Out of stock",
    "Stock value"
   ],
   "chips": [
    "All",
    "Reorder",
    "Below minimum",
    "Out of stock",
    "In stock"
   ],
   "filters": [
    "Category",
    "Store"
   ],
   "lists": [
    {
     "cols": [
      "Item",
      "Subcategory",
      "Unit and pack",
      "Available",
      "State",
      ""
     ]
    }
   ],
   "missing": "this list is not connected yet; the item master is read on the stores inventory screen."
  },
  "fr": {
   "title": "Articles",
   "sub": "Fiche article : un enregistrement pour chaque article stocké",
   "kpis": [
    "Articles actifs",
    "Au seuil de réappro ou en dessous",
    "En rupture",
    "Valeur du stock"
   ],
   "chips": [
    "Tout",
    "Réapprovisionner",
    "Sous le minimum",
    "En rupture",
    "En stock"
   ],
   "filters": [
    "Catégorie",
    "Magasin"
   ],
   "lists": [
    {
     "cols": [
      "Article",
      "Sous-catégorie",
      "Unité et conditionnement",
      "Disponible",
      "État",
      ""
     ]
    }
   ],
   "missing": "cette liste n’est pas encore reliée ; le fichier des articles se lit sur l’écran de l’inventaire du magasin."
  }
 },
 "batches-and-expiry": {
  "en": {
   "title": "Batches and expiry",
   "sub": "Warning starts 90 days before expiry (setting)",
   "actions": [
    "Expiry list"
   ],
   "kpis": [
    "Expired, still in stock",
    "Expiring soon",
    "Value at risk",
    "Held, not usable"
   ],
   "chips": [
    "All",
    "Expired",
    "Expiring",
    "Quarantine",
    "Recalled",
    "Available"
   ],
   "filters": [
    "Category",
    "Store",
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Item",
      "Batch",
      "Expiry",
      "Quantity",
      "Status",
      ""
     ]
    },
    {
     "title": "Controlled medicines",
     "cols": [
      "Item",
      "Balance",
      "Last balance check",
      ""
     ]
    }
   ],
   "missing": "no batch and expiry list exists yet."
  },
  "fr": {
   "title": "Lots et péremption",
   "sub": "L’alerte commence 90 jours avant péremption (réglage)",
   "actions": [
    "Liste des péremptions"
   ],
   "kpis": [
    "Périmé, encore en stock",
    "Expire bientôt",
    "Valeur à risque",
    "Bloqué, inutilisable"
   ],
   "chips": [
    "Tout",
    "Périmé",
    "Expire bientôt",
    "Quarantaine",
    "Rappelé",
    "Disponible"
   ],
   "filters": [
    "Catégorie",
    "Magasin",
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Article",
      "Lot",
      "Péremption",
      "Quantité",
      "État",
      ""
     ]
    },
    {
     "title": "Médicaments contrôlés",
     "cols": [
      "Article",
      "Solde",
      "Dernier contrôle du solde",
      ""
     ]
    }
   ],
   "missing": "aucune liste des lots et péremptions n’existe encore."
  }
 },
 "stores-and-bins": {
  "en": {
   "title": "Stores and bins",
   "sub": "Where stock lives. Bins are set up by the stores manager",
   "lists": [
    {
     "cols": [
      "Bin",
      "Batches",
      "Units"
     ]
    }
   ],
   "missing": "no store and bin register exists yet."
  },
  "fr": {
   "title": "Magasins et casiers",
   "sub": "Où se trouve le stock. Les casiers sont définis par le responsable",
   "lists": [
    {
     "cols": [
      "Casier",
      "Lots",
      "Unités"
     ]
    }
   ],
   "missing": "aucun registre des magasins et emplacements n’existe encore."
  }
 },
 "cold-chain": {
  "en": {
   "title": "Cold chain",
   "sub": "Cold room must stay between 2 and 8 °C (setting)",
   "actions": [
    "Record temperature"
   ],
   "lists": [
    {
     "title": "Readings",
     "cols": [
      "Date and time",
      "Unit",
      "Temperature",
      "Recorded by",
      "Result"
     ]
    },
    {
     "title": "Stock in the cold room",
     "cols": [
      "Item",
      "Batch",
      "Quantity",
      "Status"
     ]
    }
   ],
   "missing": "no temperature log exists yet."
  },
  "fr": {
   "title": "Chaîne du froid",
   "sub": "La chambre froide doit rester entre 2 et 8 °C (réglage)",
   "actions": [
    "Relever la température"
   ],
   "lists": [
    {
     "title": "Relevés",
     "cols": [
      "Date et heure",
      "Unité",
      "Température",
      "Saisi par",
      "Résultat"
     ]
    },
    {
     "title": "Stock en chambre froide",
     "cols": [
      "Article",
      "Lot",
      "Quantité",
      "État"
     ]
    }
   ],
   "missing": "aucun relevé de température n’existe encore."
  }
 },
 "kits": {
  "en": {
   "title": "Kits",
   "sub": "A kit adds its items to a request in one step",
   "lists": [
    {
     "cols": [
      "Item",
      "Per kit",
      "Available"
     ]
    }
   ],
   "missing": "no kits exist yet."
  },
  "fr": {
   "title": "Kits",
   "sub": "Un kit ajoute ses articles à une demande en une fois",
   "lists": [
    {
     "cols": [
      "Article",
      "Par kit",
      "Disponible"
     ]
    }
   ],
   "missing": "aucun kit n’existe encore."
  }
 },
 "receiving-queue": {
  "en": {
   "title": "Receiving queue",
   "sub": "New goods stay in quarantine until a second person inspects them",
   "chips": [
    "All",
    "To inspect",
    "Released",
    "Rejected"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "title": "Orders waiting for delivery",
     "cols": [
      "Order",
      "Supplier",
      "Due",
      ""
     ]
    },
    {
     "cols": [
      "Note",
      "Supplier",
      "Order",
      "Received by",
      "Status",
      ""
     ]
    }
   ],
   "missing": "this list is not connected yet; goods are received on the stores receipt screen."
  },
  "fr": {
   "title": "File de réception",
   "sub": "Les nouvelles marchandises restent en quarantaine jusqu’à inspection",
   "chips": [
    "Tout",
    "À inspecter",
    "Libéré",
    "Rejeté"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "title": "Commandes en attente de livraison",
     "cols": [
      "Commande",
      "Fournisseur",
      "Échéance",
      ""
     ]
    },
    {
     "cols": [
      "Note",
      "Fournisseur",
      "Commande",
      "Reçu par",
      "État",
      ""
     ]
    }
   ],
   "missing": "cette liste n’est pas encore reliée ; les marchandises se reçoivent sur l’écran de réception du magasin."
  }
 },
 "suppliers": {
  "en": {
   "title": "Suppliers",
   "sub": "Read only: who supplies what",
   "actions": [
    "Supplier list"
   ],
   "kpis": [
    "Suppliers",
    "Approved",
    "Pending approval",
    "Documents expired"
   ],
   "chips": [
    "All",
    "Approved",
    "Pending",
    "Suspended"
   ],
   "filters": [
    "Supplier category",
    "Contract"
   ],
   "lists": [
    {
     "cols": [
      "Supplier",
      "Category",
      "Score",
      "Contract",
      "Status",
      ""
     ]
    }
   ],
   "missing": "this list is not connected yet; suppliers are read on the supplier directory screen."
  },
  "fr": {
   "title": "Fournisseurs",
   "sub": "Lecture seule : qui fournit quoi",
   "actions": [
    "Liste des fournisseurs"
   ],
   "kpis": [
    "Fournisseurs",
    "Approuvé",
    "En attente d’approbation",
    "Documents expirés"
   ],
   "chips": [
    "Tout",
    "Approuvé",
    "En attente",
    "Suspendu"
   ],
   "filters": [
    "Catégorie de fournisseur",
    "Contrat"
   ],
   "lists": [
    {
     "cols": [
      "Fournisseur",
      "Catégorie",
      "Score",
      "Contrat",
      "État",
      ""
     ]
    }
   ],
   "missing": "cette liste n’est pas encore reliée ; les fournisseurs se lisent sur l’écran de l’annuaire des fournisseurs."
  }
 },
 "supplier-returns": {
  "en": {
   "title": "Supplier returns",
   "sub": "Stock goes out of the store and a credit note is expected",
   "actions": [
    "Return to supplier"
   ],
   "chips": [
    "All",
    "Waiting credit",
    "Credited"
   ],
   "lists": [
    {
     "cols": [
      "Return",
      "Supplier",
      "Item",
      "Quantity",
      "Value",
      ""
     ]
    }
   ],
   "empty": "No supplier return yet",
   "missing": "no supplier return list exists yet."
  },
  "fr": {
   "title": "Retours fournisseur",
   "sub": "Le stock quitte le magasin et un avoir est attendu",
   "actions": [
    "Retour au fournisseur"
   ],
   "chips": [
    "Tout",
    "Avoir attendu",
    "Crédité"
   ],
   "lists": [
    {
     "cols": [
      "Retour",
      "Fournisseur",
      "Article",
      "Quantité",
      "Valeur",
      ""
     ]
    }
   ],
   "empty": "Aucun retour fournisseur",
   "missing": "aucune liste des retours fournisseurs n’existe encore."
  }
 },
 "donations": {
  "en": {
   "title": "Donations",
   "sub": "Given stock keeps its donor, value and any restriction",
   "actions": [
    "Receive donation"
   ],
   "chips": [
    "All"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Donation",
      "Donor",
      "Item",
      "Quantity",
      "Value",
      "Restriction"
     ]
    }
   ],
   "missing": "no donation record exists yet."
  },
  "fr": {
   "title": "Dons",
   "sub": "Le stock donné garde son donateur, sa valeur et ses restrictions",
   "actions": [
    "Recevoir un don"
   ],
   "chips": [
    "Tout"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Don",
      "Donateur",
      "Article",
      "Quantité",
      "Valeur",
      "Restriction"
     ]
    }
   ],
   "missing": "aucun enregistrement de don n’existe encore."
  }
 },
 "stock-counts": {
  "en": {
   "title": "Stock counts",
   "sub": "Counters never see the system figure. A second person approves the difference",
   "actions": [
    "Plan a count"
   ],
   "chips": [
    "All",
    "To count",
    "Waiting approval",
    "Closed",
    "Cycle",
    "Full"
   ],
   "filters": [
    "Category",
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Count",
      "What",
      "Store",
      "Lines",
      "Status",
      ""
     ]
    }
   ],
   "missing": "this list is not connected yet; counts are done on the stock count screen."
  },
  "fr": {
   "title": "Inventaires",
   "sub": "Les compteurs ne voient pas le chiffre du système. Une seconde personne approuve",
   "actions": [
    "Planifier un inventaire"
   ],
   "chips": [
    "Tout",
    "À compter",
    "En attente d’approbation",
    "Clôturé",
    "Cycle",
    "Complet"
   ],
   "filters": [
    "Catégorie",
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Inventaire",
      "Quoi",
      "Magasin",
      "Lignes",
      "État",
      ""
     ]
    }
   ],
   "missing": "cette liste n’est pas encore reliée ; les inventaires se font sur l’écran d’inventaire."
  }
 },
 "adjustments": {
  "en": {
   "title": "Adjustments",
   "sub": "Damage, loss and found stock. Nothing changes until another person approves",
   "actions": [
    "New adjustment"
   ],
   "chips": [
    "All",
    "Waiting",
    "Open",
    "Approved",
    "Rejected"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Adjustment",
      "Item and batch",
      "Change",
      "Reason",
      "Status",
      ""
     ]
    }
   ],
   "missing": "this list is not connected yet; adjustments are made on the stock count and adjustment screen."
  },
  "fr": {
   "title": "Ajustements",
   "sub": "Dégâts, pertes, trouvailles. Rien ne change sans une autre approbation",
   "actions": [
    "Nouvel ajustement"
   ],
   "chips": [
    "Tout",
    "En attente",
    "Ouvert",
    "Approuvé",
    "Rejeté"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Ajustement",
      "Article et lot",
      "Variation",
      "Motif",
      "État",
      ""
     ]
    }
   ],
   "missing": "cette liste n’est pas encore reliée ; les ajustements se font sur l’écran d’inventaire et d’ajustement."
  }
 },
 "recall-and-quarantine": {
  "en": {
   "title": "Recall and quarantine",
   "sub": "Held stock cannot be picked or issued",
   "actions": [
    "Start a recall"
   ],
   "chips": [
    "All",
    "Quarantine",
    "Recalled"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "title": "Recalls",
     "cols": []
    },
    {
     "title": "Held batches",
     "cols": [
      "Item",
      "Batch",
      "Quantity",
      "Status",
      ""
     ]
    }
   ],
   "empty": "No recall open",
   "missing": "no recall action or held-batch list exists yet."
  },
  "fr": {
   "title": "Rappel et quarantaine",
   "sub": "Le stock bloqué ne peut être ni prélevé ni sorti",
   "actions": [
    "Lancer un rappel"
   ],
   "chips": [
    "Tout",
    "Quarantaine",
    "Rappelé"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "title": "Rappels",
     "cols": []
    },
    {
     "title": "Lots bloqués",
     "cols": [
      "Article",
      "Lot",
      "Quantité",
      "État",
      ""
     ]
    }
   ],
   "empty": "Aucun rappel ouvert",
   "missing": "aucune action de rappel ni liste des lots bloqués n’existe encore."
  }
 },
 "disposal": {
  "en": {
   "title": "Disposal",
   "sub": "Expired, damaged or recalled stock is destroyed with a witness and a certificate",
   "lists": [
    {
     "cols": [
      "Disposal",
      "Item and batch",
      "Quantity",
      "Value",
      "Status",
      ""
     ]
    }
   ],
   "missing": "no disposal workflow or certificate exists yet."
  },
  "fr": {
   "title": "Élimination",
   "sub": "Le stock périmé, endommagé ou rappelé est détruit devant témoin, avec un certificat",
   "lists": [
    {
     "cols": [
      "Élimination",
      "Article et lot",
      "Quantité",
      "Valeur",
      "État",
      ""
     ]
    }
   ],
   "missing": "aucun circuit de destruction ni certificat n’existe encore."
  }
 },
 "quality-complaints": {
  "en": {
   "title": "Quality complaints",
   "sub": "Suspected substandard or falsified products. The batch is held until the pharmacist decides",
   "actions": [
    "Report a product"
   ],
   "chips": [
    "All",
    "Open",
    "Reported",
    "Closed"
   ],
   "lists": [
    {
     "cols": [
      "Complaint",
      "Item",
      "Supplier",
      "Status",
      ""
     ]
    }
   ],
   "empty": "No complaint recorded",
   "missing": "no quality complaint record exists yet."
  },
  "fr": {
   "title": "Réclamations qualité",
   "sub": "Produits suspects ou falsifiés. Le lot est bloqué jusqu’à décision du pharmacien",
   "actions": [
    "Signaler un produit"
   ],
   "chips": [
    "Tout",
    "Ouvert",
    "Signalé",
    "Clôturé"
   ],
   "lists": [
    {
     "cols": [
      "Réclamation",
      "Article",
      "Fournisseur",
      "État",
      ""
     ]
    }
   ],
   "empty": "Aucune réclamation",
   "missing": "aucun enregistrement de réclamation qualité n’existe encore."
  }
 },
 "store-inspections": {
  "en": {
   "title": "Store inspections",
   "sub": "Housekeeping, pest control and temperature mapping",
   "actions": [
    "Record inspection"
   ],
   "chips": [
    "All",
    "Passed",
    "Action needed",
    "Temperature mapping",
    "Pest control"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Inspection",
      "Store",
      "Result",
      "Note"
     ]
    }
   ],
   "missing": "no store inspection record exists yet."
  },
  "fr": {
   "title": "Inspections des magasins",
   "sub": "Entretien, lutte antiparasitaire et températures",
   "actions": [
    "Noter une inspection"
   ],
   "chips": [
    "Tout",
    "Réussi",
    "Action requise",
    "Cartographie des températures",
    "Lutte antiparasitaire"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Inspection",
      "Magasin",
      "Résultat",
      "Note"
     ]
    }
   ],
   "missing": "aucun enregistrement d’inspection du magasin n’existe encore."
  }
 },
 "count-reconciliation": {
  "en": {
   "title": "Count reconciliation",
   "sub": "Ledger balance against the physical count",
   "actions": [
    "Prepare for sign-off",
    "Report"
   ],
   "kpis": [
    "Lines",
    "Balanced",
    "Differences",
    "Waiting"
   ],
   "chips": [
    "All",
    "Difference",
    "Reason recorded",
    "Balanced",
    "Waiting"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Item or account",
      "Reference",
      "Ledger",
      "Counted",
      "Difference",
      "State",
      ""
     ]
    }
   ],
   "missing": "no reconciliation of counts against the ledger exists yet."
  },
  "fr": {
   "title": "Rapprochement d’inventaire",
   "sub": "Solde du grand livre contre le comptage physique",
   "actions": [
    "Préparer la signature",
    "Rapport"
   ],
   "kpis": [
    "Lignes",
    "Équilibré",
    "Différences",
    "En attente"
   ],
   "chips": [
    "Tout",
    "Écart",
    "Motif enregistré",
    "Équilibré",
    "En attente"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Article ou compte",
      "Référence",
      "Grand livre",
      "Compté",
      "Écart",
      "État",
      ""
     ]
    }
   ],
   "missing": "aucun rapprochement des inventaires avec le registre n’existe encore."
  }
 },
 "issued-vs-received": {
  "en": {
   "title": "Issued vs received",
   "sub": "What the store issued against what departments confirmed",
   "actions": [
    "Prepare for sign-off",
    "Report"
   ],
   "kpis": [
    "Lines",
    "Balanced",
    "Differences",
    "Waiting"
   ],
   "chips": [
    "All",
    "Difference",
    "Reason recorded",
    "Balanced",
    "Waiting"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Item or account",
      "Reference",
      "Issued",
      "Received",
      "Difference",
      "State",
      ""
     ]
    }
   ],
   "missing": "no comparison of issued against received exists yet."
  },
  "fr": {
   "title": "Sorti contre reçu",
   "sub": "Ce que le magasin a sorti contre ce que les services ont confirmé",
   "actions": [
    "Préparer la signature",
    "Rapport"
   ],
   "kpis": [
    "Lignes",
    "Équilibré",
    "Différences",
    "En attente"
   ],
   "chips": [
    "Tout",
    "Écart",
    "Motif enregistré",
    "Équilibré",
    "En attente"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Article ou compte",
      "Référence",
      "Délivré",
      "Reçu",
      "Écart",
      "État",
      ""
     ]
    }
   ],
   "missing": "aucune comparaison entre servi et reçu n’existe encore."
  }
 },
 "controlled-register": {
  "en": {
   "title": "Controlled register",
   "sub": "Register balance against the locked cupboard",
   "actions": [
    "Prepare for sign-off",
    "Report"
   ],
   "kpis": [
    "Lines",
    "Balanced",
    "Differences",
    "Waiting"
   ],
   "chips": [
    "All",
    "Difference",
    "Reason recorded",
    "Balanced",
    "Waiting"
   ],
   "lists": [
    {
     "cols": [
      "Item or account",
      "Reference",
      "Register",
      "Cupboard",
      "Difference",
      "State",
      ""
     ]
    }
   ],
   "missing": "no controlled register reconciliation exists yet."
  },
  "fr": {
   "title": "Registre des stupéfiants",
   "sub": "Solde du registre contre l’armoire fermée",
   "actions": [
    "Préparer la signature",
    "Rapport"
   ],
   "kpis": [
    "Lignes",
    "Équilibré",
    "Différences",
    "En attente"
   ],
   "chips": [
    "Tout",
    "Écart",
    "Motif enregistré",
    "Équilibré",
    "En attente"
   ],
   "lists": [
    {
     "cols": [
      "Article ou compte",
      "Référence",
      "Registre",
      "Armoire",
      "Écart",
      "État",
      ""
     ]
    }
   ],
   "missing": "aucun rapprochement du registre des produits contrôlés n’existe encore."
  }
 },
 "batch-trace": {
  "en": {
   "title": "Batch trace",
   "sub": "For every batch: received, minus issued and removed, equals what is on the shelf",
   "actions": [
    "Prepare for sign-off",
    "Report"
   ],
   "kpis": [
    "Lines",
    "Balanced",
    "Differences",
    "Waiting"
   ],
   "chips": [
    "All",
    "Difference",
    "Reason recorded",
    "Balanced",
    "Waiting"
   ],
   "filters": [
    "Category",
    "Store",
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Item or account",
      "Reference",
      "Ledger total",
      "On shelf",
      "Difference",
      "State",
      ""
     ]
    }
   ],
   "missing": "batch trace exists in the stock service but has no list yet."
  },
  "fr": {
   "title": "Traçabilité de lot",
   "sub": "Pour chaque lot : reçu moins sorti et retiré égale le rayon",
   "actions": [
    "Préparer la signature",
    "Rapport"
   ],
   "kpis": [
    "Lignes",
    "Équilibré",
    "Différences",
    "En attente"
   ],
   "chips": [
    "Tout",
    "Écart",
    "Motif enregistré",
    "Équilibré",
    "En attente"
   ],
   "filters": [
    "Catégorie",
    "Magasin",
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Article ou compte",
      "Référence",
      "Total du grand livre",
      "En rayon",
      "Écart",
      "État",
      ""
     ]
    }
   ],
   "missing": "la traçabilité des lots existe dans le service des stocks mais n’a pas encore de liste."
  }
 },
 "reports": {
  "en": {
   "title": "Reports",
   "sub": "Documents to preview and print first, then charts",
   "kpis": [
    "Stock value",
    "Items",
    "Low stock",
    "No issue yet"
   ],
   "tabs": [
    "Stock",
    "Usage",
    "Expiry",
    "Requests",
    "Buying"
   ],
   "lists": [
    {
     "cols": [
      "Document",
      "For",
      ""
     ],
     "title": "Documents"
    }
   ],
   "cards": [
    "Value by category",
    "Value by store",
    "ABC by value: number of items",
    "Highest value with no issue"
   ],
   "missing": "no stock office report or chart exists yet."
  },
  "fr": {
   "title": "Rapports",
   "sub": "Documents à consulter d’abord, puis graphiques",
   "kpis": [
    "Valeur du stock",
    "Articles",
    "Stock bas",
    "Aucune sortie"
   ],
   "tabs": [
    "Stock",
    "Utilisation",
    "Péremption",
    "Demandes",
    "Achat"
   ],
   "lists": [
    {
     "cols": [
      "Document",
      "Pour",
      ""
     ],
     "title": "Documents"
    }
   ],
   "cards": [
    "Valeur par catégorie",
    "Valeur par magasin",
    "ABC par valeur : nombre d’articles",
    "Plus forte valeur sans sortie"
   ],
   "missing": "aucun rapport ni graphique du magasin n’existe encore."
  }
 },
 "reorder": {
  "en": {
   "title": "Reorder",
   "sub": "Items at or below their reorder point. The suggestion fills up to the maximum",
   "actions": [
    "Reorder list"
   ],
   "chips": [
    "All",
    "Not yet bought",
    "Being bought"
   ],
   "filters": [
    "Category",
    "Store"
   ],
   "lists": [
    {
     "cols": [
      "Item",
      "Available",
      "Reorder point",
      "On order",
      "Suggested",
      ""
     ]
    }
   ],
   "missing": "no reorder list exists yet."
  },
  "fr": {
   "title": "Réapprovisionner",
   "sub": "Articles au seuil de commande ou en dessous. La suggestion complète jusqu’au maximum",
   "actions": [
    "Liste de réappro"
   ],
   "chips": [
    "Tout",
    "Pas encore acheté",
    "En cours d’achat"
   ],
   "filters": [
    "Catégorie",
    "Magasin"
   ],
   "lists": [
    {
     "cols": [
      "Article",
      "Disponible",
      "Seuil de commande",
      "En commande",
      "Suggéré",
      ""
     ]
    }
   ],
   "missing": "aucune liste de réapprovisionnement n’existe encore."
  }
 },
 "purchase-requisitions": {
  "en": {
   "title": "Purchase requisitions",
   "sub": "What to buy, approved before suppliers are asked",
   "chips": [
    "All",
    "Submitted",
    "Approved",
    "Closed",
    "Rejected"
   ],
   "filters": [
    "Category",
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Requisition",
      "Reason",
      "Lines",
      "Estimate",
      "Status",
      ""
     ]
    }
   ],
   "missing": "this list is not connected yet; requisitions are on the procurement requisitions screen."
  },
  "fr": {
   "title": "Demandes d’achat",
   "sub": "Ce qu’il faut acheter, approuvé avant de consulter les fournisseurs",
   "chips": [
    "Tout",
    "Transmis",
    "Approuvé",
    "Clôturé",
    "Rejeté"
   ],
   "filters": [
    "Catégorie",
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Demande d’achat",
      "Motif",
      "Lignes",
      "Estimation",
      "État",
      ""
     ]
    }
   ],
   "missing": "cette liste n’est pas encore reliée ; les demandes d’achat sont sur l’écran des demandes d’achat."
  }
 },
 "purchase-orders": {
  "en": {
   "title": "Purchase orders",
   "sub": "Orders above the approval limit are approved by the director (setting)",
   "chips": [
    "All",
    "Waiting approval",
    "Due now",
    "Approved",
    "Sent",
    "Part received",
    "Received"
   ],
   "filters": [
    "Category",
    "Supplier",
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Order",
      "Supplier",
      "Due",
      "Value",
      "Status",
      ""
     ]
    }
   ],
   "missing": "this list is not connected yet; orders are on the purchase order screen."
  },
  "fr": {
   "title": "Bons de commande",
   "sub": "Les commandes au-dessus du plafond d'approbation sont approuvées par le directeur (paramètre)",
   "chips": [
    "Tout",
    "En attente d’approbation",
    "À échéance",
    "Approuvé",
    "Envoyé",
    "Reçu en partie",
    "Reçu"
   ],
   "filters": [
    "Catégorie",
    "Fournisseur",
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Commande",
      "Fournisseur",
      "Échéance",
      "Valeur",
      "État",
      ""
     ]
    }
   ],
   "missing": "cette liste n’est pas encore reliée ; les commandes sont sur l’écran des bons de commande."
  }
 },
 "supplier-categories": {
  "en": {
   "title": "Supplier categories",
   "sub": "Each supplier category covers one or more item categories",
   "actions": [
    "Add category"
   ],
   "chips": [
    "All",
    "Active",
    "Retired"
   ],
   "lists": [
    {
     "cols": [
      "Category",
      "Item categories covered",
      "Suppliers",
      "State",
      ""
     ]
    }
   ],
   "missing": "no supplier category register exists yet."
  },
  "fr": {
   "title": "Catégories de fournisseurs",
   "sub": "Chaque catégorie de fournisseurs couvre une ou plusieurs catégories d’articles",
   "actions": [
    "Ajouter une catégorie"
   ],
   "chips": [
    "Tout",
    "Actif",
    "Retiré"
   ],
   "lists": [
    {
     "cols": [
      "Catégorie",
      "Catégories d’articles couvertes",
      "Fournisseurs",
      "État",
      ""
     ]
    }
   ],
   "missing": "aucun registre des catégories de fournisseurs n’existe encore."
  }
 },
 "stock-ledger": {
  "en": {
   "title": "Stock ledger",
   "sub": "Every movement, only ever added to. Cost is the cost of the batch",
   "actions": [
    "Finance posting preview"
   ],
   "chips": [
    "All",
    "Opening balance",
    "Issue",
    "Goods received",
    "Transfer out"
   ],
   "filters": [
    "Category",
    "Store",
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Date",
      "Item",
      "Movement",
      "Quantity",
      "Balance",
      "Reference and person"
     ]
    }
   ],
   "missing": "the ledger exists in the stock service but has no list yet."
  },
  "fr": {
   "title": "Registre des stocks",
   "sub": "Chaque mouvement, uniquement ajouté. Le coût est celui du lot",
   "actions": [
    "Aperçu des écritures comptables"
   ],
   "chips": [
    "Tout",
    "Solde d’ouverture",
    "Sortie",
    "Réception de marchandises",
    "Transfert sortant"
   ],
   "filters": [
    "Catégorie",
    "Magasin",
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Date",
      "Article",
      "Mouvement",
      "Quantité",
      "Solde",
      "Référence et personne"
     ]
    }
   ],
   "missing": "le registre existe dans le service des stocks mais n’a pas encore de liste."
  }
 },
 "period-close": {
  "en": {
   "title": "Period close",
   "sub": "A closed month cannot be changed. Corrections are new entries in the open month",
   "lists": [
    {
     "title": "Months",
     "cols": [
      "Month",
      "State",
      "Closed by",
      "Signed by",
      ""
     ]
    },
    {
     "title": "Checklist",
     "cols": [
      "Check",
      "Result"
     ]
    }
   ],
   "missing": "no period close exists yet."
  },
  "fr": {
   "title": "Clôture de période",
   "sub": "Un mois clôturé ne peut plus être modifié. Les corrections sont de nouvelles écritures dans le mois ouvert",
   "lists": [
    {
     "title": "Mois",
     "cols": [
      "Mois",
      "État",
      "Clôturé par",
      "Signé par",
      ""
     ]
    },
    {
     "title": "Liste de contrôle",
     "cols": [
      "Contrôle",
      "Résultat"
     ]
    }
   ],
   "missing": "aucune clôture de période n’existe encore."
  }
 },
 "three-way-match": {
  "en": {
   "title": "Three-way match",
   "sub": "Order, goods received and invoice, line by line",
   "actions": [
    "Prepare for sign-off",
    "Report"
   ],
   "kpis": [
    "Lines",
    "Balanced",
    "Differences",
    "Waiting"
   ],
   "chips": [
    "All",
    "Difference",
    "Reason recorded",
    "Balanced",
    "Waiting"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Item or account",
      "Reference",
      "Ordered",
      "Received",
      "Invoiced",
      "Difference",
      "State",
      ""
     ]
    }
   ],
   "missing": "this list is not connected yet; matching is on the goods receipt and invoice matching screen."
  },
  "fr": {
   "title": "Rapprochement à trois",
   "sub": "Commande, réception et facture, ligne par ligne",
   "actions": [
    "Préparer la signature",
    "Rapport"
   ],
   "kpis": [
    "Lignes",
    "Équilibré",
    "Différences",
    "En attente"
   ],
   "chips": [
    "Tout",
    "Écart",
    "Motif enregistré",
    "Équilibré",
    "En attente"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Article ou compte",
      "Référence",
      "Commandé",
      "Reçu",
      "Facturé",
      "Écart",
      "État",
      ""
     ]
    }
   ],
   "missing": "cette liste n’est pas encore reliée ; le rapprochement se fait sur l’écran de réception et de rapprochement des factures."
  }
 },
 "ward-consumption": {
  "en": {
   "title": "Ward consumption",
   "sub": "Stock held and issued to each ward against what was used",
   "actions": [
    "Prepare for sign-off",
    "Report"
   ],
   "kpis": [
    "Lines",
    "Balanced",
    "Differences",
    "Waiting"
   ],
   "chips": [
    "All",
    "Difference",
    "Reason recorded",
    "Balanced",
    "Waiting"
   ],
   "filters": [
    "Category",
    "Store"
   ],
   "lists": [
    {
     "cols": [
      "Department",
      "Movement",
      "Issued",
      "Returned",
      "Difference",
      "State",
      ""
     ]
    }
   ],
   "missing": "no ward consumption reconciliation exists yet."
  },
  "fr": {
   "title": "Consommation des unités",
   "sub": "Stock détenu et servi à chaque unité face à ce qui a été utilisé",
   "actions": [
    "Préparer la signature",
    "Rapport"
   ],
   "kpis": [
    "Lignes",
    "Équilibré",
    "Différences",
    "En attente"
   ],
   "chips": [
    "Tout",
    "Écart",
    "Motif enregistré",
    "Équilibré",
    "En attente"
   ],
   "filters": [
    "Catégorie",
    "Magasin"
   ],
   "lists": [
    {
     "cols": [
      "Service",
      "Mouvement",
      "Servi",
      "Rendu",
      "Écart",
      "État",
      ""
     ]
    }
   ],
   "missing": "aucun rapprochement de la consommation des unités n’existe encore."
  }
 },
 "supplier-statements": {
  "en": {
   "title": "Supplier statements",
   "sub": "Supplier statement against our unpaid invoices less credit notes. Figures in the hospital's currency",
   "actions": [
    "Prepare for sign-off",
    "Report"
   ],
   "kpis": [
    "Lines",
    "Balanced",
    "Differences",
    "Waiting"
   ],
   "chips": [
    "All",
    "Difference",
    "Reason recorded",
    "Balanced",
    "Waiting"
   ],
   "filters": [
    "Supplier",
    "Supplier category",
    "Contract"
   ],
   "lists": [
    {
     "cols": [
      "Item or account",
      "Reference",
      "Our records",
      "Their statement",
      "Difference",
      "State",
      ""
     ]
    }
   ],
   "missing": "no supplier statement reconciliation exists yet."
  },
  "fr": {
   "title": "Relevés fournisseurs",
   "sub": "Relevé du fournisseur face à nos factures impayées moins les avoirs. Montants dans la devise de l'hôpital",
   "actions": [
    "Préparer la signature",
    "Rapport"
   ],
   "kpis": [
    "Lignes",
    "Équilibré",
    "Différences",
    "En attente"
   ],
   "chips": [
    "Tout",
    "Écart",
    "Motif enregistré",
    "Équilibré",
    "En attente"
   ],
   "filters": [
    "Fournisseur",
    "Catégorie de fournisseur",
    "Contrat"
   ],
   "lists": [
    {
     "cols": [
      "Article ou compte",
      "Référence",
      "Nos comptes",
      "Leur relevé",
      "Écart",
      "État",
      ""
     ]
    }
   ],
   "missing": "aucun rapprochement des relevés fournisseurs n’existe encore."
  }
 },
 "stock-and-accounts": {
  "en": {
   "title": "Stock and accounts",
   "sub": "Stock value from the ledger against the finance account. Account numbers to be confirmed by the accountant",
   "actions": [
    "Prepare for sign-off",
    "Report"
   ],
   "kpis": [
    "Lines",
    "Balanced",
    "Differences",
    "Waiting"
   ],
   "chips": [
    "All",
    "Difference",
    "Reason recorded",
    "Balanced",
    "Waiting"
   ],
   "lists": [
    {
     "cols": [
      "Item or account",
      "Reference",
      "Stock ledger",
      "Finance account",
      "Difference",
      "State",
      ""
     ]
    }
   ],
   "missing": "no reconciliation of stock with the finance accounts exists yet."
  },
  "fr": {
   "title": "Stock et comptabilité",
   "sub": "Valeur du stock selon le registre face au compte financier. Numéros de compte à confirmer par le comptable",
   "actions": [
    "Préparer la signature",
    "Rapport"
   ],
   "kpis": [
    "Lignes",
    "Équilibré",
    "Différences",
    "En attente"
   ],
   "chips": [
    "Tout",
    "Écart",
    "Motif enregistré",
    "Équilibré",
    "En attente"
   ],
   "lists": [
    {
     "cols": [
      "Article ou compte",
      "Référence",
      "Registre des stocks",
      "Compte financier",
      "Écart",
      "État",
      ""
     ]
    }
   ],
   "missing": "aucun rapprochement du stock avec les comptes financiers n’existe encore."
  }
 },
 "settings": {
  "en": {
   "title": "Settings",
   "sub": "Administrator settings. Each change is recorded. Defaults are chosen at installation",
   "lists": [
    {
     "title": "Rules and approval steps",
     "cols": []
    },
    {
     "title": "Categories and subcategories",
     "cols": [
      "Category",
      "Subcategories",
      "Items"
     ]
    },
    {
     "title": "Stores",
     "cols": [
      "Store",
      "Keeper",
      "Bins"
     ]
    },
    {
     "title": "Reorder rules",
     "cols": [
      "Item",
      "Minimum",
      "Reorder",
      "Maximum",
      ""
     ]
    }
   ],
   "missing": "stores categories, stores and reorder rules are not readable here yet."
  },
  "fr": {
   "title": "Réglages",
   "sub": "Paramètres de l’administrateur. Chaque modification est enregistrée. Les valeurs par défaut sont choisies à l’installation",
   "lists": [
    {
     "title": "Règles et étapes d’approbation",
     "cols": []
    },
    {
     "title": "Catégories et sous-catégories",
     "cols": [
      "Catégorie",
      "Sous-catégories",
      "Articles"
     ]
    },
    {
     "title": "Magasins",
     "cols": [
      "Magasin",
      "Magasinier",
      "Emplacements"
     ]
    },
    {
     "title": "Règles de réapprovisionnement",
     "cols": [
      "Article",
      "Minimum",
      "Réapprovisionner",
      "Maximum",
      ""
     ]
    }
   ],
   "missing": "les catégories, magasins et règles de réapprovisionnement ne sont pas encore lisibles ici."
  }
 },
 "quotations": {
  "en": {
   "title": "Quotations",
   "sub": "At least 2 quotations before an order (setting)",
   "chips": [
    "All",
    "Waiting for quotes",
    "Ready to compare",
    "Ordered"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Requisition",
      "Items",
      "Quotations",
      "Lowest",
      ""
     ]
    }
   ],
   "missing": "this list is not connected yet; quotations are on the purchase approval screen."
  },
  "fr": {
   "title": "Devis",
   "sub": "Au moins 2 devis avant une commande (paramètre)",
   "chips": [
    "Tout",
    "En attente de devis",
    "Prêt à comparer",
    "Commandé"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Demande d’achat",
      "Articles",
      "Devis",
      "Le plus bas",
      ""
     ]
    }
   ],
   "missing": "cette liste n’est pas encore reliée ; les devis sont sur l’écran d’approbation des achats."
  }
 },
 "invoice-matching": {
  "en": {
   "title": "Invoice matching",
   "sub": "Order, goods received and invoice must agree within 2% (setting)",
   "actions": [
    "Enter supplier invoice"
   ],
   "chips": [
    "All",
    "To match",
    "Matched",
    "Does not match"
   ],
   "filters": [
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Invoice",
      "Order value",
      "Received value",
      "Invoice value",
      "Status",
      ""
     ]
    }
   ],
   "missing": "this list is not connected yet; matching is on the goods receipt and invoice matching screen."
  },
  "fr": {
   "title": "Rapprochement des factures",
   "sub": "Commande, réception et facture doivent concorder à 2 % près (paramètre)",
   "actions": [
    "Saisir la facture du fournisseur"
   ],
   "chips": [
    "Tout",
    "À rapprocher",
    "Concordant",
    "Non concordant"
   ],
   "filters": [
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Facture",
      "Montant commandé",
      "Montant reçu",
      "Montant facturé",
      "État",
      ""
     ]
    }
   ],
   "missing": "cette liste n’est pas encore reliée ; le rapprochement se fait sur l’écran de réception et de rapprochement des factures."
  }
 },
 "contracts": {
  "en": {
   "title": "Contracts",
   "sub": "Framework agreements and their end dates",
   "actions": [
    "New contract"
   ],
   "chips": [
    "All",
    "Running",
    "Ending soon",
    "Ended"
   ],
   "filters": [
    "Supplier",
    "From",
    "To"
   ],
   "lists": [
    {
     "cols": [
      "Contract",
      "Supplier",
      "Period",
      "Value",
      "State"
     ]
    }
   ],
   "missing": "no contract list is connected yet."
  },
  "fr": {
   "title": "Contrats",
   "sub": "Accords-cadres et leurs dates de fin",
   "actions": [
    "Nouveau contrat"
   ],
   "chips": [
    "Tout",
    "En cours",
    "Bientôt terminé",
    "Terminé"
   ],
   "filters": [
    "Fournisseur",
    "De",
    "Au"
   ],
   "lists": [
    {
     "cols": [
      "Contrat",
      "Fournisseur",
      "Période",
      "Valeur",
      "État"
     ]
    }
   ],
   "missing": "aucune liste des contrats n’est encore reliée."
  }
 },
 "budgets": {
  "en": {
   "title": "Budgets",
   "sub": "An order cannot be approved over its category budget",
   "lists": [
    {
     "title": "By category",
     "cols": [
      "Category",
      "Budget",
      "Spent",
      "On order",
      "Left"
     ]
    }
   ],
   "missing": "no budget exists yet."
  },
  "fr": {
   "title": "Budgets",
   "sub": "Une commande ne peut pas être approuvée au-delà du budget de sa catégorie",
   "lists": [
    {
     "title": "Par catégorie",
     "cols": [
      "Catégorie",
      "Budget",
      "Dépensé",
      "En commande",
      "Reste"
     ]
    }
   ],
   "missing": "aucun budget n’existe encore."
  }
 },
 "audit-trail": {
  "en": {
   "title": "Audit trail",
   "sub": "Who did what. Read only",
   "chips": [
    "All"
   ],
   "lists": [
    {
     "cols": [
      "When",
      "Who",
      "What"
     ]
    }
   ],
   "missing": "audit records exist, but no stores view of them exists yet."
  },
  "fr": {
   "title": "Journal d’audit",
   "sub": "Qui a fait quoi. Lecture seule",
   "chips": [
    "Tout"
   ],
   "lists": [
    {
     "cols": [
      "Quand",
      "Qui",
      "Quoi"
     ]
    }
   ],
   "missing": "les traces d’audit existent, mais aucune vue du magasin n’existe encore."
  }
 }
};
/** The existing screen where this work is done today, shown under the drawn list (never instead of it). */
export const STOCK_EXISTING:Partial<Record<StockSpecPage,string>>={"items": "M22-S01", "reorder": "M22-S01", "batches-and-expiry": "M22-S01", "receiving-queue": "M22-S02", "transfers": "M22-S04", "returns": "M22-S04", "stock-counts": "M22-S05", "adjustments": "M22-S05", "purchase-requisitions": "M21-S01", "purchase-orders": "M21-S04", "three-way-match": "M21-S05", "invoice-matching": "M21-S05", "suppliers": "M21-S06", "quotations": "M21-S03"};
/** Pages that belong to buying (procurement, M21): their address is /workforce/procurement/<page>; the rest are /workforce/stores/<page>. */
export const PROCUREMENT_PAGES:readonly StockSpecPage[]=["budgets", "contracts", "invoice-matching", "purchase-orders", "purchase-requisitions", "quotations", "reorder", "supplier-categories", "supplier-statements", "suppliers", "three-way-match"];

// ---------------- Resume and Help role (S342, S355, round 3) ----------------
/** Session keys: the last stock office record opened (for "Resume" on My work) and the home role (for the Help steps). Kept for the
 * browser tab only (sessionStorage): they are cleared when the tab closes and hold an address and a label, never patient data. */
const RESUME_KEY="medicuria.stock.resume",ROLE_KEY="medicuria.stock.role";
export type StockHomeRole="storekeeper"|"procurement"|"manager"|"auditor"|"requester";
/** Remember the record just opened, so "Resume" on My work brings the person back to it. Only addresses inside the workforce app. */
export function rememberStockRecord(href:string,label:string):void{
 if(typeof window==="undefined"||!href.startsWith("/workforce/"))return;
 try{window.sessionStorage.setItem(RESUME_KEY,JSON.stringify({href,label}));}catch{/* storage switched off: Resume stays off */}
}
/** The last record opened in this tab, or null. */
export function lastStockRecord():{href:string;label:string}|null{
 if(typeof window==="undefined")return null;
 try{const v=JSON.parse(window.sessionStorage.getItem(RESUME_KEY)??"null") as {href?:unknown;label?:unknown}|null;
  return v&&typeof v.href==="string"&&v.href.startsWith("/workforce/")?{href:v.href,label:typeof v.label==="string"?v.label:""}:null;}catch{return null;}
}
/** The home records which role it showed; Help reads it to show that role's steps (storekeeper when unknown). */
export function rememberStockRole(role:StockHomeRole):void{if(typeof window==="undefined")return;try{window.sessionStorage.setItem(ROLE_KEY,role);}catch{/* ignore */}}
export function lastStockRole():StockHomeRole{
 if(typeof window==="undefined")return "storekeeper";
 let v:string|null=null;try{v=window.sessionStorage.getItem(ROLE_KEY);}catch{/* ignore */}
 return v==="procurement"||v==="manager"||v==="auditor"||v==="requester"?v:"storekeeper";
}
/** Drawn Help "Your day" steps for each role (PAGES.Help of 7-stock-office.html), English and French. */
export const STOCK_HELP_STEPS:Record<StockHomeRole,{title:[string,string];steps:[string,string][]}>={
 storekeeper:{title:["Storekeeper","Magasinier"],steps:[["Open Request queue. Urgent ones are first.","Ouvrez la file des demandes. Les urgentes sont en tête."],
  ["Pick: the batch that expires first is offered.","Préparez : le lot qui périme en premier est proposé."],["Issue. The department confirms what arrived.","Servez. Le service confirme ce qui est arrivé."],
  ["Receive deliveries against the purchase order.","Recevez les livraisons sur le bon de commande."],["Count without looking at system figures.","Comptez sans regarder les chiffres du système."]]},
 manager:{title:["Stores manager","Responsable des magasins"],steps:[["Approve or reduce requests.","Approuvez ou réduisez les demandes."],["Inspect new deliveries.","Contrôlez les nouvelles livraisons."],
  ["Approve counts, adjustments and disposals made by others.","Approuvez les inventaires, ajustements et destructions faits par d’autres."],["Keep items, stores and rules in Settings.","Tenez à jour les articles, magasins et règles dans Paramètres."]]},
 procurement:{title:["Procurement officer","Responsable des achats"],steps:[["Start from Reorder.","Commencez par Réapprovisionnement."],
  ["Requisition, quotations, comparison, purchase order.","Demande d’achat, devis, comparaison, bon de commande."],["Match the invoice to order and goods received.","Rapprochez la facture de la commande et de la réception."]]},
 requester:{title:["Department requester","Demandeur du service"],steps:[["New request: add items, a kit, or what is below par.","Nouvelle demande : ajoutez des articles, un kit ou ce qui est sous le niveau."],
  ["Follow it in My requests.","Suivez-la dans Mes demandes."],["Count the delivery and confirm receipt.","Comptez la livraison et confirmez la réception."],["Return what you do not need.","Retournez ce dont vous n’avez pas besoin."]]},
 auditor:{title:["Auditor / approver","Auditeur / approbateur"],steps:[["Approve large orders and write-offs.","Approuvez les grosses commandes et les sorties pour perte."],
  ["Check the stock ledger and audit trail.","Vérifiez le registre du stock et la piste d’audit."],["Print reports.","Imprimez les rapports."]]},
};
/** What a count or an adjustment is called on screen: its own readable number (SC-0001, ADJ-0001) when the service gives one, otherwise where it was
 *  made, when, and by whom. Never a piece of the internal number. */
export const stockRecordName=(r:Record<string,unknown>,when:string,who?:string):string=>{
 const no=typeof r.recordNo==="string"?r.recordNo.trim():"";
 return no||[typeof r.bin==="string"?r.bin:"",when,who??""].filter(Boolean).join(" · ")||"—";
};
