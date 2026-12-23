"""Writes src/medicuria/jobRights.generated.json: for each hospital job, the desk of the phone drawing it works at and the rights its account holds.

  python tools/job-rights.py <personas.txt> <roster.txt>

Both files are made by deploy/synthetic/init/job-accounts.sh from job-accounts.catalog (issuer entitlements, clinical roster). Only the job keys and
the names of rights are kept: no person, no identifier, no secret. The services check every call themselves; this list only decides what is shown.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# The desk each job works at. A job without a drawn desk of its own opens its working page (`home`).
DESK = {
 'jobanaesthetist': 'theatre', 'jobbillingandinsuranceofficer': 'billing', 'jobinsuranceofficer': 'insurance', 'jobbiomedicalandfacilitiestechnician': 'biomedical',
 'jobbloodbankscientist': 'bloodbank', 'jobcashier': 'cashier', 'jobdietitian': 'kitchen', 'jobdoctor': 'doctor', 'jobfinancemanager': 'finance',
 'jobgateattendant': 'security', 'jobhrofficer': 'hr', 'jobhospitaldirector': 'director', 'jobitadministrator': 'admin', 'jobkitchenstaff': 'kitchen',
 'joblaboratorymanager': 'lab', 'joblaboratoryscientist': 'lab', 'jobmedicaldirector': 'director', 'jobmedicalrecordsofficer': 'records', 'jobnurse': 'ward_nurse',
 'jobpayrollofficer': 'payroll', 'jobpharmacist': 'pharmacist', 'jobpharmacytechnician': 'pharmacist', 'jobprocurementofficer': 'buyer', 'jobradiographer': 'radiologist',
 'jobradiologist': 'radiologist', 'jobreceptionist': 'reception', 'jobspecialistdoctor': 'doctor', 'jobstorekeeper': 'stock', 'jobsurgeon': 'theatre',
 'jobtheatrenurse': 'theatre', 'jobtriagenurse': 'nurse', 'jobwardmanager': 'ward_nurse', 'midwife': 'maternity', 'programmelead': 'programmes', 'actingdirector': 'director',
 'hospitalreviewer': 'admin', 'hospitalreviewer2': 'director', 'hospitalreviewer3': 'admin', 'hospitalreviewer4': 'admin', 'hospitalreviewer5': 'admin',
}
# Jobs that also work at other desks: offered in the menu, never asked at sign-in.
ALSO = {
 'jobdoctor': ['emergency'], 'jobspecialistdoctor': ['pediatrician', 'obstetrician', 'emergency'], 'jobradiologist': ['sonographer'], 'jobradiographer': ['sonographer'],
 'jobtriagenurse': ['emergency'], 'jobnurse': ['emergency', 'maternity'], 'jobreceptionist': ['kiosk'], 'jobbillingandinsuranceofficer': ['insurance'],
}
HOME = {'jobmortuaryattendant': '/(staff)/mortuary', 'jobtransportofficer': '/(staff)/transport', 'jobdriverambulancecrew': '/(staff)/transport',
 'jobprivacyandauditofficer': '/(staff)/admin-privacy', 'jobstatistician': '/(staff)/admin-reports'}

personas, roster = (Path(p).read_text(encoding='utf8') for p in sys.argv[1:3])
grants = {}
for n, k, v in re.findall(r'^grant\.(\d+)\.(\w+)=(.*)$', roster, re.M): grants.setdefault(n, {})[k] = v
clinical = {g['actor']: g['capabilities'].split(',') for g in grants.values() if 'actor' in g and 'capabilities' in g}
out = {}
for line in personas.splitlines():
    f = line.split('|')
    if line.startswith('#') or len(f) != 7: continue
    key = f[0]
    base = key[:-1] if key.startswith('job') and key.endswith('2') else key
    if base not in DESK and base not in HOME: continue
    rights = set(clinical.get(f[2], []))
    for part in f[6].split(';'):
        audience, _, names = part.partition('=')
        rights.update(p for p in names.split(',') if p and p != 'mobile:gateway')
        rights.add('service:' + audience.replace('medicuria-synthetic-', ''))
    out[key] = {**({'desk': DESK[base]} if base in DESK else {'home': HOME[base]}), **({'also': ALSO[base]} if base in ALSO else {}), 'rights': sorted(rights)}
(ROOT / 'src/medicuria/jobRights.generated.json').write_text(json.dumps(dict(sorted(out.items())), indent=1) + '\n', encoding='utf8', newline='\n')
print(len(out), 'jobs', {k: len(v['rights']) for k, v in out.items() if not k.endswith('2')})
