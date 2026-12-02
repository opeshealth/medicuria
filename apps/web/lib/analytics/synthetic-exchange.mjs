/** True only for an explicitly synthetic deployment: the analytics BFF may then use the service token exchange instead of the P03 staff runtime. */
const SYNTHETIC_ACK="I-ACKNOWLEDGE-SYNTHETIC-DATA-ONLY-NO-REAL-PATIENTS";
export function syntheticAnalyticsExchange(env){
 return env?.MEDICURIA_ANALYTICS_BFF_MODE==="synthetic-service-exchange"&&env?.MEDICURIA_PROFILE==="test-deployment"&&env?.MEDICURIA_SYNTHETIC_DATA_ACK===SYNTHETIC_ACK;
}
