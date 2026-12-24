#!/usr/bin/env python3
"""Write docs/architecture/MODULE-MAP.md, and check that everything the map names still exists.

Most of the map comes from files that other checks already keep true:
  registers/canonical-modules.json       module codes, names and page names
  apps/web/lib/app-shell/catalog.json    screen addresses
  registers/health-programmes.json       screen addresses of the health programmes
  registers/module-boundaries.d/*.json   Java packages and owned tables
  the generated list of facility settings   settings, counted by the beginning of their key
  docs/spec/05-modules/*.md              contract files of each module (the row "Contracts")
  services/*/db                          schemas and tables, read from CREATE TABLE
Only what no register holds is written by hand below, in MODULES: the short purpose, the web folder, the events and the tests to run first.

Usage:
  python tools/build_module_map.py            write the page
  python tools/build_module_map.py --check    exit 1 when a named path, table or event is gone, or when the page is out of date

When a check fails: correct the hand-written entry (or the register), then run the script without --check. Never edit the table in the page.
"""
from __future__ import annotations

import argparse
import fnmatch
import json
import re
import sys
from functools import lru_cache
from pathlib import Path
from typing import NamedTuple

ROOT = Path(__file__).resolve().parents[1]
PAGE = "docs/architecture/MODULE-MAP.md"
SPEC = "docs/spec/05-modules/"
SETTINGS = "apps/web/lib/facility-configuration/facility-settings.json"
OPS = "org.medicuria.operations"
CREATE_TABLE = re.compile(r'create\s+(?:unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?"?([a-z_][a-z0-9_]*)"?(?:\."?([a-z_][a-z0-9_]*)"?)?', re.I)


class Module(NamedTuple):
    """The hand-written part of one row."""
    purpose: str                      # about ten words
    web: tuple[str, ...]              # folders of the screens, under apps/web
    service: str                      # folder under services/
    tests: tuple[str, ...]            # run these first: a file under tests/, or the name of a Java test class of the service
    out: str = ""                     # events that leave; `names` in back quotes must appear in the Java code of the service
    into: str = ""                    # events and reads that arrive (plain words, no back quotes)
    registry: str = ""                # code in registers/module-boundaries.d when it differs from the module code
    java: str = ""                    # classes, where several modules share one flat package: "M14*" means files that begin so
    tables: tuple[str, ...] = ()      # owned tables, where the registry has only "*"; empty = take them from the registry


# The contract to open first, where the name of the file does not show it. The others follow the rule in row().
MAIN_CONTRACT = {
    "M02": "medicuria-m02-scheduling-v1.yaml",
    "M03": "medicuria-m03-triage-restricted-v1.yaml",
    "M14": "medicuria-m14-periop-v1.json",
    "M18": "medicuria-m18-portal-releases-v1.yaml",
    "M25": "medicuria-operations-m25-transport-v1.json",
    "M29": "medicuria-operations-facility-settings-v1.json",
    "M37": "medicuria-m37-notification-delivery-v1.json",
    "PROG": "medicuria-programmes-v1.yaml",
}

COUNTED = "own outbox, only counted by analytics-feed"

MODULES: dict[str, Module] = {
    "M01": Module("Register a patient once, find again, merge duplicates", ("components/registry", "app/workforce/patients"), "clinical-core",
                  ("tests/test_m01_registry_contract.py", "tests/m01_patient_search_web.test.mjs", "RegistrationIdentityDocumentTest"),
                  "`patient.merged`, `patient.unmerged` to programmes; `patient.identity.proofs_revoked`, `patient.death_marked` to M02; deaths also to M18"),
    "M02": Module("Appointments, waiting list, follow-ups, and the hospital's time zone", ("components/scheduling", "app/workforce/scheduling"), "scheduling-core",
                  ("tests/m02_scheduling_web.test.mjs", "tests/m02_scheduling_openapi.test.mjs", "SchedulingAdmissionTest"),
                  COUNTED, "revoked proofs and deaths from M01; roster read from M24"),
    "M03": Module("Arrival, triage, emergency intake and the doctor's queue", ("components/triage", "components/consultation"), "clinical-core",
                  ("tests/test_m03_emergency_intake_contract.py", "tests/m03_triage_assessment_web.test.mjs", "TriageJourneyIntegrationTest"),
                  "`triage.escalation.raised`, `triage.reassessment.due`, `consultation.queue.called` to M37; `emergency.consent.not_possible` to M32", "payment before the visit asked from M19; who is on duty asked from M24"),
    "M04": Module("Visits, admission, beds, ward transfer, discharge, death confirmation", ("components/beds", "components/encounters", "components/wards-maternity"), "clinical-core",
                  ("tests/test_m04_adt_contract.py", "tests/m04_encounter_screens_web.test.mjs", "AdtConfirmedOutcomesTest"),
                  "ward, bed and diet context to M26; bed changes to its own bed list", "payment before discharge asked from M19"),
    "M05": Module("Consultation note, diagnoses, signing and amendments", ("components/notes", "components/diagnoses", "components/dashboards/doctor"), "clinical-core",
                  ("tests/test_m05_diagnosis_contract.py", "tests/m05_note_commands_web.test.mjs", "ClinicalVerticalBatchTest")),
    "M06": Module("Vital signs and measurements, limits and early-warning alerts", ("components/observations",), "clinical-core",
                  ("tests/test_m06_governance_contract.py", "tests/m06_governance_web.test.mjs", "ObservationAdmissionGuardDeviceTest"),
                  "`observation.alert.raised`, `observation.alert.escalated` to M37"),
    "M07": Module("Allergies, kept apart from \"none known\" and \"not assessed\"", ("components/allergies",), "clinical-core",
                  ("tests/test_m07_allergy_contract.py", "tests/m07_allergies_web.test.mjs", "AllergyContractTest"),
                  "allergy list to M26, through the worker m07-nutrition-delivery"),
    "M08": Module("Prescribing with allergy, interaction and dose checks", ("components/medication",), "clinical-core",
                  ("tests/test_m08_medication_contract.py", "tests/m08_medication_web.test.mjs", "MedicationAllergyMatchTest"),
                  "`medication.order.changed`, `medication.release.stop_requested` to M13; `medication.question.asked` to M37"),
    "M09": Module("Doses due, bedside check, given, refused or held", ("components/dose-administration",), "clinical-core",
                  ("tests/m09_medication_web.test.mjs", "DoseAdministrationContractTest"),
                  "`MedicationDoseNotAdministered`, told to the doctor through M10's relay", "patient and device match asked from M36"),
    "M10": Module("Care plans, ward tasks, handover, incidents, maternity and newborns", ("components/nursing", "components/wards-maternity"), "clinical-core",
                  ("tests/test_m10_nursing_contract.py", "tests/m10_nursing_web.test.mjs", "MaternityRulesTest"),
                  "`nursing_task.reminder_due`, `nursing_incident.reported`, `nursing_report.raised` to M37; `nursing_maternity.caesarean_called` to M14", "who is on shift asked from M24"),
    "M11": Module("Laboratory orders, samples, results, critical values, quality control", ("components/lab", "app/workforce/laboratory"), "clinical-core",
                  ("tests/test_m11_laboratory_contract.py", "tests/m11_lab_web.test.mjs", "LabQcServiceTest", "LabNotificationRelayPgIntegrationTest"),
                  "`lab.notice.results_ready`, `lab.report.amended`, `lab.critical.created` and other notices to M37; `lab.result.verified`, `lab.result.amended` to programmes",
                  "payment state asked from M19"),
    "M12": Module("Imaging orders, room bookings, examinations, reports, viewer link", ("components/imaging", "components/imaging-drawn", "app/workforce/radiology"), "clinical-core",
                  ("tests/test_m12_imaging_contract.py", "tests/m12_imaging_web.test.mjs", "ImagingModuleGateTest"),
                  "`imaging.critical_finding`, `imaging.critical_finding_escalated`, `imaging.report_verified`, `imaging.report_amended` to M37", "payment state asked from M19"),
    "M13": Module("Pharmacy queue, dispensing, handover, medicine stock by batch", ("components/pharmacy",), "pharmacy-core",
                  ("tests/test_m13_pharmacy_contract.py", "tests/m13_pharmacy_web.test.mjs", "FeedRelayUnitTest", "SubstituteCheckTest"),
                  "own outbox, read by nobody yet", "medication orders and stops from M08 (worker m13-feed-relay); payment state asked from M19; release asked from M08"),
    "M14": Module("Theatre booking, checks, anaesthesia, sterile sets, recovery handover", ("components/surgery-and-theatre", "app/workforce/surgery"), "operations-core",
                  ("tests/m14_ui_logic.test.mjs", "M14PeriopRulesTest", "M14CssdRulesTest"),
                  COUNTED, "caesarean calls from M10", "OPS-ROOT", "M14*", ("m14_*",)),
    "M15": Module("Blood donors, units, crossmatch, issue, bedside check, reactions", ("components/blood-bank", "app/workforce/blood-bank"), "operations-core",
                  ("tests/m15_blood_web.test.mjs", "BloodWorkflowTest"), COUNTED),
    "M16": Module("Referrals to other hospitals or services and their answers", ("components/referrals", "app/workforce/referrals"), "referrals-core",
                  ("tests/m16_referrals_openapi.test.mjs", "tests/m16_referrals_web.test.mjs", "ReferralAdmissionTest"),
                  "reminders to M37; transport cases to M25"),
    "M17": Module("Workspaces and records for specialty clinics", ("components/specialty", "app/workforce/specialties"), "specialty-core",
                  ("tests/m17_specialty_web.test.mjs", "tests/m17_typed_form.test.mjs", "SpecialtyStatisticsTest"),
                  "`m17.session.recorded` to M19; notices to M37", "payment state asked from M19"),
    "M18": Module("Patients and their family see released records and ask", ("components/patient-portal", "app/portal"), "portal-core",
                  ("tests/m18_portal_frontend.test.mjs", "PortalEventRelayTest", "RulesTest"),
                  "choices on care team and SMS to clinical-core and M37", "deaths from M01; consent asked from M32; appointments read from M02; files kept by M31"),
    "M19": Module("Charges, invoices, payments, cash desk, refunds, accounts", ("components/billing-and-cashier", "app/workforce/billing"), "operations-core",
                  ("tests/test_m19_m20_openapi_parity.py", "tests/m19_billing_frontend.test.mjs", "BillingPgTest"),
                  "own outbox with a relay (RelayService); no receiver is shipped",
                  "clinical and pharmacy work to charge, read by ChargeCaptureWorker; specialty sessions from M17; insurer shares from M20"),
    "M20": Module("Cover, prior authorisation, claims and payer decisions", ("app/workforce/insurance", "lib/insurance"), "insurance-core",
                  ("tests/m20_insurance_web.test.mjs", "InsuranceAdmissionTest"),
                  "`claims.claim.submitted.v1` to programmes; settlements to M19; reminders to M37"),
    "M21": Module("Purchase requests, orders, receipts, invoice matching, suppliers", ("app/workforce/procurement", "components/stock-office"), "operations-core",
                  ("tests/test_m21_procurement_openapi_parity.py", "tests/m21_governance_screens_web.test.mjs", "ProcurementPgTest"),
                  COUNTED, "", "OPS-ROOT", "Procurement*", ("procurement_*", "m21_*")),
    "M22": Module("General stock: receive, issue, transfer, return, count", ("components/stores", "components/stock-office", "components/stock-requests"), "operations-core",
                  ("tests/test_m22_stores_openapi_parity.py", "tests/m22_stock_class_parity.test.mjs", "StockLedgerTest"),
                  COUNTED, "", "OPS-ROOT", "Stock*", ("stock_*",)),
    "M23": Module("Equipment and buildings: planned maintenance, repairs, safety holds", ("components/maintenance", "app/workforce/maintenance"), "operations-core",
                  ("tests/test_m23_openapi_contract.py", "tests/m23_maintenance_frontend.test.mjs", "MaintenanceRulesTest"),
                  COUNTED, "", "OPS-ROOT", "Maintenance*", ("maintenance_*", "pm_*")),
    "M24": Module("Staff files, rosters, leave, gate attendance and pay", ("components/hr", "app/workforce/hr"), "hr-payroll-core",
                  ("tests/test_m24_openapi_contract.py", "tests/m24_hr_frontend.test.mjs", "DomainRulesTest"),
                  "shifts read by M02, M37 and clinical-core; leavers and new accounts to staff-signin"),
    "M25": Module("Ambulance and transport requests, vehicles, trips, handover", ("components/transport", "app/workforce/transport"), "operations-core",
                  ("tests/test_m25_transport_openapi_parity.py", "tests/m25_dispatch_board_frontend.test.mjs", "TransportServiceWiringTest"),
                  COUNTED, "transport cases from M16", "OPS-ROOT", "Transport*", ("transport_*", "vehicle_*")),
    "M26": Module("Diet orders, meal plans, trays and delivery to wards", ("components/nutrition", "app/workforce/nutrition"), "nutrition-core",
                  ("tests/test_m26_openapi_contract.py", "tests/m26_nutrition_frontend.test.mjs", "DomainRulesTest"),
                  COUNTED, "allergies from M07; ward, bed and diet from M04; consent asked from M32"),
    "M27": Module("Reception, identity, custody and release of the deceased", ("app/workforce/mortuary",), "operations-core",
                  ("tests/test_m27_mortuary_contract.py", "tests/mortuary_screen_contract.test.mjs", "MortuaryWorkflowTest"),
                  "own outbox, deliberately not counted", "death confirmation and identity asked from M04 and M01, where that link is set up"),
    "M28": Module("Hospital figures, statistical reports and exports", ("components/analytics", "components/statistics"), "analytics-core",
                  ("tests/test_m28_openapi_contract.py", "tests/m28_analytics_frontend.test.mjs", "StatSubmissionRulesTest"),
                  "none (its outbox is bookkeeping)", "type and time of events, from the worker analytics-feed"),
    "M29": Module("Hospital profile, departments and places, the settings area", ("components/facility-configuration", "components/hospital-areas"), "operations-core",
                  ("tests/test_m29_facility_profile_openapi_parity.py", "tests/m29_facility_settings.test.mjs", "FacilitySettingsAdmissionTest"),
                  COUNTED, "", "OPS-ROOT", "Facility*, M29*", ("facility_*", "m29_*")),
    "M30": Module("Codes, medicine and test lists, clinical rule packages", ("components/content", "app/workforce/content"), "clinical-content-core",
                  ("tests/test_m30_openapi_contract.py", "tests/m30_content_frontend.test.mjs", "StockMatcherTest"),
                  COUNTED + "; active packages are read through content-client"),
    "M31": Module("Templates, prints, signatures and the one document store", ("components/forms-and-documents", "components/document-store", "components/signing"), "operations-core",
                  ("tests/test_m31_documents_openapi_parity.py", "tests/m31_template_designer.test.mjs", "DocumentFilesTest"),
                  "print releases counted by analytics-feed", "files of patients from M18", "OPS-ROOT", "Document*, M31*",
                  ("document_*", "stored_document*", "template_definitions", "m31_*")),
    "M32": Module("Consent, disclosures, privacy requests and legal holds", ("components/privacy", "app/workforce/privacy"), "privacy-core",
                  ("tests/m32_privacy_frontend.test.mjs", "tests/m32_privacy_governance_web.test.mjs", "RulesTest"),
                  COUNTED + "; consent is asked through privacy-client", "consent follow-ups from M03; copy requests from M18"),
    "M33": Module("Staff accounts, sign-in, jobs, rights and emergency access", ("components/identity-and-access", "app/workforce/access-admin"), "staff-signin",
                  ("tests/m33_grant_admin_frontend.test.mjs", "tests/m33_screens_frontend.test.mjs", "PinPolicyTest", "StaffIdTest"),
                  "account notices to M37; approved jobs to operations-core (worker m33-grant-sync)", "leavers and new accounts from M24", "M33s"),
    "M34": Module("Who did what: collected, chained and searchable", ("components/audit", "app/workforce/audit"), "audit-core",
                  ("tests/test_m34_audit_openapi.py", "tests/m34_audit_frontend.test.mjs", "RulesTest"),
                  "none (its outbox is bookkeeping)", "audit rows of every source, from the worker audit-relay"),
    "M35": Module("Partners, mappings, message queue and replay", ("components/integrations", "app/workforce/integrations"), "integration-management-core",
                  ("tests/test_m35_integrations_openapi.py", "tests/m35_integrations_web.test.mjs", "Hl7MllpOutboundAdapterConformanceTest"), COUNTED),
    "M36": Module("Devices, gateways, patient links and incoming readings", ("components/devices-and-gateways", "app/workforce/devices"), "operations-core",
                  ("tests/m36_proxy_policy.test.mjs", "M36WorkflowTest"), "`m36.reading.accepted` and others, " + COUNTED),
    "M37": Module("Messages and alerts to people, delivery and escalation", ("components/notifications",), "operations-core",
                  ("tests/test_m37_notification_openapi_parity.py", "tests/m37_notifications_web.test.mjs", "NotificationReliabilityUnitTest"),
                  "none to other modules; messages to people", "notices from the modules named in this table; duty roster read from M24 and M02", "OPS-ROOT",
                  "Notification*, OnDutyRoster*", ("notification_*", "portal_sms_choices")),
    "M38": Module("Offline devices, waiting entries, conflicts", ("components/offline", "app/workforce/offline"), "offline-sync-core",
                  ("tests/test_m38_openapi_contract.py", "tests/m38_offline_frontend.test.mjs", "DomainRulesTest"),
                  COUNTED, "entries sent by the phone apps"),
    "M39": Module("Several installations, their versions and moves", ("components/fleet", "app/workforce/fleet"), "cell-lifecycle-core",
                  ("tests/test_m39_openapi_contract.py", "tests/m39_fleet_frontend.test.mjs", "RoutingDecisionGateTest"), COUNTED),
    "M40": Module("Server health, backups, restores and incidents", ("components/reliability", "app/workforce/reliability"), "reliability-core",
                  ("tests/test_m40_openapi_contract.py", "tests/m40_reliability_frontend.test.mjs", "ArchiveCipherTest"), "backup alerts to M37"),
    "PROG": Module("Malaria, surveillance, health cover, financing, exchange with OHN", ("components/programmes", "app/workforce/programmes"), "programmes-core",
                   ("tests/test_health_programmes_register.py", "tests/programmes_exchange_web.test.mjs", "ProgrammeStatisticsTest"),
                   "signed messages for OHN, waiting until OHN is connected; certificate alerts to M37", "laboratory results from M11; patient merges from M01; claims from M20"),
}


def load(relative: str):
    return json.loads((ROOT / relative).read_text(encoding="utf-8"))


@lru_cache(maxsize=None)
def tables_of(service: str) -> frozenset[tuple[str, str]]:
    """(schema, table) of every CREATE TABLE of a service. A table without a schema is in "public"."""
    found = set()
    for file in (ROOT / "services" / service / "db").rglob("*.sql"):
        for first, second in CREATE_TABLE.findall(file.read_text(encoding="utf-8")):
            found.add((first.lower(), second.lower()) if second else ("public", first.lower()))
    return frozenset(found)


@lru_cache(maxsize=None)
def java_of(service: str) -> str:
    return "\n".join(f.read_text(encoding="utf-8") for f in sorted((ROOT / "services" / service / "src/main/java").rglob("*.java")))


@lru_cache(maxsize=None)
def test_classes(service: str) -> dict[str, str]:
    """Java test class -> its file. Tests are in src/test and, in clinical-core, also in src/it."""
    return {f.stem: f.relative_to(ROOT).as_posix() for f in sorted((ROOT / "services" / service / "src").rglob("*Test.java"))}


@lru_cache(maxsize=None)
def registry_of(service: str) -> dict:
    return load(f"registers/module-boundaries.d/{service}.json")


def link(label: str, path: str) -> str:
    """A link from the page to a path of the repository. Next.js folder names such as [ward] are never linked."""
    return f"[{label}](../../{path})"


def contracts_of(stem: str) -> list[str]:
    """The contract files named in the traceability table of the module's page."""
    for line in (ROOT / SPEC / f"{stem}.md").read_text(encoding="utf-8").splitlines():
        if line.startswith("| Contracts"):
            return re.findall(r"medicuria-[a-z0-9.-]+\.(?:json|yaml)", line)
    return []


def row(code: str, name: str, stem: str, routes: list[str], problems: list[str]) -> str:
    """One line of the table. Everything that does not exist is added to problems."""
    m = MODULES[code]

    def need(path: str) -> str:
        if not (ROOT / path).exists():
            problems.append(f"{code}: {path} does not exist")
        return path

    # Screens: the first two parts of every address, once each.
    addresses = sorted({"/".join(r.split("/")[:4 if code == "PROG" else 3]) for r in routes})
    if code == "PROG":
        addresses = ["/workforce/programmes"]
    if not addresses:
        problems.append(f"{code}: no screen address in the catalogue")
    web = "<br>".join(link(w, need("apps/web/" + w)) for w in m.web)

    # Java package and tables: from the registry, unless the module still shares one flat package with others.
    entry = next((e for e in registry_of(m.service)["modules"] if e["code"] == (m.registry or code)), None)
    if entry is None:
        problems.append(f"{code}: no entry {m.registry or code} in registers/module-boundaries.d/{m.service}.json")
        entry = {"packages": [], "tables": []}
    base = f"services/{m.service}/src/main/java/"
    packages = entry["packages"][:1] if m.java else entry["packages"]
    for p in packages:
        need(base + p.replace(".", "/"))
    java = "<br>".join(link(p, base + p.replace(".", "/")) for p in packages)
    if m.java:
        java += f", classes `{m.java}`"
        for pattern in m.java.split(", "):
            if packages and not list((ROOT / base / packages[0].replace(".", "/")).glob(pattern + ".java")):
                problems.append(f"{code}: no class {pattern} in {packages[0]}")
    service = link(m.service, need("services/" + m.service)) + "<br>" + java

    contracts = [need("contracts/openapi/" + c) for c in contracts_of(stem)]
    # The main contract is the one with the module's own code in its name; the others are on the module's page.
    main = MAIN_CONTRACT.get(code)
    if main and "contracts/openapi/" + main not in contracts:
        problems.append(f"{code}: main contract {main} is not on the module page")
    contracts.sort(key=lambda c: (not (main and c.endswith("/" + main)), code.lower() not in c, len(c)))
    contract = link(contracts[0].rsplit("/", 1)[1], contracts[0]) if contracts else "none"
    if len(contracts) > 1:
        contract += f"<br>and {len(contracts) - 1} more, see the module page"

    tables = tables_of(m.service)
    patterns = m.tables or tuple(dict.fromkeys(t.rsplit(".", 1)[-1] if m.service == "operations-core" else t for t in entry["tables"]))
    owned = {(s, t) for s, t in tables if any(fnmatch.fnmatch(t, p) or fnmatch.fnmatch(f"{s}.{t}", p) for p in patterns) and not s.endswith("_fence")}
    # A pattern of the registry may match nothing; one written here must match.
    live = [p for p in patterns if any(fnmatch.fnmatch(t, p) or fnmatch.fnmatch(f"{s}.{t}", p) for s, t in tables)]
    problems += [f"{code}: no table matches {p}" for p in m.tables if p not in live]
    if not owned:
        problems.append(f"{code}: no owned table found")
    schemas = sorted({s for s, _ in owned})
    shown = ["all tables"] if patterns == ("*",) else [f"`{p}`" for p in live[:4]]
    if len(live) > 4:
        shown.append(f"and {len(live) - 4} more in the register")
    storage = ", ".join(f"`{s}`" for s in schemas) + ":<br>" + ", ".join(shown)

    source = java_of(m.service)
    for event in re.findall(r"`([^`]+)`", m.out):
        if f'"{event}"' not in source and not (event.startswith("m17.") and event.rsplit(".", 1)[0] in source):
            problems.append(f"{code}: event {event} is not in the Java code of {m.service}")
    events = "Out: " + (m.out or "none") + ".<br>In: " + (m.into or "none") + "."

    # Settings are grouped by the first word of the key. A key without a dot stands alone and has no group.
    keys = [s["key"] for s in settings() if s["module"] == ("PROGRAMMES" if code == "PROG" else code)]
    groups = sorted({k.split(".")[0] + ".*" for k in keys if "." in k})
    single = sum("." not in k for k in keys)
    config = f"{len(keys)}: " + ", ".join([f"`{g}`" for g in groups] + ([f"{single} without a prefix"] if single else [])) if keys else "none"

    tests = []
    for t in m.tests:
        if "/" in t:
            tests.append(link(t.split("/")[-1], need(t)))
            continue
        file = test_classes(m.service).get(t)
        if file:
            tests.append(link(t, file))
        else:
            problems.append(f"{code}: test class {t} not found in {m.service}")
    page = need(f"{SPEC}{stem}.md")
    title = f"{'' if code == 'PROG' else code + ' '}{name}"
    cells = [link(title, page), m.purpose, "<br>".join(f"`{a}`" for a in addresses), web, service, contract, storage, events, config, "<br>".join(tests)]
    return "| " + " | ".join(c.replace("|", "\\|") for c in cells) + " |"


@lru_cache(maxsize=None)
def settings() -> list[dict]:
    data = load(SETTINGS)
    return data if isinstance(data, list) else data["settings"]


HEAD = """# Module map

One row for each of the 40 modules, plus the health programmes: where its screens, code, contract, tables, events, settings and first tests are.
Checked against the code on 24 December 2026.

**This page is written by a script.** Change `tools/build_module_map.py` or the registers it reads, then run `python tools/build_module_map.py`.
`python tools/build_module_map.py --check` fails when a path, table or event named here no longer exists.

How the programs work together is in [PLATFORM.md](PLATFORM.md). What a module does in hospital words is on its own page, linked in the first column.
A row here says that code exists. It is no clinical, legal or production approval.

## How to read the table

- **Screen address:** the beginning of the address. The pages of the register go through one renderer,
  [screens.tsx](../../apps/web/app/workforce/clinical/%5BscreenId%5D/screens.tsx); [next.config.ts](../../apps/web/next.config.ts) connects address and page.
  The role homes and drawn pages are in [app/workforce](../../apps/web/app/workforce) and [components/drawn](../../apps/web/components/drawn).
- **Web folder:** under `apps/web`. The browser helpers and the list of allowed addresses are mostly in the folder of the same name in `apps/web/lib`, the gate in `apps/web/app/api`.
- **Service and Java:** the program, then the package. The modules M14, M21, M22, M23, M25, M29, M31 and M37 still share one package, so their class names tell them apart.
- **Contract:** the main file. The others are listed on the module's page.
- **Tables:** schema, then the tables the module owns. `*` stands for any ending. Only the owner may read or write them. The exact list is in
  [registers/module-boundaries.d](../../registers/module-boundaries.d); today's exceptions are in [the baseline](../../registers/module-boundaries-baseline.json), which may only get shorter.
- **Events:** M37 is Notifications, the usual receiver. "Asked" and "read" mean a direct question to the other service, not an event.
  Modules inside operations-core can write a message for M37 in their own transaction; that is not repeated in every row.
- **Settings:** how many, then the beginning of their keys. `python tools/build_facility_settings.py --check` counts them all.
- **Tests first:** the quick ones. A `.mjs` file runs with `node --test`, a `.py` file with `python`, a Java class with `mvn -B -ntp test -Dtest=Name` in the service folder.
  Classes with `Pg` in the name need PostgreSQL and are skipped without it. More: [learn the code](../handover/LEARN-THE-CODE.md), section 7.

## The modules

| Module | What for | Screen address | Web folder | Service and Java | Contract | Schema and tables | Events | Settings | Tests first |
|---|---|---|---|---|---|---|---|---|---|
"""

TAIL = """
## Parts that belong to no single module

| Part | Where |
|---|---|
| Shared code of clinical-core: token check, outbox, patient safety lock, workflow rules, audit | the `kernel` entry of [clinical-core.json](../../registers/module-boundaries.d/clinical-core.json) |
| Main table of visits, notes and vital signs (M04, M05, M06): `medicuria_longitudinal_cases_quarantine` | the `legacy` entry of the same file. "Quarantine" is an old name; the table holds the real work |
| Statistics inside the services (read by M28) | `org.medicuria.statistics` in clinical-core, `org.medicuria.operations.statistics` in operations-core |
| Director's decisions (`gov_*` tables) and steps on office registers (`admin_*` tables) | `DirectorGovernance*`, `AdminRecord*` and `AdminStepStore` in [operations-core](../../services/operations-core/src/main/java/org/medicuria/operations) |
| Shared contracts of operations-core, and the hand-offs and staff session of clinical-core | [medicuria-operations-shared-v1.json](../../contracts/openapi/medicuria-operations-shared-v1.json), [medicuria-operations-record-dtos-v1.json](../../contracts/openapi/medicuria-operations-record-dtos-v1.json), [medicuria-clinical-hand-offs-v1.json](../../contracts/openapi/medicuria-clinical-hand-offs-v1.json), [medicuria-clinical-staff-session-v1.json](../../contracts/openapi/medicuria-clinical-staff-session-v1.json) |
| Records of a former system, read only | [operations/archive](../../services/operations-core/src/main/java/org/medicuria/operations/archive) |
| Jobs, rights and emergency access: SQL of the identity database (M33) | [services/identity/db](../../services/identity/db). It has no file in the boundary register |
| Workers | [audit-relay](../../services/audit-relay), [analytics-feed](../../services/analytics-feed); m13-feed-relay is `FeedRelay` in pharmacy-core, m07-nutrition-delivery is [events/nutrition](../../services/clinical-core/src/main/java/org/medicuria/events/nutrition), m33-grant-sync is [identity/sync](../../services/identity/sync) |
| Shared libraries | [privacy-client](../../services/privacy-client), [content-client](../../services/content-client) |
| Phone apps | [workforce-mobile](../../apps/workforce-mobile) for staff, [patient-mobile](../../apps/patient-mobile) for patients |
"""


def build() -> tuple[str, list[str]]:
    """The whole page and the list of problems."""
    problems: list[str] = []
    routes: dict[str, list[str]] = {}
    for group in load("apps/web/lib/app-shell/catalog.json")["groups"]:
        for module in group["modules"]:
            routes[module["id"]] = [s["route"] for s in module["screens"]]
    modules = [(m["id"], m["name"], m["fileStem"]) for m in load("registers/canonical-modules.json")["module_register"]]
    routes["PROG"] = [p["route"] for p in load("registers/health-programmes.json")["pages"]]
    modules.append(("PROG", "Health programmes", "health-programmes"))
    missing = {c for c, _, _ in modules} ^ set(MODULES)
    if missing:
        return "", [f"{c}: in only one of registers/canonical-modules.json and MODULES" for c in sorted(missing)]
    rows = [row(code, name, stem, routes.get(code, []), problems) for code, name, stem in modules]
    text = HEAD + "\n".join(rows) + "\n" + TAIL
    problems += [f"page: broken link {t}" for t in broken_links(text)]
    return text, problems


def broken_links(text: str) -> list[str]:
    """Relative links of the page whose target does not exist. The page itself may not exist yet."""
    folder = (ROOT / PAGE).parent
    targets = [t.split("#")[0].replace("%5B", "[").replace("%5D", "]") for t in re.findall(r"\]\(([^)]+)\)", text)]
    return [t for t in targets if t and "://" not in t and not (folder / t).exists()]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Write or check the module map.")
    parser.add_argument("--check", action="store_true", help="change nothing; exit 1 when something is gone or the page is out of date")
    check = parser.parse_args(argv).check
    text, problems = build()
    page = ROOT / PAGE
    if check and not problems and (not page.exists() or page.read_text(encoding="utf-8") != text):
        problems.append(f"{PAGE} is out of date: run python tools/build_module_map.py")
    for problem in problems:
        print("FAIL", problem, file=sys.stderr)
    if problems:
        return 1
    if not check:
        page.write_text(text, encoding="utf-8", newline="\n")
    print(f"PASS {len(MODULES)} modules, every named path, table and event exists")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
