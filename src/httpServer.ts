import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { hostHeaderValidation } from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js';
import express from 'express';
import { createServer } from './mcp.js';

const app = express();

// 允許 Render 指派的服務網域，以及本機測試網域。
const allowedHosts = [
  process.env.RENDER_EXTERNAL_HOSTNAME,
  'localhost',
  '127.0.0.1',
  '[::1]',
].filter((host): host is string => Boolean(host));

// Host 驗證必須先於 JSON body parser。
app.use(hostHeaderValidation(allowedHosts));
app.use(express.json({ limit: '1mb' }));

// Render health check。
app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'bazi-mcp-connector',
  });
});

// Stateless MCP：每個 POST 使用獨立 Server 和 Transport。
app.post('/mcp', async (req, res) => {
  const server = createServer();

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  let cleaned = false;

  const cleanup = async () => {
    if (cleaned) return;
    cleaned = true;

    await Promise.allSettled([
      transport.close(),
      server.close(),
    ]);
  };

  // 無論正常完成或客戶端中斷，都清理連線資源。
  res.once('finish', () => {
    void cleanup();
  });

  res.once('close', () => {
    void cleanup();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error('MCP request error:', error);

    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: 'Internal server error',
        },
        id: null,
      });
    }

    await cleanup();
  }
});

// Stateless 模式不支援跨請求的 SSE Session。
app.get('/mcp', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message: 'Method not allowed.',
    },
    id: null,
  });
});

app.delete('/mcp', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message: 'Method not allowed.',
    },
    id: null,
  });
});

const port = Number(process.env.PORT || 3000);

app.listen(port, '0.0.0.0', () => {
  console.log(`Bazi MCP HTTP server listening on port ${port}`);
}).on('error', (error) => {
  console.error('HTTP server error:', error);
  process.exit(1);
});
