import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createGoduixServer } from '../src/mcp/server';

await createGoduixServer().connect(new StdioServerTransport());
