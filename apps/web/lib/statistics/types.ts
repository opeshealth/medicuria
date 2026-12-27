// Types of the statistics contract (docs/statistics/STATISTICS_CONTRACT.md) and of the flat row every table, export and printout is built from.
import type {StatArea,StatService,ReportingArea} from "./areas.mjs";
export type {StatArea,StatService,ReportingArea};

export type Lang="en"|"fr";
export type StatUnit="COUNT"|"PERCENT"|"RATIO"|"DAYS"|"HOURS"|"MINUTES"|"AMOUNT"|"QUANTITY";
export type StatCounts="PEOPLE"|"VISITS"|"EVENTS"|"ITEMS"|"BED_DAYS"|"MONEY"|"STOCK";
/** What a service says about one figure. */
export type Status="OBSERVED"|"MISSING"|"NOT_APPLICABLE"|"UNDEFINED";
/** A flat row also carries the indicators a service cannot produce. */
export type FlatStatus=Status|"NOT_CAPTURED";
export type NotCapturedReason="NO_SOURCE_FIELD"|"RESTRICTED_SOURCE"|"MODULE_DISABLED"|"NEEDS_HOSPITAL_DEFINITION";
export type BreakdownKey="service"|"ward"|"clinic"|"ageBand"|"sex"|"outcome"|"category"|"code"|"codeSystem"|"modality"|"priority"|"product"|"unit"|"currency"|"payer"|"facility"|"status"|"date"|"rank";
export type Breakdown=Partial<Record<BreakdownKey,string>>;

export type StatIndicator={key:string;en:string;fr:string;unit:StatUnit;counts:StatCounts};
/** value, numerator and denominator are decimal strings, never floats. */
export type StatRow={indicator:string;breakdown:Breakdown;value:string|null;numerator:string|null;denominator:string|null;status:Status;
 /** Set by lib/statistics/paper.mjs, never by a service: a total entered from a paper register (and whether a second person reviewed it),
  *  and a facility total that lacks `notSubmitted` wards whose paper totals have not been entered. */
 source?:"PAPER_REGISTER";reviewed?:boolean;partial?:boolean;notSubmitted?:number};
/** A ward on a paper register whose total for an indicator and period has not been entered. */
export type Outstanding={area:StatArea;indicatorKey:string;indicatorLabel:{en:string;fr:string};ward:string};
export type NotCaptured={key:string;en:string;fr:string;reason:NotCapturedReason};
export type QualityEntry={key:string;en:string;fr:string;count:number};
export type StatResponse={
 area:StatArea;from:string;to:string;zone:string;cutoff:string;
 indicators:StatIndicator[];rows:StatRow[];notCaptured:NotCaptured[];quality:QualityEntry[];
 /** The inpatient area only: how the patients were counted, as the hospital set it (lib/statistics/census-method.mjs). */
 censusMethod?:string;
};

/**
 * One row per facility, period, area, indicator and breakdown. Every field is text; an absent figure is the empty string, never "0".
 * `breakdown` is the stable text (`ward=MED; sex=female`, empty for the total) and `dims` the same breakdown by key.
 * `note` carries the reason of a NOT_CAPTURED row, and for a figure a code read with noteLabel: PAPER_REGISTER, PAPER_REGISTER_UNREVIEWED or PARTIAL_WARDS:<n>.
 */
export type FlatRow={
 facility:string;periodStart:string;periodEnd:string;cutoff:string;area:string;indicatorKey:string;indicator:string;
 breakdown:string;dims:Record<string,string>;
 value:string;numerator:string;denominator:string;unit:StatUnit|"";counts:StatCounts|"";status:FlatStatus;note:string;
};
/** The flat rows as a header and text cells: what the CSV and the XLSX hold. Breakdown columns are named `breakdown.<key>`. */
export type FlatTable={columns:string[];rows:string[][]};
export type Difference={area:string;indicatorKey:string;breakdown:string;periodStart:string;periodEnd:string;facility:string;field:string;a:string;b:string};
export type Agreement={equal:boolean;differences:Difference[]};

export type Bilingual={en:string;fr:string};
export type RmaSource={area:StatArea;indicator:string;breakdown?:Breakdown};
export type RmaTemplate={
 key:string;version:string;title:Bilingual;official:boolean;note:Bilingual;
 facilityFields:{id:string;label:Bilingual}[];
 sections:{id:string;title:Bilingual;rows:{id:string;label:Bilingual;source:RmaSource|null;columns?:{id:string;label:Bilingual;breakdown:Breakdown}[]}[]}[];
 signatures:{role:Bilingual}[];
};
/** `value` is what is printed (a figure or a status label, never a zero for an absent figure); `raw` the decimal string or "". */
export type RmaCell={columnId:string;label:string;value:string;raw:string;status:FlatStatus};
export type RmaDocument={
 key:string;version:string;title:string;official:boolean;note:string;
 facilityFields:{id:string;label:string}[];
 sections:{id:string;title:string;rows:{id:string;label:string;cells:RmaCell[]}[]}[];
 signatures:{role:string}[];
 missing:string[];digest:string;
};
