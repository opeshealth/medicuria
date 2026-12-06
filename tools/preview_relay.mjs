// Local viewing relay for the synthetic demo only: http://localhost:3999 -> https://medicuria.hospital:13443.
// The Claude browser pane blocks /_next/static on the demo host, so pages render unstyled without it.
// Listens on this computer only. TLS is checked against the demo certificate authority.
import fs from "node:fs";import http from "node:http";import https from "node:https";import os from "node:os";import path from "node:path";
const T="medicuria.hospital",TP=13443,PUB=`https://${T}:${TP}`,LOC="http://localhost:3999";
const caFile=process.env.MEDICURIA_DEMO_CA||path.join(os.homedir(),"Medicuria-demo-ca.crt");
const agent=new https.Agent({ca:fs.readFileSync(caFile),keepAlive:true});
http.createServer((req,res)=>{
 const h={...req.headers,host:`${T}:${TP}`};
 for(const k of ["origin","referer"])if(h[k])h[k]=h[k].replace(LOC,PUB);
 const up=https.request({host:"127.0.0.1",servername:T,port:TP,method:req.method,path:req.url,headers:h,agent},r=>{
  const o={...r.headers};
  if(o.location)o.location=o.location.replace(PUB,LOC);
  delete o["strict-transport-security"];
  if(o["content-security-policy"])o["content-security-policy"]=o["content-security-policy"].replaceAll(PUB,`${PUB} ${LOC}`).replace(/upgrade-insecure-requests;?/g,"");
  res.writeHead(r.statusCode,o);r.pipe(res);});
 up.on("error",e=>{res.writeHead(502);res.end(String(e.code||"relay error"));});req.pipe(up);
}).listen(3999,"127.0.0.1",()=>console.log("relay ready on "+LOC));
