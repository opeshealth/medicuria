"""Verify canonical routes against current source state and historical screen-gaps checkpoint."""
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
read=lambda f:json.loads((root/f).read_text(encoding='utf-8'))
screens=read('registers/canonical-screens.json')['screen_register']
modules=read('registers/canonical-modules.json')['module_register']
routes=read('registers/screen-routes.json')
gaps=read('registers/operational-completion-gaps-v1.json')
status=read('registers/screen-status-matrix.json')
# The gaps file is a dated checkpoint (2026-11-05) and stays as history; its size is pinned by name.
# Every current register is compared with the canonical screen register, never with a fixed number.
HISTORICAL_GAPS_CHECKPOINT_SCREENS=261
SCREENS_ADDED_AFTER_GAPS_CHECKPOINT={'M19-S08','M20-S07','M28-S21','M28-S22','M28-S23','M28-S24','M28-S25','M28-S26','M28-S27','M39-S06','M40-S07','M04-S08'}
total=len(screens)
assert total==read('registers/canonical-screens.json')['total_screens']
assert len(routes['screens'])==total,(len(routes['screens']),total)
assert len(status['items'])==total,(len(status['items']),total)
assert len(gaps['capabilities'])==gaps['canonicalScreens']==gaps['routes']==HISTORICAL_GAPS_CHECKPOINT_SCREENS
assert len(modules)==40
canon={x['id']:x for x in screens}
history={x['screenId']:x for x in gaps['capabilities']}
statuses={x['id']:x for x in status['items']}
assert len(canon)==len(statuses)==total and len(history)==HISTORICAL_GAPS_CHECKPOINT_SCREENS
assert {x['screen_id'] for x in routes['screens']}==set(canon)==set(statuses)
assert len({x['screen_id'] for x in routes['screens']})==total
# The checkpoint may only differ from the canonical register by the screens named above.
assert set(history)<=set(canon) and set(canon)-set(history)==SCREENS_ADDED_AFTER_GAPS_CHECKPOINT,sorted(set(canon)^set(history))
paths=set()
counts={}
historical={}
integrated={'source_api_workflow_ci_verified_unaccepted','existing_module_source_integrated_unaccepted'}
for row in routes['screens']:
    key=row['screen_id']
    assert row['module']==canon[key]['module']
    prefix='/portal/' if canon[key]['slug'].startswith('patient/') else '/workforce/'
    assert row['route']==prefix+canon[key]['slug'] and row['route'] not in paths
    assert row['legacyRoute']=='/workforce/clinical/'+key
    paths.add(row['route'])
    assert row['clinical_accepted'] is False and row['clinical_commands_enabled'] is False
    assert statuses[key]['accepted'] is False and statuses[key]['clinically_reviewed'] is False
    if row['implementation_status'] in integrated:
        assert statuses[key]['implemented'] is True
    counts[row['implementation_status']]=counts.get(row['implementation_status'],0)+1
for key,old in history.items():
    assert old['module']==canon[key]['module']
    assert old['domainWorkflowAccepted'] is False and old['clinicalCertification'] is False
    older=old['implementationState']
    historical[older]=historical.get(older,0)+1
assert historical=={'domain_locked':240,'scoped_read_only_partial':16,'functional_nonclinical_partial':5}
expected={
 'route_registered_domain_adapter_missing':156,
 'api_read_subset_not_clinically_complete':16,
 'nonclinical_functional':3,
 'source_api_workflow_ci_verified_unaccepted':16,
 'existing_module_source_integrated_unaccepted':82
}
assert counts==expected,counts
assert sum(expected.values())==total
assert routes['route_summary']=={
 'registered':total,'apiReadSubsets':16,'nonclinicalFunctional':3,
 'domainLocked':156,'sourceApiCiVerified':16,'existingModuleSourceIntegrated':82,
 'clinicallyAccepted':0,'clinicallyCertifiedModules':0
}
assert gaps['date']=='2026-11-05' and gaps['missingDomainIntegration']==240
shells=routes['shell_roots']
assert len(shells)==3 and {x['shell'] for x in shells}=={'workforce','portal','platform'}
assert all(x['path'].startswith('/') and x['status']=='shell_source_only' for x in shells)
assert len({x['path'] for x in shells})==3
print(f"PASS: {total} unique canonical URLs; {sum(counts[s] for s in integrated)} source-integrated, {counts['route_registered_domain_adapter_missing']} locked, historical {HISTORICAL_GAPS_CHECKPOINT_SCREENS}-screen checkpoint preserved; zero clinical acceptance")
