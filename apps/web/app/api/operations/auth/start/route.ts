import {operationsSignInError} from "../../../../../lib/auth-navigation-error.mjs";
import {opsBeginLogin} from "../../../../../lib/operations-auth";

export async function GET(request:Request){
 try{return await opsBeginLogin();}
 catch{return operationsSignInError(request,503,"operations_identity_unavailable");}
}
