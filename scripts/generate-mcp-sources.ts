import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { posix as path } from 'node:path';
import ts from 'typescript';
import { GODUI_CATALOG } from '../src/data/goduiCatalog';

const allow = /^(?:src\/(?:components\/(?:godui|ui)\/|types\/|lib\/|data\/|hooks\/|engine\/|store\/)|src\/(?:types\.ts|index\.css)$)[\w./@-]*$/;
const fileOk = (p: string) => allow.test(p) && !p.split('/').includes('..') && /\.(tsx?|jsx?|css|json|glsl|wgsl)$/.test(p) && existsSync(p) && statSync(p).isFile();
const codeFile = (p: string) => ts.createSourceFile(p, readFileSync(p, 'utf8'), ts.ScriptTarget.Latest, true);
const resolveLocal = (p: string, module: string) => {
  const paths = module.startsWith('.') ? [path.join(path.dirname(p),module)]
    : module.startsWith('@/') ? [module.slice(2), 'src/'+module.slice(2)] : [];
  return paths.flatMap(name => [name, ...['.ts','.tsx','.js','.jsx','.css','.json'].map(ext=>name+ext), ...['/index.ts','/index.tsx'].map(ext=>name+ext)]).find(fileOk);
};
const prop = (n: ts.Node | undefined) => n && ts.isStringLiteralLike(n) ? n.text : undefined;
const packageName = (module: string) => module.startsWith('@') ? module.split('/').slice(0,2).join('/') : module.split('/')[0];

function moduleSpecs(root: ts.Node) {
  const out = new Set<string>();
  function visit(n: ts.Node) {
    let module: string | undefined;
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) module=prop(n.moduleSpecifier);
    else if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument)) module=prop(n.argument.literal);
    else if (ts.isCallExpression(n) && n.expression.kind===ts.SyntaxKind.ImportKeyword) module=prop(n.arguments[0]);
    if(module)out.add(module);
    ts.forEachChild(n,visit);
  }
  visit(root);return [...out];
}
const rendererPath='src/components/builder/ComponentRenderer.tsx';
const renderer=codeFile(rendererPath);
const imports=new Map<string,string>();
for(const node of renderer.statements) {
  if(ts.isImportDeclaration(node)&&node.importClause) {
    const module=prop(node.moduleSpecifier);
    if(!module)continue;
    if(node.importClause.name)imports.set(node.importClause.name.text,module);
    const names=node.importClause.namedBindings;
    if(names&&ts.isNamedImports(names))for(const el of names.elements)imports.set(el.name.text,module);
  }
  if(ts.isVariableStatement(node))for(const d of node.declarationList.declarations) {
    if(!ts.isIdentifier(d.name)||!d.initializer)continue;
    const lazy=moduleSpecs(d.initializer).filter(m=>m.includes('/godui/'));
    if(lazy.length===1)imports.set(d.name.text,lazy[0]);
  }
}
const renderEntries=new Map<string,string[]>();
function cases(root: ts.Node) {
  if(ts.isCaseBlock(root)){
    const pending:string[]=[];
    for(const clause of root.clauses){
      if(!ts.isCaseClause(clause))continue;
      const name=prop(clause.expression);if(name)pending.push(name);
      if(!clause.statements.length)continue;
      const names=new Set<string>();
      function visit(n:ts.Node){
        if(ts.isJsxSelfClosingElement(n)||ts.isJsxOpeningElement(n)) {
          const id=n.tagName.getText(renderer);
          const module=imports.get(id);
          if(module?.includes('/godui/')){const path=resolveLocal(rendererPath,module);if(path)names.add(path);}
        }
        ts.forEachChild(n,visit);
      }
      visit(clause);
      for(const id of pending.splice(0))if(names.size)renderEntries.set(id,[...names]);
    }
  }
  ts.forEachChild(root,cases);
}
cases(renderer);
const library=Object.values(GODUI_CATALOG).sort((a,b)=>a.type.localeCompare(b.type,'en'));
const entries:Record<string,string[]>={};
const graph:Record<string,{local:string[];packages:string[];external:string[]}>={};
function visitFile(file:string){
  if(graph[file])return;
  const info={local:[] as string[],packages:[] as string[],external:[] as string[]};graph[file]=info;
  const code=readFileSync(file,'utf8');
  const specs=file.endsWith('.css')?[...code.matchAll(/@import\s+["']([^"']+)["']/g)].map(m=>m[1]):moduleSpecs(codeFile(file));
  for(const spec of specs){
    const resolved=resolveLocal(file,spec);
    if(resolved){if(!info.local.includes(resolved))info.local.push(resolved);visitFile(resolved);}
    else if(spec.startsWith('.')||spec.startsWith('@/')||spec.startsWith('/')||/^[a-z]+:/i.test(spec))info.external.push(spec);
    else {const pkg=packageName(spec);if(!info.packages.includes(pkg))info.packages.push(pkg);}
  }
  info.local.sort();info.packages.sort();info.external.sort();
}
for(const meta of library){
  const sample=ts.createSourceFile('sample.tsx',meta.sampleCode,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const fromSample=moduleSpecs(sample).map(m=>resolveLocal('src/sample.tsx',m)).filter((p):p is string=>!!p&&p.startsWith('src/components/godui/'));
  const fromRegistry=meta.registryName.startsWith('godui/')?resolveLocal('src/components/builder/registry.ts','../'+meta.registryName):undefined;
  const roots=[...new Set([...(renderEntries.get(meta.type)??[]), ...fromSample, ...fromRegistry?[fromRegistry]:[]])];
  if(roots.length){entries[meta.type]=roots;roots.forEach(visitFile);}
}
const encoded=JSON.stringify({ entries, graph })+'\n';
const manifest='src/mcp/source-manifest.json';
if(process.argv.includes('--check')){
  if(!existsSync(manifest)||readFileSync(manifest,'utf8')!==encoded)throw new Error('Execute npm run mcp:manifest e versione o manifesto atualizado.');
}else writeFileSync(manifest,encoded);
console.log('Fontes mapeadas: '+Object.keys(entries).length+'/'+library.length);
