// Writes the default Medicuria logo and seal files to docs/brand. Every file has a transparent background.
// Run: node tools/generate_brand_assets.mjs   (PNG copies are rendered from these SVG files; see docs/brand/README.md)
import {mkdirSync,writeFileSync} from "node:fs";
import {BRAND,logoSvg,markSvg,sealSvg} from "../apps/web/lib/brand/marks.mjs";
const out=new URL("../docs/brand/",import.meta.url);
mkdirSync(out,{recursive:true});
const files={
 "medicuria-mark.svg":markSvg(),
 "medicuria-mark-navy.svg":markSvg({fill:BRAND.navy}),
 "medicuria-mark-reversed.svg":markSvg({fill:BRAND.white,wave:BRAND.navy}),
 "medicuria-logo.svg":logoSvg(),
 "medicuria-logo-reversed.svg":logoSvg({fill:BRAND.white,wave:BRAND.navy,ink:BRAND.white}),
 "medicuria-logo-ihis.svg":logoSvg({descriptor:true}),
 "medicuria-logo-ihis-reversed.svg":logoSvg({descriptor:true,fill:BRAND.white,wave:BRAND.navy,ink:BRAND.white}),
 "medicuria-seal.svg":sealSvg({color:BRAND.blue}),
 "medicuria-seal-navy.svg":sealSvg({color:BRAND.navy}),
 "medicuria-seal-reversed.svg":sealSvg({color:BRAND.white}),
 "medicuria-seal-douala-cm.svg":sealSvg({color:BRAND.blue,city:"Douala-CM"}),
 "example-hospital-seal.svg":sealSvg({color:BRAND.blue,hospitalName:"Your hospital name",city:"Douala-CM"})
};
for(const [name,svg] of Object.entries(files))writeFileSync(new URL(name,out),svg+"\n");
console.log(Object.keys(files).length+" files written to docs/brand");
