"use client";
/** Reads a QR code with the camera. The picture stays in the browser; only the text read is handed on. */
import {useEffect,useRef} from "react";
import jsQR from "jsqr";
import styles from "./gate.module.css";

export function QrCamera({label,onRead,onError}:{label:string;onRead:(value:string)=>void;onError:()=>void}){
 const video=useRef<HTMLVideoElement>(null);
 const events=useRef({onRead,onError});
 useEffect(()=>{events.current={onRead,onError};},[onRead,onError]);
 useEffect(()=>{
  let closed=false,stream:MediaStream|undefined,timer:number|undefined;
  const preview=video.current!;
  const canvas=document.createElement("canvas");
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  function stop(){
   closed=true;
   clearTimeout(timer);
   stream?.getTracks().forEach(track=>track.stop());
   preview.srcObject=null;
  }
  function unavailable(){if(!closed){stop();events.current.onError();}}
  function frame(){
   if(closed)return;
   try{
    if(preview.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA&&preview.videoWidth&&ctx){
     const scale=Math.min(1,720/Math.max(preview.videoWidth,preview.videoHeight));
     canvas.width=Math.max(1,Math.round(preview.videoWidth*scale));
     canvas.height=Math.max(1,Math.round(preview.videoHeight*scale));
     ctx.drawImage(preview,0,0,canvas.width,canvas.height);
     const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
     const code=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:"dontInvert"});
     if(code){stop();events.current.onRead(code.data);return;}
    }
    timer=window.setTimeout(frame,170);
   }catch{unavailable();}
  }
  async function start(){
   try{
    if(!ctx||!navigator.mediaDevices||document.hidden)throw Error();
    const acquired=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"}}});
    if(closed){acquired.getTracks().forEach(track=>track.stop());return;}
    stream=acquired;
    for(const track of stream.getVideoTracks())track.addEventListener("ended",unavailable,{once:true});
    preview.srcObject=stream;
    await preview.play();
    frame();
   }catch{unavailable();}
  }
  function hidden(){if(document.hidden)unavailable();}
  document.addEventListener("visibilitychange",hidden);
  void start();
  return ()=>{stop();document.removeEventListener("visibilitychange",hidden);};
 },[]);
 return <video ref={video} aria-label={label} className={styles.gatePreview} muted playsInline autoPlay/>;
}
