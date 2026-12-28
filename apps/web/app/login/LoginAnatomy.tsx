"use client";
/* The drawn gate's anatomy figure, vital-sign strip and clock (2-doctor.html, GAP7 block, functions g7Make/g7Draw), ported as drawn.
   The figures are the drawing's own images, served from /login. Illustration only: the numbers are decoration, never patient data. */
import {useEffect,useRef,useState} from "react";
import {Clock} from "lucide-react";
import {facilityClockIn} from "../../lib/facility-format";
import {facilityZone} from "../../lib/facility-profile";

type Figure={base:HTMLCanvasElement;floor:number;heart:[number,number]};
const FIGURES:[string,string,string][]=[["adult","Man","Homme"],["woman","Woman","Femme"],["boy","Child (boy)","Enfant (garçon)"],["girl","Child (girl)","Enfant (fille)"]];
/** How long the figure and the numbers move after the page opens. */
const MOVES_MS=5000;
const cache:Record<string,Promise<Figure>>={};

function make(cw:number,ch:number):[HTMLCanvasElement,CanvasRenderingContext2D]{const c=document.createElement("canvas");c.width=cw;c.height=ch;const g=c.getContext("2d",{willReadFrequently:true})!;g.imageSmoothingQuality="high";return[c,g]}

/** Turns one body picture into the points and outline the canvas draws. The result is kept per picture and size, because the work is heavy. */
function makeFigure(k:string,W:number,H:number):Promise<Figure>{
 const key=k+W+"x"+H;
 return cache[key]||(cache[key]=new Promise(done=>{const img=new Image();img.onload=()=>{
  const sc=Math.min(W/img.width,H/img.height),w=img.width*sc,h=img.height*sc,left=(W-w)/2,top=H-h;
  const[,s]=make(W,H);s.drawImage(img,left,top,w,h);const d=s.getImageData(0,0,W,H).data;
  const[,s2]=make(W*2,H*2);s2.filter=`blur(${Math.max(2,W/130)}px)`;s2.drawImage(img,left*2,top*2,w*2,h*2);s2.filter="none";const d2=s2.getImageData(0,0,W*2,H*2).data;
  const WW=W*2,HH=H*2,outMask=new Uint8Array(WW*HH),st:number[]=[];const low=(i:number)=>d2[i*4+3]<=105;
  const push=(i:number)=>{if(!outMask[i]&&low(i)){outMask[i]=1;st.push(i)}};
  for(let x=0;x<WW;x++){push(x);push((HH-1)*WW+x)}for(let y=0;y<HH;y++){push(y*WW);push(y*WW+WW-1)}
  while(st.length){const i=st.pop()!,x=i%WW;if(x>0)push(i-1);if(x<WW-1)push(i+1);if(i>=WW)push(i-WW);if(i<WW*(HH-1))push(i+WW)}
  const In=(x:number,y:number)=>x>=0&&y>=0&&x<WW&&y<HH&&!outMask[y*WW+x];
  const R=Math.max(4,Math.round(W/34)),ring:[number,number][]=[];for(let q=0;q<16;q++)ring.push([Math.round(Math.cos(q*Math.PI/8)*R),Math.round(Math.sin(q*Math.PI/8)*R)]);
  const[ec,eg]=make(W*2,H*2),out=eg.createImageData(W*2,H*2);
  for(let y=0;y<H*2;y++)for(let x=0;x<W*2;x++){if(!In(x,y))continue;if(!ring.some(([a,b])=>!In(x+a,y+b)))out.data[(y*W*2+x)*4+3]=255}
  eg.putImageData(out,0,0);
  const[base,b]=make(W,H);b.drawImage(img,left,top,w,h);
  /* heart position, found as the drawing does */
  const p=Math.max(3.4,W/92),py=p*.866;let hx=0,hy=0,hn=0;
  for(let j=0,y=py;y<H-1;j++,y=py*(j+1))for(let x=p/2+(j%2)*p/2;x<W-1;x+=p){const X=Math.round(x),Y=Math.round(y),q=(Y*W+X)*4;
   if(y>top+h*.17&&y<top+h*.34&&x>W*.42&&x<W*.62&&d[q]>d[q+2]*.9&&d[q]>120){hx+=x;hy+=y;hn++}}
  b.globalCompositeOperation="destination-in";b.filter=`blur(${Math.max(3,W/75)}px)`;b.drawImage(ec,0,0,W,H);b.filter="none";b.globalCompositeOperation="source-over";
  let B=H-1;while(B>0){let n=0;for(let x=0;x<W;x+=2)if(In(x*2,B*2))n++;if(n>2)break;B--}
  b.globalCompositeOperation="destination-out";const fade=b.createLinearGradient(0,B-h*.16,0,B-h*.025);fade.addColorStop(0,"rgba(0,0,0,0)");fade.addColorStop(1,"#000");b.fillStyle=fade;b.fillRect(0,B-h*.16,W,H-B+h*.16+1);b.globalCompositeOperation="source-over";
  done({base,floor:B-h*.08,heart:hn>8?[hx/hn,hy/hn]:[W*.53,top+h*.24]})};img.src=`/login/figure-${k}.webp`}));
}

/** The moving figure of the sign-in page. Decoration only: its heart rate and oxygen numbers are made up and belong to nobody. */
export function LoginAnatomy({locale,labels}:{locale:"en"|"fr";labels:{hr:string;bp:string;temp:string;breath:string;only:string}}){
 const ref=useRef<HTMLCanvasElement>(null);
 const [who,setWho]=useState(0),[hr,setHr]=useState(72),[ox,setOx]=useState(98);
 // Decoration only: it stands still for a person who asked for less motion, and for everyone it stops after five seconds (WCAG 2.2.2).
 useEffect(()=>{if(matchMedia("(prefers-reduced-motion:reduce)").matches)return;const t=setInterval(()=>{setHr(70+Math.round(Math.random()*5));setOx(97+Math.round(Math.random()))},1500),stop=setTimeout(()=>clearInterval(t),MOVES_MS);return()=>{clearInterval(t);clearTimeout(stop)}},[]);
 useEffect(()=>{
  const c=ref.current;if(!c)return;const x=c.getContext("2d")!,calm=matchMedia("(prefers-reduced-motion:reduce)").matches,begun=performance.now();
  let fig:Figure|null=null,shown="",W=0,H=0,i=Math.floor(Math.random()*FIGURES.length),at=performance.now(),raf=0,live=true;setWho(i);
  const frame=(t:number)=>{if(!live)return;const still=calm||t-begun>MOVES_MS;
   if(!still&&t-at>8000){at=t;i=(i+1)%FIGURES.length;setWho(i)}
   const dpr=devicePixelRatio||1,cw=Math.round(c.clientWidth*dpr),ch=Math.round(c.clientHeight*dpr);
   if(cw>20&&ch>20&&(cw!==W||ch!==H)){W=cw;H=ch;c.width=W;c.height=H;shown="";fig=null}
   if(W&&shown!==i+""){shown=i+"";const want=shown;c.style.opacity="0";makeFigure(FIGURES[i][0],W,H).then(f=>{if(want===shown){fig=f;c.style.opacity="1"}})}
   if(fig){const s=still?0:t/1000,beat=Math.pow(Math.max(0,Math.sin(s*6.6)),8)+.5*Math.pow(Math.max(0,Math.sin(s*6.6-1.1)),8);
    x.clearRect(0,0,W,H);x.drawImage(fig.base,0,0);
    if(!still){const[hx,hy]=fig.heart,R=W*.07;if(beat>.05){const k=1+beat*.1;x.save();x.beginPath();x.arc(hx,hy,R,0,7);x.clip();x.globalAlpha=Math.min(1,beat);x.drawImage(fig.base,hx-R,hy-R,R*2,R*2,hx-R*k,hy-R*k,R*2*k,R*2*k);x.restore();
     const o=1-Math.min(1,beat);x.strokeStyle=`rgba(255,120,150,${.5*(1-o)})`;x.lineWidth=dpr*1.5;x.beginPath();x.arc(hx,hy,R*(.9+o),0,7);x.stroke()}}}
   // Not shown (one column, login.module.css): it has no size, so no picture is fetched and the loop rests until the canvas gets one.
   raf=!still||!fig&&W>0?requestAnimationFrame(frame):0};
  /* A resize clears the canvas (phone rotation, a narrow window, reduced motion where the loop has stopped): start the loop again so the figure is redrawn. */
  const kick=()=>{if(live&&!raf)raf=requestAnimationFrame(frame)};
  const seen=typeof ResizeObserver==="function"?new ResizeObserver(kick):null;seen?.observe(c);
  raf=requestAnimationFrame(frame);
  return()=>{live=false;seen?.disconnect();cancelAnimationFrame(raf)};
 },[]);
 const v=(n:string,val:string|number,u:string)=><div><small>{n}</small><b><span>{val}</span><i>{u}</i></b></div>;
 return <div className="ganat" aria-hidden="true">
  <canvas ref={ref} className="gbody"/>
  <div className="gvit">
   {v(labels.hr,hr,"/min")}{v("SpO₂",ox,"%")}{v(labels.bp,"120/80","mmHg")}{v(labels.temp,"36.8","°C")}{v(labels.breath,16,"/min")}
   <em><span>{FIGURES[who][locale==="fr"?2:1]}</span> · {labels.only}</em>
  </div>
 </div>;
}

/** The gate's top-right strip: server state and the clock: the hospital's when its time zone is known, else this device's. */
export function LoginStatus({online,onlineText,offlineText}:{online:boolean;onlineText:string;offlineText:string}){
 const [now,setNow]=useState("");
 useEffect(()=>{const f=()=>setNow(facilityClockIn(Date.now(),facilityZone()));f();const t=setInterval(f,15000);return()=>clearInterval(t)},[]);
 return <div className="gtop">
  <span><i className="dot" data-off={online?undefined:""}/>{online?onlineText:offlineText}</span>
  <span><Clock aria-hidden="true"/><b suppressHydrationWarning>{now}</b></span>
 </div>;
}

