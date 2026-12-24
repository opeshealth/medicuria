/**
 * next/dynamic for tests that render once on the server (renderToStaticMarkup): the lazily loaded component is loaded at its first render, so the
 * markup is the one a person sees after the page's own code has arrived. A component marked ssr:false renders its loading state, as on the server.
 * React is the test's own React; load is the test's loader for the file that asked, given the import path exactly as it is written there.
 */
export function dynamicSync(React,load){
 const dynamic=(loader,options)=>{
  // The transpiled loader reads: Promise.resolve().then(()=>__importStar(require("./Name"))).then(m=>m.Name)
  const source=loader.toString(),file=/\brequire\("([^"]+)"\)/.exec(source)?.[1],name=/\.then\(\(?(\w+)\)?\s*=>\s*\1\.(\w+)\)\s*$/.exec(source)?.[2]??"default";
  if(!file)throw new Error("next/dynamic loader not understood by the test: "+source);
  let component=null;
  return function Dynamic(props){
   if(options?.ssr===false)return options.loading?options.loading({}):null;
   component??=load(file)[name];
   if(!component)throw new Error(file+" has no export "+name);
   return React.createElement(component,props);
  };
 };
 return {__esModule:true,default:dynamic};
}
