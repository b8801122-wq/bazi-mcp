#!/usr/bin/env node

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './mcp.js';

try {
  const server = createServer();
  const transport = new StdioServerTransport();

  await server.connect(transport);
  console.error('Bazi MCP server is running on stdio.');
} catch (error) {
  console.error('Failed to run Bazi MCP server:', error);
  process.exitCode = 1;
}
