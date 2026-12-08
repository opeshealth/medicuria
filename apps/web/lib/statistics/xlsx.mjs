// A minimal .xlsx writer and reader with no dependency: an OOXML package as a ZIP of STORED (uncompressed) entries.
// Text is written as inline strings, so a cell that starts with = + - @ stays text and is never a formula.
// The reader reads back files written here (stored entries, inline strings), enough to check an export against the screen.
// Pure functions over bytes (tests/statistics_data_layer.test.mjs).

/**
 * @typedef {string|number|null|undefined} XlsxCell
 * @typedef {{name:string,rows:XlsxCell[][],header?:boolean}} XlsxSheet
 * @typedef {{title?:string,created?:string}} XlsxMeta
 */

const TABLE=(()=>{
 const t=new Uint32Array(256);
 for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}
 return t;
})();
/** CRC-32 (IEEE 802.3, as ZIP uses). @param {Uint8Array} bytes @returns {number} */
export function crc32(bytes){
 let c=0xFFFFFFFF;
 for(let i=0;i<bytes.length;i++)c=TABLE[(c^bytes[i])&0xFF]^(c>>>8);
 return (c^0xFFFFFFFF)>>>0;
}

const encoder=new TextEncoder();
/** Characters XML 1.0 cannot hold are dropped; a carriage return is written as a reference so a parser does not turn it into a line feed. */
function xml(value){
 return String(value??"").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g,"").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g,"")
  .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("\r","&#13;");
}
function unxml(value){
 return value.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,(_,e)=>{
  if(e==="amp")return "&";if(e==="lt")return "<";if(e==="gt")return ">";if(e==="quot")return '"';if(e==="apos")return "'";
  return String.fromCodePoint(e[1]==="x"?parseInt(e.slice(2),16):parseInt(e.slice(1),10));
 });
}
/** A1-style column letters, 0 -> A. */
function columnName(index){
 let s="";
 for(let n=index+1;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;
 return s;
}
function columnIndex(letters){
 let n=0;
 for(const ch of letters)n=n*26+(ch.charCodeAt(0)-64);
 return n-1;
}
// A plain decimal that a spreadsheet holds exactly: no leading zeros (a code such as 007 stays text), at most 15 significant digits.
const NUMBER=/^-?(?:0|[1-9]\d{0,14})(?:\.\d{1,10})?$/;
function isNumber(s){return NUMBER.test(s)&&s.replace(/[-.]/g,"").length<=15;}

/** Legal, unique sheet names: at most 31 characters, none of []:*?/\ , no apostrophe at either end, never empty. @param {string[]} names @returns {string[]} */
export function sheetNames(names){
 const used=new Set();
 return names.map((raw,i)=>{
  let base=String(raw??"").replace(/[\[\]:*?\/\\\u0000-\u001f]/g,"").replace(/\s+/g," ").trim().replace(/^'+|'+$/g,"").trim().slice(0,31).trim()||"Sheet "+(i+1);
  let name=base;
  for(let n=2;used.has(name.toLowerCase());n++){const tail=" ("+n+")";name=base.slice(0,31-tail.length).trim()+tail;}
  used.add(name.toLowerCase());
  return name;
 });
}

function sheetXml(sheet){
 const out=['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'];
 (sheet.rows??[]).forEach((row,r)=>{
  const style=sheet.header&&r===0?' s="1"':"";
  let cells="";
  (row??[]).forEach((cell,c)=>{
   if(cell===null||cell===undefined)return;
   const s=typeof cell==="number"?(Number.isFinite(cell)?String(cell):""):String(cell);
   if(s==="")return;
   const ref=columnName(c)+(r+1);
   cells+=isNumber(s)?`<c r="${ref}"${style}><v>${s}</v></c>`:`<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${xml(s)}</t></is></c>`;
  });
  out.push(cells?`<row r="${r+1}">${cells}</row>`:`<row r="${r+1}"/>`);
 });
 out.push("</sheetData></worksheet>");
 return out.join("");
}

function dosStamp(created){
 const d=new Date(created??"");
 if(Number.isNaN(d.getTime())||d.getUTCFullYear()<1980||d.getUTCFullYear()>2107)return {time:0,date:(1<<5)|1};   // 1980-01-01
 return {time:(d.getUTCHours()<<11)|(d.getUTCMinutes()<<5)|(d.getUTCSeconds()>>1),date:((d.getUTCFullYear()-1980)<<9)|((d.getUTCMonth()+1)<<5)|d.getUTCDate()};
}
/** A ZIP of stored entries. @param {{name:string,data:Uint8Array}[]} files @param {{time:number,date:number}} stamp @returns {Uint8Array} */
function zip(files,stamp){
 const parts=[],central=[];
 let offset=0;
 for(const f of files){
  const name=encoder.encode(f.name),crc=crc32(f.data),size=f.data.length;
  const local=new Uint8Array(30+name.length),lv=new DataView(local.buffer);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true);lv.setUint16(8,0,true);
  lv.setUint16(10,stamp.time,true);lv.setUint16(12,stamp.date,true);lv.setUint32(14,crc,true);lv.setUint32(18,size,true);lv.setUint32(22,size,true);
  lv.setUint16(26,name.length,true);lv.setUint16(28,0,true);local.set(name,30);
  const entry=new Uint8Array(46+name.length),cv=new DataView(entry.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(10,0,true);
  cv.setUint16(12,stamp.time,true);cv.setUint16(14,stamp.date,true);cv.setUint32(16,crc,true);cv.setUint32(20,size,true);cv.setUint32(24,size,true);
  cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);entry.set(name,46);
  parts.push(local,f.data);central.push(entry);
  offset+=local.length+size;
 }
 const centralSize=central.reduce((n,e)=>n+e.length,0);
 const end=new Uint8Array(22),ev=new DataView(end.buffer);
 ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
 const out=new Uint8Array(offset+centralSize+22);
 let p=0;
 for(const part of [...parts,...central,end]){out.set(part,p);p+=part.length;}
 return out;
}

/**
 * The bytes of an .xlsx workbook. A cell that is a number, or a plain decimal string such as "12" or "3.50", is a number cell; everything else is text.
 * `header: true` writes the first row of a sheet in bold.
 * @param {{sheets:XlsxSheet[],meta?:XlsxMeta}} book @returns {Uint8Array}
 */
export function xlsxBytes(book){
 const sheets=book?.sheets??[];
 if(!Array.isArray(sheets)||sheets.length<1||sheets.length>200)throw new Error("workbook needs 1 to 200 sheets");
 const names=sheetNames(sheets.map(s=>s.name));
 const meta=book.meta??{};
 const when=new Date(meta.created??"");
 const created=Number.isNaN(when.getTime())?"1980-01-01T00:00:00Z":when.toISOString().replace(/\.\d{3}Z$/,"Z");
 const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
 const main="http://schemas.openxmlformats.org/spreadsheetml/2006/main",rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships",pkg="http://schemas.openxmlformats.org/package/2006";
 const files=[
  {name:"[Content_Types].xml",text:head+`<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`+
   `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`+
   `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`+
   `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`+
   sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")+`</Types>`},
  {name:"_rels/.rels",text:head+`<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/>`+
   `<Relationship Id="rId2" Type="${pkg}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`},
  {name:"docProps/core.xml",text:head+`<cp:coreProperties xmlns:cp="${pkg}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`+
   `<dc:title>${xml(meta.title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created></cp:coreProperties>`},
  {name:"xl/workbook.xml",text:head+`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>`+names.map((n,i)=>`<sheet name="${xml(n)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")+`</sheets></workbook>`},
  {name:"xl/_rels/workbook.xml.rels",text:head+`<Relationships xmlns="${pkg}/relationships">`+sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${rel}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join("")+
   `<Relationship Id="rId${sheets.length+1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`},
  {name:"xl/styles.xml",text:head+`<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>`+
   `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`+
   `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`+
   `<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>`+
   `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`},
  ...sheets.map((s,i)=>({name:`xl/worksheets/sheet${i+1}.xml`,text:sheetXml(s)}))
 ];
 return zip(files.map(f=>({name:f.name,data:encoder.encode(f.text)})),dosStamp(meta.created));
}

/**
 * The entries of a ZIP whose entries are all stored. Refuses anything else, and any entry whose CRC-32 or size does not match.
 * @param {Uint8Array} bytes @returns {{name:string,data:Uint8Array}[]}
 */
export function zipEntries(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<22)throw new Error("not a zip file");
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-22-65535);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break;}
 if(end<0)throw new Error("not a zip file");
 const count=view.getUint16(end+10,true),size=view.getUint32(end+12,true),start=view.getUint32(end+16,true);
 if(start+size>end)throw new Error("damaged zip directory");
 const decoder=new TextDecoder("utf-8",{fatal:true});
 const out=[];
 let p=start;
 for(let i=0;i<count;i++){
  if(p+46>end||view.getUint32(p,true)!==0x02014b50)throw new Error("damaged zip directory");
  const method=view.getUint16(p+10,true),crc=view.getUint32(p+16,true),csize=view.getUint32(p+20,true),usize=view.getUint32(p+24,true);
  const n=view.getUint16(p+28,true),extra=view.getUint16(p+30,true),comment=view.getUint16(p+32,true),local=view.getUint32(p+42,true);
  const name=decoder.decode(bytes.subarray(p+46,p+46+n));
  if(method!==0||csize!==usize)throw new Error("compressed entry: "+name);
  if(local+30>start||view.getUint32(local,true)!==0x04034b50)throw new Error("damaged entry: "+name);
  const from=local+30+view.getUint16(local+26,true)+view.getUint16(local+28,true);
  if(from+usize>start)throw new Error("damaged entry: "+name);
  const data=bytes.subarray(from,from+usize);
  if(crc32(data)!==crc)throw new Error("checksum mismatch: "+name);
  out.push({name,data});
  p+=46+n+extra+comment;
 }
 return out;
}

/**
 * Reads back a workbook written by xlsxBytes: every sheet as rows of strings (an empty cell is the empty string; rows are as wide as the widest row).
 * @param {Uint8Array} bytes @returns {{sheets:{name:string,rows:string[][]}[]}}
 */
export function readXlsx(bytes){
 const decoder=new TextDecoder("utf-8",{fatal:true});
 const files=new Map(zipEntries(bytes).map(e=>[e.name,decoder.decode(e.data)]));
 const workbook=files.get("xl/workbook.xml"),rels=files.get("xl/_rels/workbook.xml.rels");
 if(!workbook||!rels)throw new Error("not a workbook");
 const targets=new Map();
 for(const m of rels.matchAll(/<Relationship\b[^>]*>/g)){
  const id=/\bId="([^"]*)"/.exec(m[0]),target=/\bTarget="([^"]*)"/.exec(m[0]);
  if(id&&target)targets.set(id[1],"xl/"+unxml(target[1]).replace(/^\/xl\//,""));
 }
 const sheets=[];
 for(const m of workbook.matchAll(/<sheet\b[^>]*>/g)){
  const name=/\bname="([^"]*)"/.exec(m[0]),id=/\br:id="([^"]*)"/.exec(m[0]);
  const source=id?files.get(targets.get(id[1])):undefined;
  if(!name||source===undefined)throw new Error("sheet without content");
  const rows=[];
  let width=0;
  for(const r of source.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)){
   const at=/\br="(\d+)"/.exec(r[1]);
   const index=at?Number(at[1])-1:rows.length;
   while(rows.length<=index)rows.push([]);
   for(const c of (r[2]??"").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
    const ref=/\br="([A-Z]+)\d+"/.exec(c[1]);
    const col=ref?columnIndex(ref[1]):rows[index].length;
    const body=c[2]??"";
    const texts=[...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(t=>t[1]).join("");
    const value=/<v>([\s\S]*?)<\/v>/.exec(body);
    const cell=/\bt="inlineStr"/.test(c[1])?unxml(texts):value?unxml(value[1]):"";
    while(rows[index].length<col)rows[index].push("");
    rows[index][col]=cell;
    width=Math.max(width,col+1);
   }
  }
  for(const row of rows)while(row.length<width)row.push("");
  sheets.push({name:unxml(name[1]),rows});
 }
 return {sheets};
}
