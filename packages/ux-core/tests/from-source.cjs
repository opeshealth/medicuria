/** The package as the apps use it: read from src and translated in memory, so the tests need no generated folder. */
const Module=require('node:module'),{readFileSync}=require('node:fs'),path=require('node:path'),ts=require('typescript');
const source=path.resolve(__dirname,'../src')+path.sep,usual=Module._extensions['.ts'];
Module._extensions['.ts']=(module,file)=>{
 if(!file.startsWith(source))return usual?usual(module,file):Module._extensions['.js'](module,file);
 const {outputText}=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 module._compile(outputText,file,'commonjs');
};
module.exports=require('../src/index.ts');
