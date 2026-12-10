"""Verify source-integrated screen status separately from institutional acceptance.

Every count is derived from registers/canonical-screens.json, registers/canonical-modules.json and
registers/screen-routes.json. Nothing here is evidence of testing or of clinical acceptance.
"""
from collections import Counter
from pathlib import Path
import json
import re
ROOT=Path(__file__).resolve().parents[1]
INTEGRATED={'source_api_workflow_ci_verified_unaccepted','existing_module_source_integrated_unaccepted'}
SUMMARY_KEYS={'apiReadSubsets':'api_read_subset_not_clinically_complete','nonclinicalFunctional':'nonclinical_functional','domainLocked':'route_registered_domain_adapter_missing','sourceApiCiVerified':'source_api_workflow_ci_verified_unaccepted','existingModuleSourceIntegrated':'existing_module_source_integrated_unaccepted'}
ACCEPTANCE_FLAGS=('independently_reviewed','clinically_reviewed','accepted')
AUTHORITY=('docs/authority/MEDICURIA_Platform_Architecture_v2.1.md','docs/authority/MEDICURIA_UIUX_Master_v1.1.md')

def specified_as(screen_id,authority_text):
    """'baseline' when the authority documents name the screen, 'supplement' when it was added afterwards."""
    named=re.search(r'(?<![A-Za-z0-9])'+re.escape(screen_id)+r'(?![A-Za-z0-9])',authority_text)
    return 'baseline' if named else 'supplement'

def check(root=ROOT):
    load=lambda x:json.loads((root/'registers'/x).read_text(encoding='utf-8'))
    matrix=load('screen-status-matrix.json')
    s=matrix['items']
    m=load('module-status-matrix.json')['items']
    c=load('canonical-screens.json')['screen_register']
    cm=load('canonical-modules.json')['module_register']
    route_file=load('screen-routes.json')
    routes=route_file['screens']
    assert c and len({x['id'] for x in c})==len(c),'canonical screen ids are empty or not unique'
    assert cm and len({x['id'] for x in cm})==len(cm),'canonical module ids are empty or not unique'
    assert len(s)==len(c)==len(routes),f'screen registers disagree: matrix {len(s)}, canonical {len(c)}, routes {len(routes)}'
    assert len(m)==len(cm),f'module matrix has {len(m)} rows for {len(cm)} canonical modules'
    assert [x['id'] for x in s]==[x['id'] for x in c]
    assert [x['id'] for x in m]==[x['id'] for x in cm]
    assert [x['screen_id'] for x in routes]==[x['id'] for x in c]
    state={x['screen_id']:x for x in routes}
    authority_text='\n'.join((ROOT/a).read_text(encoding='utf-8') for a in AUTHORITY)
    for item in s:
        route=state[item['id']]
        assert item['specified']==specified_as(item['id'],authority_text),f"{item['id']}: specified is {item['specified']!r}"
        assert item['designed'] is (route['implementation_status'] in INTEGRATED),item['id']
        assert item['implemented'] is (route['implementation_status'] in INTEGRATED),item['id']
        assert item['tested'] is (route['implementation_status']=='source_api_workflow_ci_verified_unaccepted'),item['id']
        assert not any(item[k] for k in ACCEPTANCE_FLAGS),item['id']
        assert route['clinical_accepted'] is False and route['clinical_commands_enabled'] is False,item['id']
    for item in m:
        assert item['specified']=='baseline'
        assert not any(item[k] for k in ('designed','implemented','tested')+ACCEPTANCE_FLAGS),item['id']
    counts=Counter(x['implementation_status'] for x in routes)
    summary=route_file['route_summary']
    assert summary['registered']==len(c),'route summary does not count every canonical screen'
    for key,status in SUMMARY_KEYS.items():
        assert summary[key]==counts[status],f'route summary {key} is {summary[key]} but {counts[status]} routes have that status'
    assert summary['clinicallyAccepted']==0 and summary['clinicallyCertifiedModules']==0
    implemented=sum(x['implemented'] for x in s)
    tested=sum(x['tested'] for x in s)
    assert implemented==sum(counts[k] for k in INTEGRATED)
    assert tested==counts['source_api_workflow_ci_verified_unaccepted']
    assert matrix['status'].startswith(f'{implemented} workstations source-integrated'),f"status text is stale: {matrix['status']!r}; {implemented} are source-integrated"
    return {'screens':len(c),'modules':len(cm),'implemented':implemented,'tested':tested,'supplement':sum(x['specified']=='supplement' for x in s)}

if __name__=='__main__':
    r=check()
    print(f"PASS: source integration and institutional acceptance remain separate; {r['screens']} screens ({r['supplement']} added after the baseline specification), {r['modules']} modules, {r['implemented']} implemented sources, zero clinical approvals")
