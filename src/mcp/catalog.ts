import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { GODUI_CATALOG } from '../data/goduiCatalog';
import { FUSION_DONORS } from '../data/fusionCatalog';
import sources from './source-manifest.json';

type Source = { local: string[]; packages: string[]; external: string[] };
const entries = new Map(Object.entries(sources.entries));
const graph = new Map<string,Source>(Object.entries(sources.graph));
const components = new Map<string,typeof GODUI_CATALOG[keyof typeof GODUI_CATALOG]>(Object.entries(GODUI_CATALOG));
const effects = new Map<string,typeof FUSION_DONORS[keyof typeof FUSION_DONORS]>(Object.entries(FUSION_DONORS));
const repo = 'https://github.com/Hashzin-0/Goduix';
const notices = 'THIRD_PARTY_NOTICES.md';
const projectRoot = resolve(process.cwd());
const commit = process.env.VERCEL_GIT_COMMIT_SHA;
const revision = commit && /^[0-9a-f]{40}$/i.test(commit) ? commit : null;

const normalize = (s:string) => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function summaryComponent(item: typeof GODUI_CATALOG[keyof typeof GODUI_CATALOG]) {
  return { id:item.type, kind:'component' as const, name:item.name, category:item.category, description:item.description, registryName:item.registryName };
}
function summaryEffect(item: typeof FUSION_DONORS[keyof typeof FUSION_DONORS]) {
  return { id:item.effectType, kind:'effect' as const, name:item.name, category:'Efeitos de fusão', description:item.description, sourceComponentId:item.sourceComponentType };
}
const summaries = [...Array.from(components.values(),summaryComponent),...Array.from(effects.values(),summaryEffect)]
  .map(item=>({item,name:normalize(item.id+' '+item.name), body:normalize(Object.values(item).join(' '))}));

export function listCategories() {
  const counts=new Map<string,number>();
  for(const {item} of summaries)counts.set(item.category,(counts.get(item.category)??0)+1);
  return { components:components.size, effects:effects.size, categories:[...counts.entries()].sort().map(([name,count])=>({name,count})) };
}
export function searchCatalog(input:{query?:string;kind?:'component'|'effect';category?:string;offset?:number;limit?:number}) {
  const q=normalize(input.query??'');
  const terms=q.split(' ').filter(Boolean), category=normalize(input.category??'');
  const rows=summaries.filter(({item,body})=>(!input.kind||item.kind===input.kind)&&(!category||normalize(item.category)===category)&&terms.every(t=>body.includes(t)))
    .map(({item,name})=>({item,rank:q&&normalize(item.id)===q?100:q&&name.includes(q)?50:terms.filter(t=>name.includes(t)).length}))
    .sort((a,b)=>b.rank-a.rank||a.item.id.localeCompare(b.item.id,'en')||a.item.kind.localeCompare(b.item.kind,'en'));
  const offset=input.offset??0,limit=input.limit??12, items=rows.slice(offset,offset+limit).map(r=>r.item);
  return { total:rows.length, items, nextOffset:offset+items.length<rows.length?offset+items.length:null };
}
export function getComponent(id:string, includeExample=false) {
  const data=components.get(id);
  if(!data)return null;
  return { ...summaryComponent(data), dependencies:data.dependencies, props:data.propFields, defaults:data.defaultProps,
    sourceFiles:entries.get(id)??[], ...(includeExample&&{example:data.sampleCode.slice(0,12000),exampleTruncated:data.sampleCode.length>12000}) };
}
export function getEffect(id:string) {
  const data=effects.get(id);
  if(!data)return null;
  return { ...summaryEffect(data), features:data.availableFeatures, slots:data.compatibleSlots, tagline:data.tagline };
}
export function prepareImport(id:string) {
  const roots=entries.get(id),component=components.get(id);
  if(!roots?.length||!component)return null;
  const visited=new Set<string>(), packages=new Set<string>(component.dependencies), unresolved=new Set<string>();
  function visit(file:string) {
    if(visited.has(file))return;
    const node=graph.get(file);
    if(!node)return;
    visited.add(file);
    node.packages.forEach(v=>packages.add(v));
    node.external.forEach(v=>unresolved.add(v));
    node.local.forEach(visit);
  }
  roots.forEach(visit);
  const paths=[...visited,notices];
  return { id, repository:repo, revision, entryFiles:roots, packages:[...packages].sort(), unresolvedImports:[...unresolved].sort(),
    files:paths.map((path,index)=>({index,path, role:path===notices?'notices':roots.includes(path)?'entry':'dependency'})),
    example:component.sampleCode.slice(0,4000), exampleTruncated:component.sampleCode.length>4000,
    notes:['Use goduix_read_source com o mesmo id e o índice do arquivo. Preserve caminhos e avisos de terceiros.',
      'Os caminhos são do Goduix. Ajuste aliases de TypeScript, Tailwind/estilos e assets públicos no projeto de destino.',
      'O manifesto não instala pacotes, não executa código e não grava arquivos no cliente. Revise a licença de cada fonte antes de redistribuir.'] };
}
export async function readSource(id:string, fileIndex:number, offset:number) {
  const plan=prepareImport(id);const file=plan?.files[fileIndex];
  if(!file)return null;
  // Only a path chosen in the component-specific, generated manifest is used.
  const requested=resolve(projectRoot,file.path), actual=await realpath(requested);
  const suffix=relative(projectRoot,actual);
  if(actual!==requested||isAbsolute(suffix)||suffix.startsWith('..'+sep)||suffix==='..')return null;
  const meta=await stat(actual);
  if(!meta.isFile()||meta.size>512*1024)return null;
  const source=await readFile(actual,'utf8');
  if(offset>source.length||offset>0&&offset<source.length&&/^[\uDC00-\uDFFF]$/.test(source[offset]))return null;
  let end=Math.min(offset+10000,source.length);
  if(end<source.length&&/^[\uDC00-\uDFFF]$/.test(source[end]))end--;
  return { id, fileIndex, path:file.path, offset, totalCharacters:source.length, nextOffset:end<source.length?end:null, content:source.slice(offset,end) };
}
