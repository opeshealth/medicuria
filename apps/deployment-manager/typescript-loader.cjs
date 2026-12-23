/** Build step that turns TypeScript into JavaScript. It does not check types. */
const ts = require("typescript");
module.exports = function(source) {
  return ts.transpileModule(source, {
    fileName: this.resourcePath,
    compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true}
  }).outputText;
};
