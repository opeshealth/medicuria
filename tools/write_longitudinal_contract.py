#!/usr/bin/env python3
"""Generate the locked, reviewed M04–M06 HTTP surface from explicit paths, never from clinical input."""
import json
from pathlib import Path
root=Path(__file__).resolve().parent.parent
path=root/'contracts/openapi/medicuria-m040506-restricted-v1.json'
root_route='/api/v1/clinical/patients/{patientId}/encounters/{encounterId}'
params=[{'name':name,'in':'path','required':True,'schema':{'type':'string','format':'uuid'}} for name in ('patientId','encounterId')]
security=[{'bearerAuth':[]}]
errors={'400':{'description':'Invalid request envelope'},'401':{'description':'Authentication required'},'404':{'description':'Unavailable or not disclosed'},'409':{'description':'Stale revision or invalid clinical transition'},'422':{'description':'Malformed or unsupported command'},'503':{'description':'Service unavailable'}}
ids={'type':'string','format':'uuid'}
# OpenAPI 3.1: null is a member of the type list; the 3.0 keyword nullable no longer exists.
nullable_id={'type':['string','null'],'format':'uuid'}
command={
 'type':'object','additionalProperties':False,
 'required':['commandId','expectedRevision','operation','inputs'],
 'properties':{'commandId':ids,'expectedRevision':{'type':'integer','minimum':0},
   'operation':{'type':'string','pattern':'^(encounter|note|observation)\\.[a-z_]{2,60}$'},
   'inputs':{'type':'object','additionalProperties':{'type':'string','maxLength':8192},'maxProperties':32}}
}
views=[('summary','get','Authorized PHI-minimized encounter summary'),('audit','get','Bounded audit page without clinical note text'),('notes/{noteId}','get','Authorized clinical note content, including the stored note sections (same authorization and confidentiality as the body). signer and signedAt are null until the note is signed; cosignPending is true while a requested countersignature is outstanding.'),('observations','get','Authorized bounded observation timeline; cursor-paged by afterId'),
 ('note-index','get','Authenticated, bounded note metadata index; confidential notes omitted without separate capability'),
 ('observations/{observationId}/lineage','get','Authenticated full observation correction lineage (predecessors and descendants)')]
OBS_STATUS=['CAPTURED','PENDING','VERIFIED','CORRECTED','INVALIDATED','REJECTED']
def obj(props,required=None):
 return {'type':'object','additionalProperties':False,'required':required or list(props),'properties':props}
obs_row={'id':ids,'code':{'type':'string','maxLength':128},'value':{'type':'string','maxLength':256},'unit':{'type':'string','maxLength':64},
 'measuredAt':{'type':'string','format':'date-time'},'status':{'type':'string','enum':OBS_STATUS},
 'replaces':nullable_id,'sourceType':{'type':'string','enum':['DEVICE_VERIFIED','MANUAL_ENTRY','PATIENT_REPORTED','UNTYPED']},
 'interpretation':{'type':'string','enum':['UNAVAILABLE','NOT_EVALUATED','NO_CRITICAL_LIMIT_BREACHED','CRITICAL_LOW','CRITICAL_HIGH']}}
def ok(description,schema=None):
 r={'description':description}
 if schema:r['content']={'application/json':{'schema':schema}}
 return r
ok200={
 'observations':ok('Authorized bounded observation timeline ordered by measurement time then id; nextCursor is the id of the last row when more rows exist, else null',
   obj({'observations':{'type':'array','maxItems':100,'items':obj(obs_row)},'nextCursor':nullable_id})),
 'note-index':ok('Private note metadata only, no clinical body or unavailable confidential notes',
   obj({'notes':{'type':'array','maxItems':100,'items':obj({'id':ids,'status':{'type':'string','enum':['DRAFT','REVIEW','READY','SIGNED','AMENDED','ENTERED_IN_ERROR']},
     'title':{'type':'string','maxLength':160},'confidential':{'type':'boolean'},'parent':{**nullable_id,'description':'The note this one amends, or null'}})},'nextId':nullable_id})),
 'observations/{observationId}/lineage':ok('Private bounded correction lineage without narrative metadata',
   obj({'lineage':{'type':'array','minItems':1,'maxItems':100,'items':obj({**obs_row,'verifier':nullable_id,'device':{'type':['string','null'],'maxLength':128}})}})),
}
paths={}
# M05 note signing (V509): which transitions note.sign accepts, and the facility rule that decides a signature from a draft.
note_signing=('Clinical notes: note.sign is accepted only from the note author holding note.sign (session and signed-off evidence) and a current '
 'signing-authority grant (MEDICURIA_NOTE_SIGNING_CODES, professional-authority registry); note.sign_amendment and note.cosign need the same registry authority. '
 'note.sign from READY (after another clinician sent note.ready_to_sign following note.request_review) is always accepted. '
 'note.sign from DRAFT (a non-empty body, not an amendment) is accepted only while the facility workflow rule notes.signing_requires_second_review '
 'is off, its default (medicuria-clinical-workflow-rules-v1.json): the author signs alone and the note records it. While the rule is on, or when it '
 'cannot be read, the same command is refused with 409 state_conflict and nothing is written. A note under review (REVIEW) is never signed by its author directly.')
paths[root_route+'/commands']={'post':{'summary':'Authenticated clinical command; no client actor/tenant/facility grants','description':note_signing,'security':security,
  'parameters':params,'requestBody':{'required':True,'content':{'application/json':{'schema':command}}},
  'responses':{'200':{'description':'Idempotent command revision and audit digest'},**errors,
   '409':{'description':'Stale revision or invalid clinical transition (state_conflict), including note.sign from a draft while the facility requires a second review'}}}}
for suffix,method,summary in views:
 p=[*params]
 if suffix.startswith('notes/'):
  p.append({'name':'noteId','in':'path','required':True,'schema':ids})
 if suffix.startswith('observations/'):
  p.append({'name':'observationId','in':'path','required':True,'schema':ids})
 if suffix=='audit':
  p.extend([{'name':'afterRevision','in':'query','schema':{'type':'integer','minimum':0,'maximum':2147483647}},
   {'name':'limit','in':'query','schema':{'type':'integer','minimum':1,'maximum':100}}])
 if suffix=='observations':
  p.extend([{'name':'code','in':'query','required':True,'schema':{'type':'string','maxLength':128}},
   {'name':'afterId','in':'query','required':False,'schema':ids,'description':'Cursor: id of the last observation of the previous page (must belong to the same code in this encounter)'},
   {'name':'limit','in':'query','schema':{'type':'integer','minimum':1,'maximum':100}}])
 if suffix=='note-index':
  p.extend([{'name':'afterId','in':'query','required':False,'schema':ids},
   {'name':'limit','in':'query','required':False,'schema':{'type':'integer','minimum':1,'maximum':100,'default':50}}])
 paths[root_route+'/'+suffix]={method:{'summary':summary,'security':security,'parameters':p,
   'responses':{'200':ok200.get(suffix,{'description':summary}),**errors}}}
contract={'openapi':'3.1.0','info':{'title':'Medicuria M04–M06 restricted clinical HTTP','version':'0.63.0',
 'description':'Implementation contract only; no live OIDC/PostgreSQL qualification or clinical certification'},
 'servers':[{'url':'https://hospital.example.invalid'}],
 'paths':paths,'components':{'securitySchemes':{'bearerAuth':{'type':'http','scheme':'bearer','bearerFormat':'opaque'}}}}
path.write_text(json.dumps(contract,indent=2,ensure_ascii=False)+'\n',encoding='utf-8',newline='\n')
print(path.relative_to(root))
