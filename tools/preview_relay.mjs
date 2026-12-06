// Local viewing relay for the synthetic demo only: http://localhost:3999 -> https://medicuria.hospital:13443.
// The Claude browser pane blocks /_next/static on the demo host, so pages render unstyled without it.
// Listens on this computer only. TLS is checked against the demo certificate authority.
import fs from "node:fs";import http from "node:http";import https from "node:https";import os from "node:os";import path from "node:path";
const T="medicuria.hospital",TP=13443,PUB=`https://${T}:${TP}`,LOC=`http://localhost:${process.env.PORT||3999}`,ISSUER="https://oidc-synthetic.test";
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
  const send=()=>{res.writeHead(r.statusCode,o);r.pipe(res);};
  // Demo sign-in: follow the synthetic issuer here, so the callback returns to this relay, where the sign-in cookie lives.
  if(!String(o.location||"").startsWith(ISSUER+"/authorize"))return send();
  const u=new URL(o.location);
  https.get({host:"127.0.0.1",servername:u.hostname,port:443,path:u.pathname+u.search,headers:{host:u.hostname},ca:agent.options.ca},a=>{
   a.resume();if(a.headers.location)o.location=a.headers.location.replace(PUB,LOC);send();}).on("error",send);});
 up.on("error",e=>{res.writeHead(502);res.end(String(e.code||"relay error"));});req.pipe(up);
}).listen(Number(process.env.PORT||3999),"127.0.0.1",()=>console.log("relay ready on "+LOC));
