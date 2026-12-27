// SYNTHETIC DEMO ONLY. The real job title and department of each demo person, used by seed-demo-roster.mjs. Without it every person was
// "Clinical staff / Clinical services", the cashier and the storekeeper included, and a list of clinicians could not be told from a list of everybody.
const D = {
  MED: "Medicine", EMERG: "Emergency", SURG: "Surgery and theatre", WARDS: "Nursing and wards", MATERNITY: "Maternity", GYNAE: "Gynaecology and obstetrics", PAED: "Paediatrics", CARDIO: "Cardiology", DERMA: "Dermatology", RHEUM: "Rheumatology", DENTAL: "Dental care", CLEANING: "Cleaning and hygiene", PHARM: "Pharmacy", LAB: "Laboratory", IMAGING: "Imaging",
  NUTRITION: "Nutrition and kitchen", RECEPTION: "Reception", FINANCE: "Finance and billing", HR: "Human resources", STORES: "Stores and procurement", TECH: "Biomedical and facilities",
  IT: "Information technology", TRANSPORT: "Transport and security", RECORDS: "Medical records", MORTUARY: "Mortuary", ADMIN: "Administration",
};
// persona: [job title, department code]
const JOBS = {
  clinician: ["Doctor", "MED"], wardnurse: ["Ward nurse", "WARDS"], triagenurse: ["Triage nurse", "EMERG"], wardmanager: ["Ward manager", "WARDS"], pharmacist: ["Pharmacist", "PHARM"],
  labtech: ["Laboratory technician", "LAB"], labverifier: ["Laboratory scientist", "LAB"], imagingtech: ["Radiographer", "IMAGING"], imagingreporter: ["Radiologist", "IMAGING"],
  registrar: ["Receptionist", "RECEPTION"], marnurse: ["Nurse", "WARDS"], marwitness: ["Nurse", "WARDS"], medauthorizer: ["Doctor", "MED"], prescriber: ["Doctor", "MED"],
  nursechecker: ["Nurse", "WARDS"], nurseplanner: ["Nurse", "WARDS"], admissionapprover: ["Ward manager", "WARDS"], wardclerk: ["Ward clerk", "WARDS"], pharmtech: ["Pharmacy technician", "PHARM"],
  dietitian: ["Dietitian", "NUTRITION"],
  jobanaesthetist: ["Anaesthetist", "SURG"], jobbillingandinsuranceofficer: ["Billing officer", "FINANCE"], jobbiomedicalandfacilitiestechnician: ["Biomedical and facilities technician", "TECH"],
  jobbloodbankscientist: ["Blood bank scientist", "LAB"], jobcashier: ["Cashier", "FINANCE"], jobdietitian: ["Dietitian", "NUTRITION"], jobdoctor: ["Doctor", "MED"], jobdoctor2: ["Doctor", "MED"],
  jobdriverambulancecrew: ["Driver / ambulance crew", "TRANSPORT"], jobfinancemanager: ["Finance manager", "FINANCE"], jobgateattendant: ["Gate attendant", "TRANSPORT"], jobhrofficer: ["HR officer", "HR"],
  jobhospitaldirector: ["Hospital director", "ADMIN"], jobitadministrator: ["IT administrator", "IT"], jobkitchenstaff: ["Kitchen staff", "NUTRITION"], joblaboratorymanager: ["Laboratory manager", "LAB"],
  joblaboratoryscientist: ["Laboratory scientist", "LAB"], joblaboratoryscientist2: ["Laboratory scientist", "LAB"], jobmedicaldirector: ["Medical director", "ADMIN"],
  jobmedicalrecordsofficer: ["Medical records officer", "RECORDS"], jobmortuaryattendant: ["Mortuary attendant", "MORTUARY"], jobnurse: ["Nurse", "WARDS"], jobnurse2: ["Nurse", "WARDS"],
  jobpayrollofficer: ["Payroll officer", "HR"], jobpharmacist: ["Pharmacist", "PHARM"], jobpharmacist2: ["Pharmacist", "PHARM"], jobpharmacytechnician: ["Pharmacy technician", "PHARM"],
  jobprivacyandauditofficer: ["Privacy and audit officer", "ADMIN"], jobprocurementofficer: ["Procurement officer", "STORES"], jobradiographer: ["Radiographer", "IMAGING"],
  jobradiologist: ["Radiologist", "IMAGING"], jobradiologist2: ["Radiologist", "IMAGING"], jobreceptionist: ["Receptionist", "RECEPTION"], jobspecialistdoctor: ["Specialist doctor", "MED"],
  jobstatistician: ["Statistician", "RECORDS"], jobstorekeeper: ["Storekeeper", "STORES"], jobsurgeon: ["Surgeon", "SURG"], jobtheatrenurse: ["Theatre nurse", "SURG"],
  jobtransportofficer: ["Transport officer", "TRANSPORT"], jobtriagenurse: ["Triage nurse", "EMERG"], jobwardmanager: ["Ward manager", "WARDS"],
  jobinsuranceofficer: ["Insurance officer", "FINANCE"], jobinsuranceofficer2: ["Insurance officer", "FINANCE"], midwife: ["Midwife", "MATERNITY"], recoverynurse: ["Recovery nurse", "SURG"],
  sterilisationtech: ["Sterilisation technician", "SURG"],
  // The demo sign-ins for hospital titles (init/demo-titles.catalog).
  titleantenatalmidwife: ["Midwife", "MATERNITY"], titlegynaecologist: ["Gynaecologist", "GYNAE"], titlepaediatrician: ["Paediatrician", "PAED"], titlecardiologist: ["Cardiologist", "CARDIO"],
  titledermatologist: ["Dermatologist", "DERMA"], titlerheumatologist: ["Rheumatologist", "RHEUM"], titledentist: ["Dentist", "DENTAL"], titlegeneralpractitioner: ["General practitioner", "MED"],
  titleemergencydoctor: ["Emergency doctor", "EMERG"], titlestudentdoctor: ["Student doctor", "MED"], titlesurfacetechnician: ["Surface technician", "CLEANING"], titlecustomerservice: ["Customer service", "RECEPTION"],
};
/** Department and position (codes: capital letters, digits and hyphens, at most 32) of a persona; null for one the table does not know. */
export function jobOf(persona) {
  const j = Object.hasOwn(JOBS, persona) ? JOBS[persona] : null;
  if (!j) return null;
  const [title, dept] = j;
  return {dept: {code: "DEMO-" + dept, name: D[dept]}, position: {code: ("DEMO-" + title.toUpperCase().replace(/[^A-Z0-9]+/g, "-")).slice(0, 32), title}};
}
