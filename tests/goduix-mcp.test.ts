import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import route from '../api/mcp';
import { createGoduixServer } from '../src/mcp/server';
import { GODUI_CATALOG } from '../src/data/goduiCatalog';
import { FUSION_DONORS } from '../src/data/fusionCatalog';

const toolData=(data:unknown)=>data as Record<string, any>;
async function endpoints(){
  const server=createServer(async(req,res)=>{
    const headers=new Headers();
    for(const [k,v] of Object.entries(req.headers))if(typeof v==='string')headers.set(k,v);
    const method=req.method??'GET';
    const request=new Request('http://'+req.headers.host+req.url,{method,headers,...(method==='POST'?{body:Readable.toWeb(req),duplex:'half'}:{})} as RequestInit);
    const output=await route.fetch(request);
    res.writeHead(output.status,Object.fromEntries(output.headers));
    res.end(Buffer.from(await output.arrayBuffer()));
  });
  await new Promise<void>((on,reject)=>server.once('error',reject).listen(0,'127.0.0.1',on));
  const address=server.address();
  if(!address||typeof address==='string')throw Error('Expected TCP');
  return {server,url:new URL('http://127.0.0.1:'+address.port+'/api/mcp')};
}
test('real Streamable HTTP discovers, searches and clones source from the actual catalog',async()=>{
  const {server,url}=await endpoints();
  const client=new Client({name:'goduix-test',version:'1.0.0'});
  try{
    await client.connect(new StreamableHTTPClientTransport(url));
    assert.equal(client.getServerVersion()?.name,'goduix-catalog');
    const {tools}=await client.listTools();
    assert.equal(tools.length,6);assert.ok(tools.every(t=>t.annotations?.readOnlyHint));
    const count=toolData((await client.callTool({name:'goduix_list_categories',arguments:{}})).structuredContent);
    assert.equal(count.components,Object.keys(GODUI_CATALOG).length);assert.equal(count.effects,Object.keys(FUSION_DONORS).length);
    const search=toolData((await client.callTool({name:'goduix_search',arguments:{query:'Elastic Text',limit:1}})).structuredContent);
    assert.equal(search.items[0].id,'elastic-text');
    const plan=toolData((await client.callTool({name:'goduix_prepare_import',arguments:{id:'elastic-text'}})).structuredContent);
    assert.ok(plan.entryFiles.includes('src/components/godui/ElasticText.tsx'));
    assert.ok(plan.packages.includes('motion'));assert.ok(plan.files.some(x=>x.path==='THIRD_PARTY_NOTICES.md'));
    const file=plan.files.find(x=>x.path==='src/components/godui/ElasticText.tsx');
    const part=toolData((await client.callTool({name:'goduix_read_source',arguments:{id:plan.id,fileIndex:file.index}})).structuredContent);
    assert.equal(part.content,(await readFile(file.path,'utf8')).slice(0,10000));
    assert.equal((await client.callTool({name:'goduix_read_source',arguments:{id:'../../package.json',fileIndex:0}})).isError,true);
    assert.equal((await client.callTool({name:'goduix_search',arguments:{limit:26}})).isError,true);
  }finally{await client.close();server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
});
test('rejects forbidden origins, unsupported transport, wrong content type and oversized streams',async()=>{
  const {server,url}=await endpoints();
  try{
    const call=(init?:RequestInit)=>fetch(url,init);
    assert.equal((await call()).status,405);
    assert.equal((await call({method:'DELETE'})).status,405);
    assert.equal((await call({method:'POST',headers:{Origin:'https://another.example'}})).status,403);
    assert.equal((await call({method:'POST',body:'{}'})).status,415);
    assert.equal((await call({method:'POST',headers:{'content-type':'application/json'},body:'x'.repeat(40000)})).status,413);
    const stream=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('z'.repeat(40_000)));c.close();}});
    assert.equal((await call({method:'POST',headers:{'content-type':'application/json'},body:stream,duplex:'half'} as RequestInit)).status,413);
    assert.equal((await call({method:'POST',headers:{'content-type':'application/json'},body:'{'})).status,400);
  }finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
});
test('source slices reconstruct a larger file byte-for-byte',async()=>{
  const server=createGoduixServer(), client=new Client({name:'source-test',version:'1'});
  const [a,b]=InMemoryTransport.createLinkedPair();
  await server.connect(a);await client.connect(b);
  try{
    const plan=toolData((await client.callTool({name:'goduix_prepare_import',arguments:{id:'creative-3d-hologram'}})).structuredContent);
    const file=plan.files.find(x=>x.role==='entry'), expected=await readFile(file.path,'utf8');
    let body='',offset:number|null=0,parts=0;
    while(offset!==null&&parts<60){
      const result=toolData((await client.callTool({name:'goduix_read_source',arguments:{id:plan.id,fileIndex:file.index,offset}})).structuredContent);
      assert.equal(result.offset,offset);body+=result.content;offset=result.nextOffset;parts++;
    }
    assert.equal(body,expected);assert.equal(offset,null);assert.ok(parts>1);
  }finally{await client.close();await server.close();}
});
test('stdio exposes the same catalog without application HTTP or browser',async()=>{
  const client=new Client({name:'stdio-test',version:'1'});
  const transport=new StdioClientTransport({command:process.execPath,args:['--import','tsx','scripts/goduix-mcp.ts'],cwd:process.cwd(),stderr:'pipe'});
  try{
    await client.connect(transport);
    const result=toolData((await client.callTool({name:'goduix_get_effect',arguments:{id:'liquid-glass'}})).structuredContent);
    assert.equal(result.sourceComponentId,'liquid-glass-button');assert.ok(result.slots.length);
  }finally{await client.close();}
});
