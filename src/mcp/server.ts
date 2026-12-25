import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { getComponent, getEffect, listCategories, prepareImport, readSource, searchCatalog } from './catalog';

const id = z.string().min(1).max(100).regex(/^[a-z0-9][a-z0-9-]*$/);
const annotations = { readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:false };
const ok = (data:Record<string,unknown>)=>({content:[{type:'text' as const,text:JSON.stringify(data)}],structuredContent:data});
const error = (message:string)=>({isError:true,content:[{type:'text' as const,text:message}]});

export function createGoduixServer() {
  const server=new McpServer({name:'goduix-catalog',version:'1.0.0'},{
    instructions:'Catálogo público e somente leitura. Busque IDs antes de consultar. A importação devolve arquivos de código, sem executar ou gravar no projeto do cliente.'
  });
  server.registerTool('goduix_list_categories',{description:'Lista categorias e contagens reais do Goduix.',inputSchema:z.strictObject({}),annotations},()=>ok(listCategories()));
  server.registerTool('goduix_search',{description:'Busca componentes e efeitos de fusão; informe offset para paginar.',inputSchema:z.strictObject({
    query:z.string().trim().max(160).optional(),kind:z.enum(['component','effect']).optional(),category:z.string().trim().max(100).optional(),
    limit:z.number().int().min(1).max(25).optional(),offset:z.number().int().min(0).max(1000).optional(),
  }),annotations},input=>ok(searchCatalog(input)));
  server.registerTool('goduix_get_component',{description:'Lê descrição, propriedades, valores padrão e, opcionalmente, exemplo do componente.',inputSchema:z.strictObject({
    id,includeExample:z.boolean().optional(),
  }),annotations},input=>{
    const data=getComponent(input.id,input.includeExample);
    return data?ok(data):error('Componente não encontrado. Confira o ID com goduix_search.');
  });
  server.registerTool('goduix_get_effect',{description:'Lê um efeito de fusão, seus recursos, posições compatíveis e componente de origem.',inputSchema:z.strictObject({id}),annotations},input=>{
    const data=getEffect(input.id);
    return data?ok(data):error('Efeito não encontrado. Confira o ID com goduix_search.');
  });
  server.registerTool('goduix_prepare_import',{description:'Prepara a cópia do componente: arquivos de entrada, dependências npm e locais, exemplo e avisos. Para um efeito, informe o sourceComponentId.',inputSchema:z.strictObject({id}),annotations},input=>{
    const data=prepareImport(input.id);
    return data?ok(data):error('Componente sem fonte localizada. Confira o ID com goduix_search.');
  });
  server.registerTool('goduix_read_source',{description:'Copia código-fonte real e versionado, sem executar. Use o índice retornado pelo manifesto e nextOffset para ler o restante.',inputSchema:z.strictObject({
    id,fileIndex:z.number().int().min(0).max(250),offset:z.number().int().min(0).max(512*1024).optional(),
  }),annotations},async input=>{
    try{
      const data=await readSource(input.id,input.fileIndex,input.offset??0);
      return data?ok(data):error('Arquivo ou posição fora do manifesto. Prepare novamente a importação.');
    }catch{return error('Fonte indisponível nesta instalação do Goduix.');}
  });
  return server;
}
