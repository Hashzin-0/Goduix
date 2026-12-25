# MCP do catálogo Goduix

Servidor público **somente leitura**, com o mesmo catálogo usado no Studio. Não acessa projetos, contas, sessões, chaves ou arquivos do cliente. A consulta retorna dados; a LLM decide onde gravar e como integrar o código no projeto dela.

## Conectar

**HTTP:** transporte **Streamable HTTP** no endereço `https://<seu-deploy-goduix>/api/mcp` após publicar em um host que execute a função. A configuração em `api/mcp.ts` e `vercel.json` prepara esse endpoint para a Vercel; um host apenas estático, ou o servidor comum do Vite, não executa a função.

Configuração genérica para clientes MCP que aceitam URL:

```json
{
  "mcpServers": {
    "goduix": { "type": "http", "url": "https://<seu-deploy-goduix>/api/mcp" }
  }
}
```

**Local por stdio:** instale as dependências do repositório e configure o comando na raiz do Goduix:

```json
{
  "mcpServers": {
    "goduix": {
      "command": "npm",
      "args": ["--prefix", "/caminho/absoluto/para/Goduix", "run", "--silent", "mcp"]
    }
  }
}
```

O prefixo do npm inicia o processo na raiz do Goduix. Use Node.js 22 ou superior. O endpoint HTTP não abre sessões nem SSE persistente. Requisições diretas sem `Origin` são aceitas; origens de navegadores diferentes do próprio deploy são recusadas a menos que explicitamente listadas em `GODUIX_MCP_ALLOWED_ORIGINS` (URLs de origem separadas por vírgulas). Não é uma API de CORS para sites de terceiros.

## Descobrir e copiar um elemento

1. `goduix_list_categories` lista categorias e totais.
2. `goduix_search` busca por nome, descrição ou ID; aceita categoria, tipo e paginação.
3. `goduix_get_component` devolve propriedades e exemplo opcional. `goduix_get_effect` descreve o efeito e identifica seu componente de origem (alguns efeitos dependem da composição do Studio).
4. `goduix_prepare_import` recebe o ID do componente. Devolve arquivos de entrada e dependências locais estáticas, pacotes, exemplo e avisos. Para um efeito, use o `sourceComponentId` retornado na etapa anterior.
5. `goduix_read_source` recebe `id`, `fileIndex` e, quando necessário, `offset`. Leia até `nextOffset: null`. Os offsets usam unidades UTF-16 do JavaScript; concatene o conteúdo na ordem recebida e preserve os caminhos relativos. O servidor não aceita caminhos livres.

Ao integrar, ajuste aliases e estilos do projeto hospedeiro e importe os assets públicos que o componente usa. O manifesto empacota código que está no repositório, não fontes externas, assets binários ou todo o ambiente do Studio. Respeite `THIRD_PARTY_NOTICES.md` e as licenças de origem.

## Desenvolvimento

- `npm run mcp:manifest` atualiza o mapeamento do catálogo quando o registro ou os imports do Studio mudam.
- `npm run mcp:check` verifica o manifesto, testa clientes SDK via HTTP/stdio, valida limites e compara a cópia com o arquivo real.
- No deploy, os arquivos-fonte usados para importação precisam acompanhar a função. A configuração da Vercel os inclui e o servidor só lê arquivos presentes no manifesto.
