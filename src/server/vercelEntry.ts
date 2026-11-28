import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../../server.ts';
import { normalizeVercelRequestUrl } from './vercelUrl.ts';

export { normalizeVercelRequestUrl };

const app = createApiApp();

export default function handler(req: IncomingMessage & { url?: string }, res: ServerResponse) {
  try {
    req.url = normalizeVercelRequestUrl(req.url);
    return app(req, res);
  } catch (err) {
    console.error('[Vercel API Handler] Uncaught error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(
        JSON.stringify({
          code: 'SERVERLESS_HANDLER_ERROR',
          message: err instanceof Error ? err.message : 'Unexpected server error.',
        })
      );
    }
  }
}
