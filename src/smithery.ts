import { createServer } from './mcp.js';

export default function createSmitheryServer() {
  return createServer().server;
}
