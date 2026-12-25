import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createGoduixServer } from '../src/mcp/server';

const MAX_BODY=32_768;
const noStore={'Cache-Control':'no-store'};
const reject=(status:number, message:string, headers:Record<string,string>={})=>Response.json(
  {jsonrpc:'2.0',id:null,error:{code:status===400?-32700:-32000,message}},
  {status,headers:{...noStore,...headers}},
);
function permitsOrigin(req:Request){
  const origin=req.headers.get('origin');
  if(!origin)return true;
  const configured=(process.env.GODUIX_MCP_ALLOWED_ORIGINS??'').split(',').map(s=>s.trim()).filter(Boolean);
  for(const hostname of [process.env.VERCEL_URL,process.env.VERCEL_PROJECT_PRODUCTION_URL]) {
    if(hostname&&/^[a-z0-9.-]+$/i.test(hostname))configured.push('https://'+hostname);
  }
  const requestOrigin=new URL(req.url).origin;
  const host=new URL(req.url).hostname;
  return configured.includes(origin)||(['localhost','127.0.0.1','[::1]'].includes(host)&&origin===requestOrigin);
}
async function limitedBody(req:Request){
  const announced=req.headers.get('content-length');
  if(announced&&(!/^\d+$/.test(announced)||Number(announced)>MAX_BODY))return null;
  const reader=req.body?.getReader();
  if(!reader)return '';
  const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,text='';
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)return text+decoder.decode();
      size+=value.byteLength;
      if(size>MAX_BODY){void reader.cancel().catch(()=>{});return null;}
      text+=decoder.decode(value,{stream:true});
    }
  }finally{reader.releaseLock();}
}
async function fetchMcp(req:Request):Promise<Response> {
  if(!permitsOrigin(req))return reject(403,'Origin not allowed');
  if(req.method!=='POST')return reject(405,'Use POST. This MCP does not keep sessions.',{Allow:'POST'});
  if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return reject(415,'Expected application/json');
  let message:unknown;
  try{
    const body=await limitedBody(req);
    if(body===null)return reject(413,'MCP request exceeds 32 KiB');
    message=JSON.parse(body);
  }catch{return reject(400,'Invalid JSON');}
  // This endpoint implements one JSON-RPC message per request.
  if(message===null||typeof message!=='object'||Array.isArray(message))return reject(400,'Expected a single JSON-RPC message');
  const server=createGoduixServer();
  const transport=new WebStandardStreamableHTTPServerTransport({enableJsonResponse:true,sessionIdGenerator:undefined});
  try{
    await server.connect(transport);
    const response=await transport.handleRequest(req,{parsedBody:message});
    response.headers.set('Cache-Control','no-store');
    return response;
  }catch{return reject(500,'MCP request could not be processed');}
  finally{await server.close();}
}
export default { fetch:fetchMcp };
