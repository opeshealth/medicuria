#!/usr/bin/env python3
"""Generate apps/web/lib/app-shell/catalog.json from the canonical registers.

Navigation convenience data only. Grouping, French labels and the route each
canonical screen is really served from live here; no permission is derived
from this file and servers keep enforcing every gate.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps/web/lib/app-shell/catalog.json"


def load(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


GROUPS = [
    ("patient-access", "Patient access", "Accueil des patients", ["M01", "M02", "M03", "M16", "M18"]),
    ("clinical", "Clinical", "Soins cliniques", ["M04", "M05", "M06", "M07", "M08", "M09", "M10", "M14", "M17"]),
    ("diagnostics", "Diagnostics and pharmacy", "Diagnostics et pharmacie", ["M11", "M12", "M13", "M15", "M36"]),
    ("support", "Support services", "Services de soutien", ["M21", "M22", "M23", "M25", "M26", "M27", "M37"]),
    ("revenue", "Revenue", "Recettes", ["M19", "M20"]),
    ("workforce", "Workforce", "Personnel", ["M24", "M33"]),
    ("platform", "Platform", "Plateforme", ["M28", "M29", "M30", "M31", "M32", "M34", "M35", "M38", "M39", "M40"]),
]

MODULE_NAMES = {
    "M01": ("Patient registration", "Enregistrement des patients"),
    "M02": ("Appointments and scheduling", "Rendez-vous et planification"),
    "M03": ("Triage and emergency intake", "Triage et accueil des urgences"),
    "M04": ("Encounters, admission and beds", "Séjours, admissions et lits"),
    "M05": ("Clinical notes and diagnoses", "Notes cliniques et diagnostics"),
    "M06": ("Observations and vitals", "Observations et constantes"),
    "M07": ("Allergies", "Allergies"),
    "M08": ("Medication prescribing", "Prescription des médicaments"),
    "M09": ("Medication administration", "Administration des médicaments"),
    "M10": ("Nursing care", "Soins infirmiers"),
    "M11": ("Laboratory", "Laboratoire"),
    "M12": ("Imaging and radiology", "Imagerie et radiologie"),
    "M13": ("Pharmacy dispensing", "Dispensation en pharmacie"),
    "M14": ("Surgery and theatre", "Chirurgie et bloc opératoire"),
    "M15": ("Blood bank", "Banque de sang"),
    "M16": ("Referrals and transitions", "Références et transitions"),
    "M17": ("Specialty clinical packages", "Modules de spécialités"),
    "M18": ("Patient portal", "Portail patient"),
    "M19": ("Billing and cashier", "Facturation et caisse"),
    "M20": ("Insurance and claims", "Assurance et remboursements"),
    "M21": ("Procurement and suppliers", "Achats et fournisseurs"),
    "M22": ("Stores", "Magasins"),
    "M23": ("Assets and maintenance", "Équipements et maintenance"),
    "M24": ("Human resources and payroll", "Ressources humaines et paie"),
    "M25": ("Transport and ambulances", "Transport et ambulances"),
    "M26": ("Catering and diets", "Restauration et régimes"),
    "M27": ("Mortuary", "Morgue"),
    "M28": ("Operations and analytics", "Opérations et analyses"),
    "M29": ("Facility configuration", "Configuration de l’établissement"),
    "M30": ("Terminology and clinical content", "Terminologie et contenu clinique"),
    "M31": ("Forms and documents", "Formulaires et documents"),
    "M32": ("Consent and privacy", "Consentement et confidentialité"),
    "M33": ("Identity and access", "Identités et accès"),
    "M34": ("Audit and provenance", "Audit et provenance"),
    "M35": ("Interoperability", "Interopérabilité"),
    "M36": ("Devices and gateways", "Appareils et passerelles"),
    "M37": ("Notifications", "Notifications"),
    "M38": ("Offline synchronization", "Synchronisation hors ligne"),
    "M39": ("Tenant and cell fleet", "Parc de locataires et cellules"),
    "M40": ("Reliability and recovery", "Fiabilité et reprise"),
}

# service: key of AUDIENCE_ENV when the BFF exchanges the session for a service token, otherwise null.
# originEnv: the deployment setting the module's BFF cannot work without.
# gated: the BFF answers 503 module_not_authorized until MEDICURIA_<M>_ENABLED and its authorization reference exist.
CLINICAL = "MEDICURIA_CLINICAL_API_ORIGIN"
OPS = "MEDICURIA_OPS_API_ORIGIN"
BACKENDS = {
    "M01": ("clinical", CLINICAL, False), "M02": ("scheduling", "MEDICURIA_SCHEDULING_API_ORIGIN", False),
    "M03": ("clinical", CLINICAL, False), "M04": ("clinical", CLINICAL, False),
    "M05": ("clinical", CLINICAL, False), "M06": ("clinical", CLINICAL, False),
    "M07": ("clinical", CLINICAL, True), "M08": ("clinical", CLINICAL, True),
    "M09": ("clinical", CLINICAL, True), "M10": ("clinical", CLINICAL, True),
    "M11": ("clinical", CLINICAL, True), "M12": ("clinical", CLINICAL, True),
    "M13": ("pharmacy", "MEDICURIA_PHARMACY_API_ORIGIN", True), "M14": ("operations", OPS, True),
    "M15": ("operations", OPS, True), "M16": ("referrals", "MEDICURIA_REFERRAL_API_ORIGIN", False),
    "M17": ("specialty", "MEDICURIA_SPECIALTY_API_ORIGIN", True), "M18": ("portal", "MEDICURIA_PORTAL_API_ORIGIN", True),
    "M19": ("operations", OPS, True), "M20": ("insurance", "MEDICURIA_INSURANCE_API_ORIGIN", True),
    "M21": ("operations", OPS, False), "M22": ("operations", OPS, False), "M23": ("operations", OPS, False),
    "M24": ("hr", "MEDICURIA_HR_API_ORIGIN", False), "M25": ("operations", OPS, False),
    "M26": ("nutrition", "MEDICURIA_NUTRITION_API_ORIGIN", False), "M27": ("operations", OPS, False),
    "M28": ("analytics", "MEDICURIA_ANALYTICS_API_ORIGIN", False), "M29": ("operations", OPS, False),
    "M30": ("content", "MEDICURIA_CONTENT_API_ORIGIN", False), "M31": ("operations", OPS, False),
    "M32": ("privacy", "MEDICURIA_PRIVACY_API_ORIGIN", False),
    "M33": ("operations", "MEDICURIA_IDENTITY_M33_SCREENS_DATABASE_URL", False),
    "M34": ("audit", "MEDICURIA_AUDIT_API_ORIGIN", False),
    "M35": ("integrations", "MEDICURIA_INTEGRATION_MANAGEMENT_API_ORIGIN", False),
    "M36": ("operations", OPS, True), "M37": ("operations", OPS, False),
    "M38": ("offline", "MEDICURIA_OFFLINE_API_ORIGIN", False), "M39": ("fleet", "MEDICURIA_FLEET_API_ORIGIN", False),
    "M40": ("reliability", "MEDICURIA_RELIABILITY_API_ORIGIN", False),
}
# The clinical modules match the capability names clinical-core reports. M30 leaves out formulary_read: prescribers read the formulary without opening content administration.
PERMISSION_PREFIXES = {"M13": ["pharmacy.", "medication:"], "M01": ["patient:read", "patient:register", "patient:search", "patient:identity", "patient:merge", "patient:update", "patient:attribute"], "M03": ["triage:"], "M04": ["encounter.", "bed:", "adt:"], "M05": ["note.", "diagnosis:", "authority:"], "M06": ["observation.", "observation:"], "M07": ["allergy:"], "M08": ["medication:"], "M09": ["medication:administer", "medication:check", "medication:witness", "medication:dose", "medication:correct", "medication:policy", "safety:"], "M10": ["nursing_", "maternity:"], "M11": ["lab:"], "M12": ["imaging:"], "M30": ["m30:package", "m30:terminology", "m30:mapping", "m30:governance_read", "m30:governance_submit", "m30:governance_decide", "m30:governance_revoke", "m30:activation", "m30:review", "m30:formulary_edit", "m30:formulary_approve", "m30:approval", "m30:rollback", "m30:competency", "m30:expiry"]}

ROUTES = {f"M38-S0{i}": f"/workforce/offline/{p}" for i, p in enumerate(["status", "queue", "conflicts", "transfers", "history"], 1)}
ROUTES.update({f"M39-S0{i}": f"/workforce/fleet/{p}" for i, p in enumerate(["fleet", "provisioning", "qualification", "releases", "migration"], 1)})
ROUTES.update({f"M40-S0{i}": f"/workforce/reliability/{p}" for i, p in enumerate(["health", "incidents", "backups", "recovery", "validation", "telemetry"], 1)})
ROUTES.update({f"M19-S0{i}": f"/workforce/revenue/billing?screen=M19-S0{i}" for i in range(1, 8)})
ROUTES.update({f"M18-S0{i}": f"/portal/patient?screen=M18-S0{i}" for i in [1, 2, 3, 4, 5, 6, 8, 9]})
ROUTES.update({f"M17-S0{i}": f"/workforce/specialties/M17-S0{i}" for i in range(1, 5)})
ROUTES.update({"G-S02": "/workforce/workspace/mfa-and-account-recovery", "G-S07": "/workforce/workspace/session-lock-and-reauthentication"})  # plain-word renames 2026-12-18; old addresses redirect
for module, prefix, count in [("M15", "/workforce/blood-bank/", 6), ("M36", "/workforce/devices/", 5), ("M33", "/workforce/access-admin/", 7), ("M20", "/workforce/insurance/", 6)]:
    ROUTES.update({f"{module}-S0{i}": f"{prefix}{module}-S0{i}" for i in range(1, count + 1)})

SCREEN_FR = dict(line.split("=", 1) for line in """
G-S01=Connexion
G-S02=MFA et récupération du compte
G-S03=Choix de l’établissement, du rôle et du poste
G-S04=Accueil du rôle et tâches
G-S05=Recherche globale de patient
G-S06=Paramètres personnels et accessibilité
G-S07=Verrouillage de session et réauthentification
G-S08=Accès refusé et demande d’accès
G-S09=Demande d’accès d’urgence
G-S10=Connectivité et interruption de service
G-S11=Aide et assistance
G-S12=Page introuvable ou fonction retirée
M01-S01=Recherche de patient
M01-S02=Nouvel enregistrement de patient
M01-S03=Profil d’identité du patient
M01-S04=Correction démographique
M01-S05=Revue des identités en double
M01-S06=Approbation de fusion et lignage
M02-S01=Calendrier des rendez-vous
M02-S02=Prise de rendez-vous
M02-S03=Détail du rendez-vous
M02-S04=Liste d’attente et report
M02-S05=Disponibilité des ressources
M03-S01=File de triage
M03-S02=Accueil des urgences
M03-S03=Évaluation de triage
M03-S04=Réévaluation de triage
M03-S05=Affectation de file et transmission
M04-S01=Liste des séjours
M04-S02=Vue d’ensemble du séjour
M04-S03=Évaluation d’admission
M04-S04=Tableau des lits
M04-S05=Coordination des transferts
M04-S06=Planification de la sortie
M04-S07=Autorisation de sortie
M05-S01=Espace clinique
M05-S02=Éditeur de notes
M05-S03=Diagnostics et liste de problèmes
M05-S04=Revue de signature des notes
M05-S05=Note signée et amendements
M06-S01=Saisie des observations
M06-S02=File de vérification des observations
M06-S03=Vérification des observations
M06-S04=Mesures longitudinales
M06-S05=Correction d’observation
M07-S01=Résumé des allergies
M07-S02=Saisie d’allergie
M07-S03=Rapprochement des allergies
M07-S04=Détail et historique des allergies
M07-S05=Correction du statut d’allergie
M08-S01=Liste des médicaments
M08-S02=Rapprochement médicamenteux
M08-S03=Éditeur de prescription
M08-S04=Revue de sécurité médicamenteuse
M08-S05=Détail de l’ordonnance
M08-S06=Suspension et annulation de médicament
M08-S07=File de réévaluation médicamenteuse
M09-S01=Registre d’administration des médicaments
M09-S02=Vérification de dose au lit du patient
M09-S03=Enregistrement de l’administration
M09-S04=Dose omise, refusée ou suspendue
M09-S05=Correction d’administration
M10-S01=Liste de travail infirmière du service
M10-S02=Plan de soins infirmiers
M10-S03=Exécution des tâches infirmières
M10-S04=Transmission de fin de poste
M10-S05=Revue du plan de soins
M11-S01=Demandes de laboratoire
M11-S02=Demande de laboratoire
M11-S03=Prélèvement d’échantillons
M11-S04=Réception et rejet d’échantillons
M11-S05=Liste de travail de paillasse
M11-S06=Saisie des résultats
M11-S07=Vérification et publication des résultats
M11-S08=Accusé de résultat critique
M11-S09=Rapport de laboratoire et amendement
M12-S01=Demandes d’imagerie
M12-S02=Demande et dépistage d’imagerie
M12-S03=Planning d’imagerie
M12-S04=Liste d’acquisition
M12-S05=Ouverture du visualiseur d’études
M12-S06=Éditeur de compte rendu radiologique
M12-S07=Vérification radiologique et amendement
M13-S01=File de dispensation
M13-S02=Poste de dispensation
M13-S03=Revue de libération clinique
M13-S04=Remise de la dispensation
M13-S05=Exceptions de dispensation
M13-S06=Stock de médicaments et péremption
M13-S07=Réception, retour et ajustement des médicaments
M14-S01=Planning du bloc opératoire
M14-S02=Réservation chirurgicale
M14-S03=Préparation préopératoire
M14-S04=Évaluation et dossier d’anesthésie
M14-S05=Dossier peropératoire
M14-S06=Salle de réveil et transmission
M15-S01=Inventaire des unités de sang
M15-S02=Réception et dépistage des unités de sang
M15-S03=Compatibilité et réservation
M15-S04=Délivrance et retour d’unités de sang
M15-S05=Vérification transfusionnelle au lit du patient
M15-S06=Surveillance transfusionnelle et réaction
M16-S01=Liste des références
M16-S02=Préparation de la référence
M16-S03=Revue d’acceptation de la référence
M16-S04=Transmission de transition
M16-S05=Suivi et clôture de la référence
M17-S01=Liste de travail du service spécialisé
M17-S02=Inscription à un épisode spécialisé
M17-S03=Vue longitudinale spécialisée
M17-S04=Résultat et clôture spécialisés
M18-S01=Accueil du patient
M18-S02=Mon dossier de santé
M18-S03=Prise de rendez-vous du patient
M18-S04=Détail du rendez-vous du patient
M18-S05=Messages du patient
M18-S06=Rédaction d’un message du patient
M18-S07=Gestion des accès par procuration
M18-S08=Factures et paiements du patient
M18-S09=Préférences et demandes de correction du patient
M19-S01=Compte de facturation
M19-S02=Saisie des charges
M19-S03=Revue et émission des factures
M19-S04=Paiement en caisse
M19-S05=Reçu de paiement
M19-S06=Remboursement et annulation
M19-S07=Rapprochement du poste de caisse
M20-S01=Revue d’éligibilité du payeur
M20-S02=Demande d’autorisation au payeur
M20-S03=Suivi des autorisations
M20-S04=Préparation de la demande de remboursement
M20-S05=Soumission et décision de la demande
M20-S06=Recours et règlement de la demande
M24-S01=Annuaire du personnel
M24-S02=Dossier d’emploi
M24-S03=Planning du personnel
M24-S04=Revue des présences et congés
M24-S05=Préparation de la paie
M24-S06=Approbation de la paie et rapprochement des paiements
M26-S01=Liste de travail diététique
M26-S02=Commande diététique
M26-S03=Plan de production des repas
M26-S04=Livraison et accusé des repas
M28-S01=Tableau de bord des opérations
M28-S02=Analyses des services cliniques
M28-S03=Analyses financières
M28-S04=Catalogue et exécution des rapports
M28-S05=Export et historique des rapports
M30-S01=Navigateur de terminologie
M30-S02=Éditeur de formulaire thérapeutique
M30-S03=Atelier des règles cliniques
M30-S04=Validation et approbation du contenu
M30-S05=Activation et retour arrière du contenu
M32-S01=Vue d’ensemble du consentement et de la confidentialité
M32-S02=Saisie de la directive de consentement
M32-S03=Vérification et révocation du consentement
M32-S04=Revue des demandes de divulgation
M32-S05=Demandes et incidents de confidentialité
M33-S01=Comptes du personnel
M33-S02=Intégration et vérification des comptes
M33-S03=Politique de rôles et permissions
M33-S04=Revue des privilèges cliniques
M33-S05=Revues d’accès et révocation
M33-S06=Sessions et sécurité d’authentification
M33-S07=Revue des accès d’urgence
M34-S01=Recherche d’audit
M34-S02=Détail de l’événement d’audit
M34-S03=Chronologie de provenance clinique
M34-S04=Export des preuves d’audit
M34-S05=Revue de conservation et de destruction
M35-S01=Annuaire des intégrations partenaires
M35-S02=Catalogue des API développeurs
M35-S03=Application développeur et identifiants
M35-S04=Suivi des messages d’intégration
M35-S05=Validation des correspondances et contrats
M35-S06=Revue de quarantaine et de rejeu
M36-S01=Parc d’appareils et passerelles
M36-S02=Enrôlement et correspondance des appareils
M36-S03=Association appareil-patient
M36-S04=Revue et quarantaine des données d’appareils
M36-S05=Diagnostics des passerelles
M38-S01=État de la synchronisation hors ligne
M38-S02=File des changements en attente
M38-S03=Revue des conflits de synchronisation
M38-S04=Revue des transferts de propriété
M38-S05=Historique de rapprochement
M39-S01=Parc de locataires et cellules
M39-S02=Provisionnement des locataires
M39-S03=Qualification des cellules
M39-S04=Déploiement des versions du parc
M39-S05=Migration et routage des cellules
M40-S01=Santé et capacité des services
M40-S02=Espace de gestion des incidents
M40-S03=Catalogue et vérification des sauvegardes
M40-S04=Plan et exécution de reprise
M40-S05=Validation de reprise et réouverture
M40-S06=Explorateur de télémétrie opérationnelle
""".strip().splitlines())

SPECIALTY_FR = {
    "P01": "Obstétrique et gynécologie", "P02": "Pédiatrie et néonatologie", "P03": "Cardiologie", "P04": "Dentisterie",
    "P05": "Dermatologie", "P06": "Endocrinologie et maladies chroniques", "P07": "Oncologie", "P08": "Réadaptation",
}
SPECIALTY_KIND_FR = {"S01": "évaluation", "S02": "dossier de traitement", "S03": "suivi"}


def french(screen_id, ops_fr, register_fr=None):
    if screen_id in ops_fr:
        return ops_fr[screen_id]
    if screen_id.startswith("M17-P"):
        _, package, kind = screen_id.split("-")
        return f"{SPECIALTY_FR[package]} : {SPECIALTY_KIND_FR[kind]}"
    if screen_id in SCREEN_FR:
        return SCREEN_FR[screen_id]
    if register_fr:
        return register_fr
    raise KeyError(f"no French name for {screen_id}")


def main():
    screens = load("registers/canonical-screens.json")["screen_register"]
    # Role homes left registers/canonical-modules.json when it was reduced to id, name and
    # fileStem. The committed catalogue is now their only record, so they are carried over from
    # it; a module with no recorded home stops the run instead of getting an invented one.
    module_ids = [m["id"] for m in load("registers/canonical-modules.json")["module_register"]]
    recorded = {m["id"]: m["home"] for g in load("apps/web/lib/app-shell/catalog.json")["groups"] for m in g["modules"]}
    missing_homes = [mid for mid in module_ids if mid not in recorded]
    if missing_homes:
        raise ValueError("no role home recorded for: " + ", ".join(missing_homes))
    homes = {mid: recorded[mid] for mid in module_ids}
    register = load("registers/canonical-screens.json")
    total = register["total_screens"]
    if len(screens) != total or len({s["id"] for s in screens}) != total or len({s["slug"] for s in screens}) != total or len(homes) != 40:
        raise ValueError("canonical route inventory mismatch: total_screens, ids and slugs of registers/canonical-screens.json must agree, with 40 module homes")
    ops_fr = {s["id"]: s["nameFr"] for m in load("apps/web/lib/operations-screen-catalog.json")["modules"] for s in m["screens"]}
    ops_fr.update({s["id"]: s["nameFr"] for s in load("apps/web/lib/mortuary-screen-catalog.json")["screens"]})

    def entry(screen):
        sid = screen["id"]
        old = f"/workforce/clinical/{sid}"
        portal = sid in {f"M18-S0{i}" for i in [1, 2, 3, 4, 5, 6, 8, 9]}
        canonical = ("/portal/" if portal else "/workforce/") + screen["slug"]
        entry = {"id": sid, "en": screen["name"], "fr": french(sid, ops_fr, screen.get("fr")), "route": canonical}
        if sid in ROUTES and ROUTES[sid] != old:
            entry["legacyRoute"] = ROUTES[sid]
        return entry

    catalog = {
        "shared": {"en": "Workspace", "fr": "Espace de travail",
                   "screens": [entry(s) for s in screens if s["module"] == "SHARED"]},
        "groups": [],
    }
    for gid, en, fr, modules in GROUPS:
        group = {"id": gid, "en": en, "fr": fr, "modules": []}
        for mid in modules:
            name_en, name_fr = MODULE_NAMES[mid]
            service, origin_env, gated = BACKENDS[mid]
            group["modules"].append({
                "id": mid, "en": name_en, "fr": name_fr, "service": service, "originEnv": origin_env, "gated": gated,
                "permissionPrefixes": PERMISSION_PREFIXES.get(mid, [mid.lower() + ":"]),
                "screens": [entry(s) for s in screens if s["module"] == mid],
                "home": homes[mid],
            })
        catalog["groups"].append(group)
    catalog["extraHomes"] = {"programmes": "/workforce/programmes-team", "management": "/workforce/management"}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    # The committed catalogue now carries hand-written plain-language names and legacy
    # addresses that this generator does not know. Writing would roll them back, so the
    # default is to report the difference only.
    text = json.dumps(catalog, ensure_ascii=False, indent=1) + "\n"
    if "--overwrite-hand-edited-catalogue" not in sys.argv:
        same = OUT.read_text(encoding="utf-8") == text
        print("catalogue matches the generator" if same else
              "catalogue differs from the generator (hand-edited names are kept); nothing written. "
              "tests/test_canonical_screen_paths.py checks the catalogue against the screen register.")
        return
    OUT.write_text(text, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
