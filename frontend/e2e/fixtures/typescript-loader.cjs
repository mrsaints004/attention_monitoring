/* eslint-disable @typescript-eslint/no-require-imports -- Webpack loader for browser regression fixtures. */
const ts=require('typescript');
module.exports=function(source){return ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX},fileName:this.resourcePath}).outputText;};
