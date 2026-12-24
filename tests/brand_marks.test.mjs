/**
 * The Medicuria mark, logo and hospital seal: flat, transparent, safe with any hospital name, and the published files equal what the
 * generator draws.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const {BRAND,logoSvg,markSvg,sealSvg,uploadedSealUrl,xml}=await import("../apps/web/lib/brand/marks.mjs");

const noBackground=svg=>{
 // a transparent drawing has no full-size rectangle and no background style
 assert.doesNotMatch(svg,/<rect\b/);assert.doesNotMatch(svg,/background/i);assert.match(svg,/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
};
test("mark, logo and seal are transparent SVG drawings",()=>{
 for(const svg of [markSvg(),logoSvg(),logoSvg({descriptor:true}),sealSvg(),sealSvg({hospitalName:"Synthetic Hospital",city:"Douala-CM"})])noBackground(svg);
 assert.match(logoSvg({descriptor:true}),/aria-label="Medicuria, Integrated Hospital Information System"/);
 // The name is set in Inter, the platform typeface, as outlines (an SVG image cannot load the page's web font); the M mark is unchanged.
 for(const logo of [logoSvg(),logoSvg({descriptor:true})]){assert.doesNotMatch(logo,/<text|Georgia|serif/);assert.match(logo,/M12 32h8\.5l5-13 6\.5 26 6\.5-26 5 13H52/);}
});
test("the default seal is the Medicuria seal with IHIS and no invented place",()=>{
 const seal=sealSvg({color:BRAND.blue});
 assert.match(seal,/>MEDICURIA</);assert.match(seal,/>IHIS</);assert.match(seal,/INTEGRATED HOSPITAL INFORMATION SYSTEM/);
 assert.doesNotMatch(seal,/DOUALA/);assert.doesNotMatch(seal,/VERIFIED|CERTIFIED/,"the seal never claims verification");
});
test("a hospital's name and city are drawn on its seal",()=>{
 const seal=sealSvg({hospitalName:"Synthetic Hospital",city:"Douala-CM"});
 assert.match(seal,/>SYNTHETIC HOSPITAL</);assert.match(seal,/>DOUALA-CM</);assert.match(seal,/MEDICURIA · HOSPITAL RECORD/);
 assert.doesNotMatch(seal,/VERIFIED|CERTIFIED/);
});
test("values are escaped and long names still fit",()=>{
 const seal=sealSvg({hospitalName:'A"><script>alert(1)</script>',city:"<b>",id:'x"y'});
 assert.doesNotMatch(seal,/<script|<b>/);assert.match(seal,/&lt;SCRIPT&gt;/);assert.doesNotMatch(seal,/id="x"y/);
 const long=sealSvg({hospitalName:"Centre Hospitalier Universitaire Synthétique de la Région du Littoral"});
 const size=Number(/font-size="([0-9.]+)" letter-spacing="1.2"/.exec(long)[1]);
 assert.ok(size>=5.6&&size<=9.5,"long names shrink but stay legible: "+size);
 assert.match(long,/>MEDICURIA</);
 assert.equal(xml("a&b"),"a&amp;b");
});
test("only a validated PNG becomes an uploaded seal image",()=>{
 assert.equal(uploadedSealUrl("image/png","iVBORw0KGgo="),"data:image/png;base64,iVBORw0KGgo=");
 assert.equal(uploadedSealUrl("image/jpeg","iVBORw0KGgo="),null);
 assert.equal(uploadedSealUrl("image/svg+xml","PHN2Zz4="),null);
 assert.equal(uploadedSealUrl("image/png",'"><script>'),null);
 assert.equal(uploadedSealUrl(null,null),null);
});
test("the published brand files match the generator and every PNG carries an alpha channel",()=>{
 const dir=new URL("../docs/brand/",import.meta.url);
 const files=readdirSync(dir);
 assert.equal(readFileSync(new URL("medicuria-seal.svg",dir),"utf8").trim(),sealSvg({color:BRAND.blue}));
 assert.equal(readFileSync(new URL("medicuria-mark.svg",dir),"utf8").trim(),markSvg());
 const pngs=files.filter(f=>f.endsWith(".png"));
 assert.ok(pngs.length>=12);
 for(const f of pngs){const b=readFileSync(new URL(f,dir));assert.equal(b[25],6,f+" is RGBA");}
});
