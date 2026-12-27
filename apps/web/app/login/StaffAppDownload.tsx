import qrcode from "qrcode-generator";
import {Download} from "lucide-react";
import {staffAppAddress} from "../../lib/staff-app-download.mjs";
import styles from "./login.module.css";

/**
 * The staff app on the sign-in page: scan the code with the phone, or press Download on the phone itself. The code is drawn here on the
 * server, so no outside service learns who opens this page. Nothing is shown when the hospital has switched the offer off.
 */
export function StaffAppDownload({settings,words}:{/** What the hospital saved, over what the server was installed with. */settings:Record<string,string|undefined>;words:{title:string;scan:string;tap:string;button:string;code:string}}){
 const address=staffAppAddress(settings);
 if(!address)return null;
 const qr=qrcode(0,"M");qr.addData(address);qr.make();
 const n=qr.getModuleCount();let d="";
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))d+=`M${x+4} ${y+4}h1v1h-1z`;
 return <div className={styles.app} role="group" aria-labelledby="staff-app" data-login-app>
  <svg className={styles.appCode} viewBox={`0 0 ${n+8} ${n+8}`} shapeRendering="crispEdges" role="img" aria-label={words.code}><path d={d}/></svg>
  <div className={styles.appWords}>
   <b id="staff-app">{words.title}</b>
   <p className={styles.appScan}>{words.scan}</p>
   <p className={styles.appTap}>{words.tap}</p>
   <a className={styles.appButton} href={address} rel="noreferrer" data-login-app-download><Download aria-hidden="true"/>{words.button}</a>
  </div>
 </div>;
}
