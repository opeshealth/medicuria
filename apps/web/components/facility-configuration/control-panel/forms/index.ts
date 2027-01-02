// The dialogs of settings that are more than one value. A setting key leads to its form; SettingsRegister opens it.
import type {ComponentType} from "react";
import {StandIns} from "../../../hr/StandIns";
import {AlertJobs} from "./AlertJobs";
import {BackupObjectives} from "./BackupObjectives";
import {BloodRules} from "./BloodRules";
import {DeviceLimits} from "./DeviceLimits";
import {DocumentRetention} from "./DocumentRetention";
import {DocumentTemplates} from "./DocumentTemplates";
import {DoseRules} from "./DoseRules";
import type {FormProps} from "./governed";
import {ImageArchive} from "./ImageArchive";
import {MessageTemplates} from "./MessageTemplates";
import {PayrollRates} from "./PayrollRates";
import {PharmacyLists} from "./PharmacyLists";
import {PharmacyRule} from "./PharmacyRule";
import {PrescribingRules} from "./PrescribingRules";
import {RecordRetention} from "./RecordRetention";
import {RoleProfiles} from "./RoleProfiles";
import {RoleReceivers} from "./RoleReceivers";
import {ShiftTemplates} from "./ShiftTemplates";
import {SigningRules} from "./SigningRules";
import {SpecialtyProgrammes} from "./SpecialtyProgrammes";
import {SuppressionLimits} from "./SuppressionLimits";
import {AllergySafety} from "./AllergySafety";
import {MeasurementLimits,PatientDocumentCodes,TriageLevels} from "./ClinicalPolicies";
import {IdentityDocuments} from "./IdentityDocuments";
import {ReceptionSetting} from "./ReceptionSetting";
import {StaffResources} from "./StaffResources";
import {WardSetup} from "./WardForms";
import {BillingList} from "./BillingList";
import {MaintenanceIntervals} from "./MaintenanceIntervals";
import {PayerRules} from "./PayerRules";
import {PurchaseCodes} from "./PurchaseCodes";
import {ReorderLevels} from "./ReorderLevels";

export const SETTING_FORMS:Record<string,ComponentType<FormProps>>={
 "m08.ruleAndReleasePolicy":PrescribingRules,
 "m09.administration.sites":DoseRules,
 "m09.administrationPolicy":DoseRules,
 "m09.witness.bedsidePin":DoseRules,
 "m12.pacs.dicomwebUrl":ImageArchive,
 "m12.pacs.launchSeconds":ImageArchive,
 "m12.pacs.patientIdIssuer":ImageArchive,
 "m12.pacs.sessionSeconds":ImageArchive,
 "m12.pacs.viewerUrl":ImageArchive,
 "m12.pacs.worklistStationAeTitles":ImageArchive,
 "m12.pacs.worklistUrl":ImageArchive,
 "m12.pacs.worklistZone":ImageArchive,
 "m13.counterSale.expiryHours":PharmacyRule,
 "m13.counterSale.markSecondPerson":PharmacyRule,
 "m13.counterSale.markers":PharmacyRule,
 "m13.counterSale.maxQuantity":PharmacyRule,
 "m13.counterSale.nameRequired":PharmacyRule,
 "m13.counterSale.on":PharmacyRule,
 "m13.counterSale.payFirst":PharmacyRule,
 "m13.counterSale.returnDays":PharmacyRule,
 "m13.counterSale.returnJobs":PharmacyRule,
 "m13.counterSale.returnsOn":PharmacyRule,
 "m13.counterSale.sellers":PharmacyRule,
 "m13.governedConfig":PharmacyLists,
 "m13.counselling.blocksHandover":PharmacyRule,
 "m13.counselling.requiredFor":PharmacyRule,
 "m13.dispensing.medicinesWaitForPayment":PharmacyRule,
 "m13.dispensing.notSuppliedReasons":PharmacyRule,
 "m13.dispensing.partialReasonRequired":PharmacyRule,
 "m13.dispensing.partialReasons":PharmacyRule,
 "m13.dispensing.quarantinePlaces":PharmacyRule,
 "m13.dispensing.recipientNameRequired":PharmacyRule,
 "m13.dispensing.returnDefault":PharmacyRule,
 "m13.dispensing.secondCheckScope":PharmacyRule,
 "m13.dispensing.substitutionSecondPerson":PharmacyRule,
 "m13.dispensing.technicianMayDispense":PharmacyRule,
 "m13.openingStock.approvers":PharmacyRule,
 "m13.openingStock.expiredAllowed":PharmacyRule,
 "m13.openingStock.maxFileKb":PharmacyRule,
 "m13.openingStock.maxRows":PharmacyRule,
 "m13.openingStock.sameLineOnce":PharmacyRule,
 "m13.queue.prescriptionGroupMinutes":PharmacyRule,
 "m13.secondPerson.problemsJobs":PharmacyRule,
 "m13.secondPerson.referenceJobs":PharmacyRule,
 "m13.secondPerson.settingsJobs":PharmacyRule,
 "m13.secondPerson.stockJobs":PharmacyRule,
 "m13.secondPerson.supplierJobs":PharmacyRule,
 "m13.stock.expiryWarningDays":PharmacyRule,
 "m15.compat":BloodRules,
 "m15.screening":BloodRules,
 "m15.storage":BloodRules,
 "m17.packagesAndPathways":SpecialtyProgrammes,
 "m24.directorStandIns":StandIns,
 "m24.payrollRuleSets":PayrollRates,
 "m24.shiftTemplates":ShiftTemplates,
 "m28.suppressionPolicies":SuppressionLimits,
 "m31.dischargeSummaryTitles":SigningRules,
 "m31.documentRules":SigningRules,
 "m31.keyRevocationReasons":SigningRules,
 "m31.operativePrivileges":SigningRules,
 "m31.retentionCatalogue":DocumentRetention,
 "m31.signatureRevocationReasons":SigningRules,
 "m31.templateDefinitions":DocumentTemplates,
 "m32.retentionPolicies":RecordRetention,
 "m33.directorStandIn.decisions":StandIns,
 "m33.directorStandIn.maxDays":StandIns,
 "m33.directorStandIn.namers":StandIns,
 "m33.directorStandIn.secondPerson":StandIns,
 "m33.roleProfiles":RoleProfiles,
 "m36.facilityPolicy":DeviceLimits,
 "m37.doctorAlertJobs":AlertJobs,
 "m37.escalationJobs":AlertJobs,
 "m37.roleEscalationTarget":RoleReceivers,
 "m37.roleRecipients":RoleReceivers,
 "m37.templates":MessageTemplates,
 "m40.backupPolicies":BackupObjectives,
 "m01.reception.pointBlocks":ReceptionSetting,
 "m01.reception.pointFloors":ReceptionSetting,
 "m01.reception.pointDepartments":ReceptionSetting,
 "m01.reception.dayPlan":ReceptionSetting,
 "m01.identityProof.documentTypes":IdentityDocuments,
 "m01.registration.defaultAttributeCodes":PatientDocumentCodes,
 "m02.staffResourceMap":StaffResources,
 "m03.acuityPolicy":TriageLevels,
 "m04.wardFloor":WardSetup,
 "m04.wardWing":WardSetup,
 "m04.wardNumber":WardSetup,
 "m04.wardRoundFrequencyHours":WardSetup,
 "m06.observationPolicy":MeasurementLimits,
 "m07.safetyConfig":AllergySafety,
 "m19.charge-codes":BillingList,
 "m19.clearancePolicy.creditCurrency":BillingList,
 "m19.clearancePolicy.maxCreditMinor":BillingList,
 "m19.currencies":BillingList,
 "m19.ledger-accounts":BillingList,
 "m19.system-accounts":BillingList,
 "m19.tariff-prices":BillingList,
 "m19.tax-rates":BillingList,
 "m19.tender-types":BillingList,
 "m20.payerRules":PayerRules,
 "m21.codeSets":PurchaseCodes,
 "m22.reorderLevels":ReorderLevels,
 "m23.maintenancePolicy":MaintenanceIntervals,
};
