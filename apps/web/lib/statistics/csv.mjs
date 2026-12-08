// CSV of the flat statistics table and its reader (the reader exists so a saved file can be checked against the screen).
// Pure functions (tests/statistics_data_layer.test.mjs). Formula-like cells are neutralised exactly as the analytics sheets do.
import {safeCell} from "../analytics/sheet.mjs";
import {csvTable,parseCsvRecords,rowsFromCells,tableCells} from "./table.mjs";

export {parseCsvRecords};

/**
 * @typedef {import("./types").FlatRow} FlatRow
 * @typedef {{title?:string,facility?:string,period?:string,generated?:string,digest?:string,notes?:string[],lang?:string}} StatCsvMeta
 * `lang` is the language of the status and note words of the rows ("en" or "fr"; English when absent).
 */

function quote(value){
 const s=safeCell(value);
 return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
}
/** The lines above the table, one cell each. @param {StatCsvMeta} [meta] @returns {string[]} */
export function metaLines(meta){
 const m=meta??{};
 return [m.title,m.facility,m.period,m.generated,m.digest?"SHA-256 "+m.digest:"",...(m.notes??[])].filter(x=>typeof x==="string"&&x!=="");
}
/**
 * CSV text of flat rows: the meta lines, one empty line, the column names, the rows (status and note in words, never a code). UTF-8 byte order mark so a spreadsheet reads accents, CRLF line ends.
 * @param {FlatRow[]} flatRows @param {StatCsvMeta} [meta] @returns {string}
 */
export function statCsv(flatRows,meta){
 const table=tableCells(flatRows,meta?.lang);
 const lines=[...metaLines(meta).map(x=>[x]),[],table.columns,...table.rows].map(r=>r.map(quote).join(","));
 return "﻿"+lines.join("\r\n")+"\r\n";
}

/**
 * Reads back a file written by statCsv: the meta lines, the column names and the flat rows (the words of a status and a note as their codes again).
 * @param {string} text @returns {{meta:string[][],columns:string[],rows:FlatRow[]}}
 */
export function parseCsv(text){
 const {meta,columns,cells}=csvTable(text);
 return {meta,columns,rows:rowsFromCells(columns,cells)};
}
