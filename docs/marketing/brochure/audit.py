"""Audits the brochure pages in Chrome: contrast, font sizes, overflow, clipping. Run: python audit.py"""
import json, os, re, subprocess, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); PAGES = os.path.join(HERE, "pages")
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
JS = r"""
window.addEventListener('load',function(){
function parse(c){var m=c.match(/rgba?\(([^)]+)\)/);if(!m)return null;var p=m[1].split(',').map(parseFloat);return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1}}
function lum(c){function f(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b)}
function bg(el){while(el){var c=parse(getComputedStyle(el).backgroundColor);if(c&&c.a>0.5)return c;el=el.parentElement}return {r:255,g:255,b:255,a:1}}
var out=[];var pages=document.querySelectorAll('.page');
document.querySelectorAll('body *').forEach(function(el){
  if(['SCRIPT','STYLE','svg','path','circle','rect','line','polyline','polygon','g','IMG'].indexOf(el.tagName)>=0)return;
  var own=Array.prototype.filter.call(el.childNodes,function(n){return n.nodeType==3&&n.textContent.trim()}).map(function(n){return n.textContent.trim()}).join(' ');
  if(!own)return;
  var cs=getComputedStyle(el);var fg=parse(cs.color);var b=bg(el);var l1=lum(fg),l2=lum(b);var ratio=(Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
  var pt=parseFloat(cs.fontSize)*0.75;var big=pt>=18||(pt>=14&&parseInt(cs.fontWeight)>=700);
  var page=el.closest('.page');var pr=page?page.getBoundingClientRect():null;var r=el.getBoundingClientRect();
  var issues=[];
  if(ratio<(big?3:4.5))issues.push('contrast '+ratio.toFixed(2));
  if(pt<8)issues.push('size '+pt.toFixed(1)+'pt');
  if(pr&&(r.right>pr.right-20||r.left<pr.left+20||r.bottom>pr.bottom-4))issues.push('near/over page edge');
  if(el.scrollWidth>el.clientWidth+2&&cs.overflow!=='visible')issues.push('clipped');
  if(issues.length)out.push({t:own.slice(0,50),pt:+pt.toFixed(1),fg:cs.color,bg:'rgb('+b.r+','+b.g+','+b.b+')',issues:issues});
});
pages.forEach(function(p,i){var kids=p.querySelectorAll('*');var maxB=0;kids.forEach(function(k){var rr=k.getBoundingClientRect();if(rr.height>0&&k.closest('.folio')==null)maxB=Math.max(maxB,rr.bottom)});var pr=p.getBoundingClientRect();out.push({pageFill:i,usedMM:+((maxB-pr.top)/3.7795).toFixed(0),of:297})});
var e=document.createElement('pre');e.id='aud';e.textContent=JSON.stringify(out);document.body.appendChild(e)})
"""
for p in ["p01-02","p03-04","p05-06","p07-08-modules","p09-10-extra","p07-08"]:
  for l in ("en","fr"):
    src=open(os.path.join(PAGES,p,"index.%s.html"%l),encoding="utf-8").read()
    base="file:///"+os.path.abspath(os.path.join(PAGES,p)).replace("\\","/")+"/"
    tmp=os.path.join(tempfile.gettempdir(),"aud_%s_%s.html"%(p,l))
    open(tmp,"w",encoding="utf-8").write(src.replace("<head>",'<head><base href="%s">'%base,1).replace("</body>","<script>"+JS+"</script></body>"))
    dom=subprocess.run([CHROME,"--headless=new","--disable-gpu","--window-size=900,2600","--virtual-time-budget=4000","--dump-dom","file:///"+tmp.replace("\\","/")],capture_output=True,text=True,encoding="utf-8").stdout
    m=re.search(r'<pre id="aud">(.*?)</pre>',dom,re.S)
    if not m: print(p,l,"NO RESULT"); continue
    import html
    data=json.loads(html.unescape(m.group(1)))
    iss=[d for d in data if "issues" in d]; fills=[d for d in data if "pageFill" in d]
    print("==",p,l,"issues:",len(iss),"| content bottom (mm):",[f["usedMM"] for f in fills])
    for d in iss[:14]: print("   ",d["issues"],d["pt"],"pt",d["fg"],"on",d["bg"],"|",d["t"])
