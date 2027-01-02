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
   'inputs':{'type':'object','additionalProperties':{'type':'string','maxLength':8192},'maxProperties':32,
    'properties':{'readings':{'type':'array','minItems':1,'maxItems':20,'description':'The readings of observation.capture_vitals; no other operation takes them.',
     'items':{'type':'object','additionalProperties':False,'required':['observationId','kind','code','unit','value'],
      'properties':{'observationId':ids,'kind':{'type':'string','enum':['numeric','categorical']},'code':{'type':'string','minLength':1,'maxLength':128},
       'unit':{'type':'string','minLength':1,'maxLength':64},'value':{'type':'string','minLength':1,'maxLength':256},
       'context':{'type':'string','minLength':1,'maxLength':256,'description':'What the staff member wrote about this reading.'}}}}},
    'description':"Operation inputs. observation.capture_numeric|text|categorical take observationId, code, unit, value, measuredAt and an optional device (the device the reading came from, at most 128 characters; a staff-entered reference, not a registry claim). When the facility setting 'Device readings must be verified' (V1061) is on, a capture with a device is held (409, quarantine reason DEVICE_READING_UNVERIFIED) until a different person releases it; the released item is re-entered once. When the setting cannot be read the capture is refused (DEVICE_SETTING_UNAVAILABLE) and nothing is recorded. observation.capture_vitals records one set of vital signs in one step (one revision, one event) or not at all; it takes measuredAt, source (entered by hand or told by the patient, not DEVICE_VERIFIED) and readings. Each reading is recorded with that source and its context and waits for verification. Each is judged like a single capture: a refused one refuses the set (422); when some must wait for a second person, those are held and the set is answered 409 with code observation_set_held and observationIds, and the others are sent again as a new set. Every critical reading raises its own alert in the same transaction."}}
}
views=[('summary','get','Authorized PHI-minimized encounter summary'),('audit','get','Bounded audit page without clinical note text'),('notes/{noteId}','get','Authorized clinical note content, including the stored note sections (same authorization and confidentiality as the body). signer and signedAt are null until the note is signed; cosignPending is true while a requested countersignature is outstanding.'),('observations','get','Authorized bounded observation timeline; cursor-paged by afterId'),
 ('note-index','get','Authenticated, bounded note metadata index; confidential notes omitted without separate capability'),
 ('observation-lists','get','Authorized first page of several observation codes from one reading of the encounter; each code continues with its own cursor on observations'),
 ('observations/{observationId}/lineage','get','Authenticated full observation correction lineage (predecessors and descendants)')]
OBS_STATUS=['CAPTURED','PENDING','VERIFIED','CORRECTED','INVALIDATED','REJECTED']
def obj(props,required=None):
 return {'type':'object','additionalProperties':False,'required':required or list(props),'properties':props}
obs_row={'id':ids,'code':{'type':'string','maxLength':128},'value':{'type':'string','maxLength':256},'unit':{'type':'string','maxLength':64},
 'measuredAt':{'type':'string','format':'date-time'},'status':{'type':'string','enum':OBS_STATUS},
 'replaces':nullable_id,'sourceType':{'type':'string','enum':['DEVICE_VERIFIED','MANUAL_ENTRY','PATIENT_REPORTED','UNTYPED']},
 'interpretation':{'type':'string','enum':['UNAVAILABLE','NOT_EVALUATED','NO_CRITICAL_LIMIT_BREACHED','CRITICAL_LOW','CRITICAL_HIGH']}}
# author is optional (older servers omit it), so it is listed in properties but not in required.
obs_item=obj(dict(obs_row,author={'type':['string','null'],'format':'uuid','description':"Staff member who captured the reading (the drawn Observations 'By' column). Optional for older servers."}),list(obs_row))
def ok(description,schema=None):
 r={'description':description}
 if schema:r['content']={'application/json':{'schema':schema}}
 return r
ok200={
 'observations':ok('Authorized bounded observation timeline ordered by measurement time then id; nextCursor is the id of the last row when more rows exist, else null',
   obj({'observations':{'type':'array','maxItems':100,'items':obs_item},'nextCursor':nullable_id})),
 'observation-lists':ok('One list for each requested code, in the order asked; rows and nextCursor as on observations. A code without readings has an empty list',
   obj({'lists':{'type':'array','minItems':1,'maxItems':24,'items':obj({'code':{'type':'string','maxLength':128},'observations':{'type':'array','maxItems':100,'items':obs_item},'nextCursor':nullable_id})}})),
 'note-index':ok('Private note metadata only, no clinical body or unavailable confidential notes',
   obj({'notes':{'type':'array','maxItems':100,'items':obj({'id':ids,'status':{'type':'string','enum':['DRAFT','REVIEW','READY','SIGNED','AMENDED','ENTERED_IN_ERROR']},
     'title':{'type':'string','maxLength':160},'confidential':{'type':'boolean'},'parent':{**nullable_id,'description':'The note this one amends, or null'},
     'secondReviewRequired':{'type':'boolean','description':"The note needs a second person's review before it is signed (V513). Optional for older servers."},
     'author':{'type':'string','format':'uuid','description':'Who wrote the note. Optional for older servers.'},
     'signedAt':{'type':['string','null'],'format':'date-time','description':'When the note was signed; null until then. Optional for older servers.'}},
     ['id','status','title','confidential','parent'])},'nextId':nullable_id})),
 'observations/{observationId}/lineage':ok('Private bounded correction lineage without narrative metadata',
   obj({'lineage':{'type':'array','minItems':1,'maxItems':100,'items':obj({**obs_row,'verifier':nullable_id,'device':{'type':['string','null'],'maxLength':128}})}})),
}
paths={}
paths[root_route+'/commands']={'post':{'summary':'Authenticated clinical command; no client actor/tenant/facility grants','security':security,
  'parameters':params,'requestBody':{'required':True,'content':{'application/json':{'schema':command}}},
  'responses':{'200':{'description':'Idempotent command revision and audit digest'},**errors,
   '409':{'description':"Stale revision or invalid clinical transition; code signing_authority_missing when the signer's own right to sign is not confirmed (nothing is written)"}}}}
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
 if suffix=='observation-lists':
  p.extend([{'name':'codes','in':'query','required':True,'schema':{'type':'string','maxLength':1024},'description':'1 to 24 different codes with commas between them'},
   {'name':'limit','in':'query','schema':{'type':'integer','minimum':1,'maximum':100,'default':50}}])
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
