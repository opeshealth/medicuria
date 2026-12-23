/** Work orders for equipment. */
import {SupportClinicsScreen} from "../../../../components/support-clinics/SupportClinicsScreen";
import {registerTitle} from "../../../../lib/app-shell/drawn-title";
import {SPEC_18} from "../../../../components/support-clinics/spec-18";
import {SLUGS_18} from "../../../../components/support-clinics/routes";
export const generateMetadata=registerTitle(SPEC_18,SLUGS_18,["Equipment","Équipements"],"work-orders");

export const dynamic="force-dynamic";
export default function WorkOrders(){return <SupportClinicsScreen screen="work-orders"/>;}