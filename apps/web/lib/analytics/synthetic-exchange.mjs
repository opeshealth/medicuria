/**
 * True when the analytics BFF may use the service token exchange instead of the P03 staff runtime: in hospital mode (MEDICURIA_ANALYTICS_BFF_MODE=
 * service-exchange, with nothing that stops its start), or in an explicitly synthetic deployment.
 */
import {hospitalMode,startRefusals} from "../deployment-mode.mjs";
const SYNTHETIC_ACK="I-ACKNOWLEDGE-SYNTHETIC-DATA-ONLY-NO-REAL-PATIENTS";
export function syntheticAnalyticsExchange(env){
 if(hospitalMode(env))return env.MEDICURIA_ANALYTICS_BFF_MODE==="service-exchange"&&startRefusals(env).length===0;
 return env?.MEDICURIA_ANALYTICS_BFF_MODE==="synthetic-service-exchange"&&env?.MEDICURIA_PROFILE==="test-deployment"&&env?.MEDICURIA_SYNTHETIC_DATA_ACK===SYNTHETIC_ACK;
}
