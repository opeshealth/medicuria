/** True only for an explicitly synthetic deployment: the analytics BFF may then use the service token exchange instead of the P03 staff runtime. */
const SYNTHETIC_ACK="I-ACKNOWLEDGE-SYNTHETIC-DATA-ONLY-NO-REAL-PATIENTS";
export function syntheticAnalyticsExchange(env){
 return env?.SYNQORIA_ANALYTICS_BFF_MODE==="synthetic-service-exchange"&&env?.SYNQORIA_PROFILE==="test-deployment"&&env?.SYNQORIA_SYNTHETIC_DATA_ACK===SYNTHETIC_ACK;
}
