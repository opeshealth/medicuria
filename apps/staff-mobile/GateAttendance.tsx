/** Gate attendance on the phone: a person scans the gate, or an attendant scans a staff badge. An unconfirmed scan is sent again as the same scan. */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { requireOptionalNativeModule } from 'expo';
import * as SecureStore from 'expo-secure-store';
import type { Locale, MobileController } from '../../packages/mobile-runtime/src/index';
import { apiCall } from '../../packages/mobile-runtime/src/enrollment';
import { isCrossing, recordCrossing, scanKind } from '../../packages/mobile-runtime/src/attendance';
import type { Crossing, Direction, ScanKind, Witness } from '../../packages/mobile-runtime/src/attendance';
import { Btn, Card, Chips, Note, P, Row } from '../../packages/mobile-runtime/ui/kit';
import { forgetGateScan, gateScanGeneration, gateScanSlot, saveGateScan } from './gateScanStore';

const copy = {
 en: { title:'Gate attendance', gate:'My attendance', badge:'Scan staff badges', IN:'Check in', OUT:'Check out', scan:'Open QR scanner', cancel:'Close scanner',
  GATE:'Point the camera at the QR code posted at the hospital gate.', BADGE:'Check the staff ID and point the camera at its QR code.',
  permission:'Camera access is required. Allow it in your phone settings.', invalid:'This code does not match the selected scan mode.',
  busy:'Recording the crossing…', retry:'The crossing is unconfirmed. Retry this scan.', witness:'The gate could not verify this phone on the hospital network.',
  conflict:'This movement conflicts with the current attendance record.', denied:'The gate service declined this scan.', again:'Retry the saved scan',
  doneIn:'Check-in recorded', doneOut:'Check-out recorded', id:'Staff ID', latest:'Last recorded crossing', in:'Entry', out:'Exit',
  shifts:'Today’s published shifts', noShifts:'No published shift today.', unavailable:'Your workday could not be loaded.', saved:'A previous scan needs confirmation.',
  storage:'Secure storage is unavailable. The scan cannot be confirmed.', network:'Hospital network', reachable:'Verified', unknown:'Unverified' },
 fr: { title:'Pointage au poste de garde', gate:'Mon pointage', badge:'Scanner les badges', IN:'Enregistrer une entrée', OUT:'Enregistrer une sortie', scan:'Ouvrir le lecteur QR', cancel:'Fermer le lecteur',
  GATE:'Visez le code QR affiché au poste de garde.', BADGE:'Vérifiez la carte du personnel et visez son code QR.',
  permission:'Autorisez la caméra dans les réglages du téléphone.', invalid:'Ce code ne correspond pas au mode de lecture sélectionné.',
  busy:'Enregistrement du passage…', retry:'Passage non confirmé. Réessayez ce pointage.', witness:'Le poste de garde ne peut pas vérifier ce téléphone sur le réseau de l’établissement.',
  conflict:'Ce passage est incompatible avec le pointage actuel.', denied:'Le service de pointage a refusé ce passage.', again:'Réessayer le pointage enregistré',
  doneIn:'Entrée enregistrée', doneOut:'Sortie enregistrée', id:'Matricule', latest:'Dernier passage enregistré', in:'Entrée', out:'Sortie',
  shifts:'Gardes publiées pour aujourd’hui', noShifts:'Aucune garde publiée pour aujourd’hui.', unavailable:'Votre journée de travail est indisponible.', saved:'Un pointage précédent reste à confirmer.',
  storage:'Le stockage sécurisé est indisponible. Le pointage reste à confirmer.', network:'Réseau de l’établissement', reachable:'Vérifié', unknown:'Non vérifié' }
} as const;
type Msg = 'permission'|'invalid'|'busy'|'retry'|'witness'|'conflict'|'denied'|'saved'|'storage';
type Workday = { staffNumber:string; timeZone:string; lastGate?:{ enteredAt:string; exitedAt:string|null }; shifts:{ startsAt:string; endsAt:string }[]; witnessOrigin?:string };
const managed = requireOptionalNativeModule<{attest:(origin:string,challenge:string)=>Promise<string>}>('MedicuriaGateWitness');

async function gatePost(origin:string, path:'attest'|'network', body:string):Promise<string> {
 if(new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin) throw new Error('gate_origin');
 const abort = new AbortController(), timeout = setTimeout(()=>abort.abort(), 5000);
 try {
  const r = await fetch(origin+'/'+path,{method:'POST',credentials:'omit',redirect:'error',headers:{'Content-Type':'text/plain'},body,signal:abort.signal});
  if (!r.ok || r.redirected || (r.url && r.url !== origin+'/'+path)) throw new Error('witness_unavailable');
  const value=await r.text();
  if(value.length>220)throw new Error('invalid_witness');
  return value;
 } finally { clearTimeout(timeout); }
}
const witness:Witness = async (origin, body, badge) => {
 if (!badge) return gatePost(origin,'attest',body);
 if (!managed) throw new Error('managed_identity_unavailable');
 return managed.attest(origin,body);
};

export function GateAttendance({controller,locale}:{controller:MobileController;locale:Locale}) {
 const t=copy[locale], access=controller.attendance(), snap=controller.snapshot();
 const slot=gateScanSlot(snap.userId,snap.scope,snap.deviceId),since=useRef(gateScanGeneration());
 const self=!!access?.permissions.includes('m24:self_gate_scan'), attendant=!!access?.permissions.includes('m24:gate_record');
 const canRead=!!access?.permissions.includes('m24:self_workday_read');
 const [kind,setKind]=useState<ScanKind>(self?'GATE':'BADGE'),[direction,setDirection]=useState<Direction>('IN');
 const [permission,requestPermission]=useCameraPermissions(),[camera,setCamera]=useState(false),armed=useRef(false);
 const [pending,setPending]=useState<Crossing|null>(null),[message,setMessage]=useState<Msg|null>(null),[ready,setReady]=useState(false);
 const [receipt,setReceipt]=useState<{direction:Direction;at:string;staffNumber:string}|null>(null),busy=useRef(false),active=useRef(false);
 const [workday,setWorkday]=useState<Workday|null>(null),[readError,setReadError]=useState(false),[revision,refresh]=useState(0),[network,setNetwork]=useState(false);
 useEffect(()=>{
  if(!access?.expiresAt)return;
  const timer=setTimeout(()=>{armed.current=false;setCamera(false);setWorkday(null);setReceipt(null);refresh(n=>n+1);},Math.max(0,access.expiresAt-Date.now()));
  return ()=>clearTimeout(timer);
 },[access?.expiresAt]);
 useEffect(()=>{
  active.current=true;
  let cancelled=false;
  SecureStore.getItemAsync(slot).then(raw=>{
   if(cancelled)return;
   if(raw){const item:unknown=JSON.parse(raw);if(!isCrossing(item))throw new Error('invalid_pending');setPending(item);setMessage('saved');}
   setReady(true);
  }).catch(()=>{if(!cancelled)setMessage('storage');});
  return ()=>{active.current=false;armed.current=false;cancelled=true;};
 },[slot]);
 useEffect(()=>{
  let cancelled=false;
  const session=controller.attendance();
  if(!canRead||!session)return;
  void apiCall<Workday>(session.api,'GET','/me/workday').then(r=>{
   if(cancelled)return;
   if(r.ok && r.value && Array.isArray(r.value.shifts)){
    setWorkday(r.value);setReadError(false);
   } else {setWorkday(null);setReadError(true);}
  });
  return ()=>{cancelled=true;};
 },[controller,canRead,revision]);
 useEffect(()=>{
  const origin=workday?.witnessOrigin;
  let sequence=0;
  if(!origin)return;
  async function check(){
   const current=++sequence, session=controller.attendance();
   if(!session)return;
   const nonce=(session.api.uuid()+session.api.uuid()).replace(/-/g,'');
   const value=await gatePost(origin!,'network',nonce).catch(()=>'');
   if(current===sequence)setNetwork(value===nonce);
  }
  void check();
  const timer=setInterval(check,30000);
  return ()=>{++sequence;clearInterval(timer);};
 },[controller,workday?.witnessOrigin]);
 async function submit(c:Crossing){
  if(busy.current||!access||!active.current)return;
  busy.current=true;setMessage('busy');setReceipt(null);setPending(c);
  // SM-04: saved through gateScanStore, which drops this write if sign-out or a wipe cleared the scans after this screen opened.
  const save=(item:Crossing)=>saveGateScan(slot,JSON.stringify(item),since.current);
  try {
   await save(c);
   const r=await recordCrossing(access.api,c,witness,save,()=>active.current && !!access.api.token());
   if(r.ok || !r.retry)await forgetGateScan(slot);
   if(!active.current)return;
   if(r.ok){setPending(null);setReceipt(r.receipt);setMessage(null);refresh(v=>v+1);}
   else {if(!r.retry)setPending(null);setMessage(r.reason);}
  } catch {if(active.current)setMessage('storage');}
  finally{busy.current=false;}
 }
 async function open(){
  if(busy.current||pending||armed.current)return;
  try {
   if(!(permission?.granted || (await requestPermission()).granted)){if(active.current)setMessage('permission');return;}
   if(!active.current)return;
   setReceipt(null);setMessage(null);armed.current=true;setCamera(true);
  } catch {if(active.current)setMessage('permission');}
 }
 function detected(data:string){
  if(!armed.current||!access)return;
  if(scanKind(data)!==kind){setMessage('invalid');return;}
  armed.current=false;setCamera(false);
  void submit({scan:data,direction,key:access.api.uuid()});
 }
 if(!access||(!self&&!attendant&&!canRead))return null;
 const format=(date:string)=>new Date(date).toLocaleString(locale,{timeZone:workday?.timeZone});
 const last=workday?.lastGate;
 return <Card title={t.title}>
  {workday&&<><Row label={t.id} value={workday.staffNumber}/>
   <Row label={t.shifts} value={workday.shifts.length?workday.shifts.map(s=>format(s.startsAt)+' – '+format(s.endsAt)).join('\n'):t.noShifts}/>
   {last&&<Row label={t.latest} value={(last.exitedAt?t.out:t.in)+' · '+format(last.exitedAt??last.enteredAt)}/>}
   <Row label={t.network} value={workday.witnessOrigin&&network?t.reachable:t.unknown}/></>}
  {readError&&<Note alert>{t.unavailable}</Note>}
  {ready&&(self||attendant)&&!camera&&!pending&&<>
   {self&&attendant&&<Chips<ScanKind> items={[{id:'GATE',label:t.gate},{id:'BADGE',label:t.badge}]} active={kind} onSelect={setKind}/>}
   <Chips<Direction> items={[{id:'IN',label:t.IN},{id:'OUT',label:t.OUT}]} active={direction} onSelect={setDirection}/>
   <P>{t[kind]}</P><Btn label={t.scan} onPress={()=>void open()}/></>}
  {camera&&<View><CameraView style={styles.camera} facing="back" barcodeScannerSettings={{barcodeTypes:['qr']}}
   onMountError={()=>{armed.current=false;setCamera(false);setMessage('permission');}}
   onBarcodeScanned={({data})=>detected(data)}/>
   <Btn secondary label={t.cancel} onPress={()=>{armed.current=false;setCamera(false);}}/></View>}
  {message&&<Note alert>{t[message]}</Note>}
  {pending&&message!=='busy'&&<Btn label={t.again} onPress={()=>void submit(pending)}/>}
  {receipt&&<Note>{(receipt.direction==='IN'?t.doneIn:t.doneOut)+' · '+t.id+' '+receipt.staffNumber+' · '+format(receipt.at)}</Note>}
 </Card>;
}
const styles=StyleSheet.create({camera:{width:'100%',height:260,marginTop:12}});
