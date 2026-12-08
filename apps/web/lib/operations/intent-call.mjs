import {uuidV4} from "../uuid.ts";
// One command id per user intent (SY-06). A POST whose body carries `commandId` is sent with the id of its intent — the path plus the
// body without commandId — so a retry after a lost or failed answer repeats the same command and the service answers once. The id is
// dropped after a success: sending the same content again later is a new intent with a new id.
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==="object"
 ?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
export function intentKey(path,body){
 const {commandId:_ignored,...rest}=body??{};
 return path+"|"+JSON.stringify(stable(rest));
}
export function intentCall(call,store,mint=()=>uuidV4()){
 return async(path,init)=>{
  const body=init?.body;
  if(!body||typeof body!=="object"||Array.isArray(body)||!Object.hasOwn(body,"commandId"))return call(path,init);
  const intent=intentKey(path,body);
  let id=store.get(intent);
  if(!id){id=mint();store.set(intent,id);}
  const result=await call(path,{...init,body:{...body,commandId:id}});
  store.delete(intent);
  return result;
 };
}
