import {writeFile} from "node:fs/promises";
import qrCode from "qrcode-generator";

// The facility operator supplies the UUID already enrolled at this gate.
const [gate,output,...extra]=process.argv.slice(2);
if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(gate??"")||!output||extra.length){
 throw new Error("Usage: node tools/m24_gate_poster.mjs <enrolled gate UUID> <new .html file>");
}
const qr=qrCode(0,"M");
qr.addData("Medicuria:GATE:1:"+gate);
qr.make();
const poster=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Medicuria · Staff gate / Pointage du personnel</title>
<style>@page{size:A4;margin:18mm}body{max-width:170mm;margin:1rem auto;text-align:center;font:20px/1.4 system-ui,sans-serif;color:#172b4d}h1{font-size:1.6em}img{width:min(100%,110mm);height:auto;image-rendering:pixelated}section{break-inside:avoid}@media print{body{margin:auto}}</style>
<main><strong>Medicuria</strong><h1>Staff gate<br><span lang="fr">Pointage du personnel</span></h1>
<img src="${qr.createDataURL(16,64)}" alt="Hospital gate QR code / Code QR du poste de garde">
<section><p>Open attendance in your staff app. Choose check in or check out, then scan this code.</p>
<p>Without a phone, present your staff ID to the gate attendant.</p></section>
<section lang="fr"><p>Ouvrez le pointage dans votre application. Choisissez l’entrée ou la sortie, puis scannez ce code.</p>
<p>Sans téléphone, présentez votre badge au personnel du poste de garde.</p></section></main></html>\n`;
await writeFile(output,poster,{encoding:"utf8",flag:"wx",mode:0o600});
