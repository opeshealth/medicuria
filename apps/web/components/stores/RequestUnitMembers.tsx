"use client";
/**
 * Who may ask the stores for supplies: every request unit with its members, and a form to add one. A person who is not a member of a unit
 * cannot create a request, so without this list a new cashier or pharmacist is refused with no way out. The server needs m22:configure to
 * add someone and refuses a person who adds themselves; this screen only shows its answer. Members cannot be removed yet.
 */
import {useCallback,useEffect,useState} from "react";
import {UserPlus,Users} from "lucide-react";
import {addUnitMember,failure,getUnitDirectory,type UnitDirectoryEntry,type UnitRole} from "../../lib/stock-requests/api";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {ActionProblem,LoadProblem,useCommand,useStockText,type Loaded} from "../stock-requests/shared";
import {Card,Empty,Table,cx,drawnCss as css} from "../drawn-work/DrawnWork";

const WORDS={
 en:{title:"Who may ask the stores",cols:["Department","People"],none:"Nobody yet",unit:"Department",person:"Person",role:"Role",choose:"Select",add:"Add",
  added:(n:string,u:string)=>`${n} can now request for ${u}.`,roles:{REQUESTER:"Requester",HEAD:"Head of department"},unknown:"Name not available",
  lead:"A person is linked to their department by their staff record. Add someone here who asks for another department.",byRecord:"staff record",
  staffFailed:"The staff list could not be read, so nobody can be added now."},
 fr:{title:"Qui peut demander au magasin",cols:["Service","Personnes"],none:"Personne pour l’instant",unit:"Service",person:"Personne",role:"Rôle",choose:"Choisir",add:"Ajouter",
  added:(n:string,u:string)=>`${n} peut maintenant demander pour ${u}.`,roles:{REQUESTER:"Demandeur",HEAD:"Chef de service"},unknown:"Nom indisponible",
  lead:"Chaque personne est liée à son service par son dossier du personnel. Ajoutez ici quelqu’un qui demande pour un autre service.",byRecord:"dossier du personnel",
  staffFailed:"La liste du personnel n’a pas pu être lue : personne ne peut être ajouté pour l’instant."},
};

/** Who may ask for supplies for which unit. */
export function RequestUnitMembers(){
 const {lang,t}=useStockText();const w=WORDS[lang];const staff=useStaffDirectory();
 const {run,busy,problem}=useCommand();
 const [units,setUnits]=useState<Loaded<UnitDirectoryEntry[]>>({state:"loading"});
 const [unit,setUnit]=useState(""),[person,setPerson]=useState(""),[role,setRole]=useState<UnitRole>("REQUESTER"),[done,setDone]=useState("");
 const load=useCallback(()=>{getUnitDirectory().then(value=>setUnits({state:"ok",value}),e=>setUnits({state:"failed",f:failure(e)}));},[]);
 useEffect(load,[load]);
 const name=(id:string)=>staff.find(id)?.displayName??w.unknown;
 const unitName=(u:UnitDirectoryEntry)=>lang==="fr"?u.fr:u.en;
 // Only people with a sign-in account can be members: the account is what the server checks on a request.
 const people=staff.entries.filter(e=>e.userRef).sort((a,b)=>a.displayName.localeCompare(b.displayName));
 const add=()=>{setDone("");void run(["member",unit,person,role].join("-"),commandId=>addUnitMember(unit,{actorId:person,role,commandId})).then(r=>{
  if(!r)return;const u=units.state==="ok"?units.value.find(x=>x.unitCode===unit):undefined;
  setDone(w.added(name(person),u?unitName(u):unit));setPerson("");load();});};
 return <Card title={w.title} icon={Users} id="request-unit-members">
  <p className={css.line}>{w.lead}</p>
  <ActionProblem f={problem} lang={lang} t={t} onReload={load}/>
  {done&&<p role="status">{done}</p>}
  {units.state==="failed"?<LoadProblem f={units.f} lang={lang} t={t} onRetry={load}/>:units.state==="loading"?<Empty>{t.loading}</Empty>:<>
   <Table caption={w.title} cols={w.cols} rows={units.value.map(u=>({key:u.unitCode,cells:[unitName(u),
    u.members.length?u.members.map(m=>{const notes=[m.role==="HEAD"?w.roles.HEAD:"",m.source==="DEPARTMENT"?w.byRecord:""].filter(Boolean).join(", ");return name(m.actorId)+(notes?" ("+notes+")":"");}).join(", "):w.none]}))}/>
   {staff.phase==="failed"?<p className={css.line} role="status">{w.staffFailed}</p>:<div className={css.fields} style={{marginTop:12}}>
    <label>{w.unit}<select className={css.select} value={unit} onChange={e=>setUnit(e.target.value)}><option value="">{w.choose}</option>{units.value.map(u=><option key={u.unitCode} value={u.unitCode}>{unitName(u)}</option>)}</select></label>
    <label>{w.person}<select className={css.select} value={person} onChange={e=>setPerson(e.target.value)}><option value="">{w.choose}</option>{people.map(p=><option key={p.id} value={p.userRef??""}>{p.displayName}{p.department?" · "+p.department:""}</option>)}</select></label>
    <label>{w.role}<select className={css.select} value={role} onChange={e=>setRole(e.target.value==="HEAD"?"HEAD":"REQUESTER")}><option value="REQUESTER">{w.roles.REQUESTER}</option><option value="HEAD">{w.roles.HEAD}</option></select></label>
    <button type="button" className={cx("button-primary",css.btn)} style={{alignSelf:"end"}} disabled={busy!==null||!unit||!person} onClick={add}><UserPlus aria-hidden="true"/>{w.add}</button>
   </div>}
  </>}
 </Card>;
}
