/** The groups an announcement can be addressed to, in words. The hospital's own list comes from the service; these name the groups every hospital has. */
export const ANNOUNCEMENT_GROUPS:Readonly<Record<string,[string,string]>>={ALL_STAFF:["All staff","Tout le personnel"],OPD:["Outpatients","Consultations externes"],ED:["Emergency","Urgences"],
 WRD:["Wards","Hospitalisation"],THR:["Theatre","Bloc opératoire"],MAT:["Maternity","Maternité"],LAB:["Laboratory","Laboratoire"],IMG:["Imaging","Imagerie"],
 PHA:["Pharmacy","Pharmacie"]};
