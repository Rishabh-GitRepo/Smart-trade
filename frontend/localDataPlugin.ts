import fs from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

const ALLOWED_BUCKETS = new Set([
  'watchlist',
  'charts',
  'alerts',
  'drawings',
  'preferences',
]);

async function ensureDir(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}

const writeQueues = new Map<string, Promise<void>>();

async function performAtomicWrite(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await ensureDir(dir);
  try {
    await fs.access(filePath);
    const backupDir = path.join(dir, '.backups');
    await ensureDir(backupDir);
    await fs.copyFile(filePath, path.join(backupDir, `${path.basename(filePath)}.bak`));
  } catch {
    // First write — no previous file to back up yet.
  }
  const tmpPath = `${filePath}.${Date.now()}-${Math.random().toString(36).slice(2, 8)}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
}

function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const prev = writeQueues.get(filePath) ?? Promise.resolve();
  const next = prev
    .catch(() => undefined)
    .then(() => performAtomicWrite(filePath, data));
  writeQueues.set(filePath, next);
  return next;
}

async function readRequestBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function attachLocalApi(
  middlewares: { use: (fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void },
  projectRoot: string,
): void {
  const dataDir = path.join(projectRoot, 'data');
  const customIndicatorsDir = path.join(projectRoot, 'custom-indicators');

  void ensureDir(dataDir);
  void ensureDir(customIndicatorsDir);

  middlewares.use((req, res, next) => {
    const rawUrl = req.url ?? '';
    const pathname = rawUrl.split('?')[0];

    if (pathname === '/local-api/health') {
      sendJson(res, 200, { status: 'UP', mode: 'node-local', dataDir });
      return;
    }

    if (pathname === '/local-api/backup' && req.method === 'GET') {
      void (async () => {
        try {
          await ensureDir(dataDir);
          const buckets: Record<string, unknown> = {};
          for (const bucket of ALLOWED_BUCKETS) {
            try {
              const raw = await fs.readFile(path.join(dataDir, `${bucket}.json`), 'utf8');
              buckets[bucket] = JSON.parse(raw);
            } catch {
              buckets[bucket] = null;
            }
          }
          sendJson(res, 200, {
            exportedAtIso: new Date().toISOString(),
            buckets,
          });
        } catch (err) {
          sendJson(res, 500, { error: err instanceof Error ? err.message : 'Backup failed' });
        }
      })();
      return;
    }

    if (pathname === '/local-api/custom-indicators' && req.method === 'GET') {
      void (async () => {
        try {
          await ensureDir(customIndicatorsDir);
          const entries = await fs.readdir(customIndicatorsDir, { withFileTypes: true });
          const files = entries
            .filter((e) => e.isFile() && e.name.endsWith('.json'))
            .map((e) => e.name)
            .sort();
          const specs: Array<Record<string, unknown>> = [];
          for (const fileName of files) {
            try {
              const raw = await fs.readFile(path.join(customIndicatorsDir, fileName), 'utf8');
              const parsed = JSON.parse(raw) as Record<string, unknown>;
              if (parsed && typeof parsed.name === 'string' && typeof parsed.formula === 'string') {
                specs.push({
                  id: typeof parsed.id === 'string' ? parsed.id : fileName.replace(/\.json$/i, ''),
                  name: parsed.name,
                  pane: parsed.pane === 'price' ? 'price' : 'sub',
                  color: typeof parsed.color === 'string' ? parsed.color : '#38bdf8',
                  formula: parsed.formula,
                  description: typeof parsed.description === 'string' ? parsed.description : '',
                  fileName,
                });
              }
            } catch {
              // Skip malformed custom JSON file safely.
            }
          }
          sendJson(res, 200, { folder: 'custom-indicators', files, specs });
        } catch (err) {
          sendJson(res, 500, { error: err instanceof Error ? err.message : 'Failed reading folder' });
        }
      })();
      return;
    }

    if (pathname === '/local-api/custom-indicators' && req.method === 'POST') {
      void (async () => {
        try {
          const body = await readRequestBody(req);
          const parsed = JSON.parse(body || '{}') as Record<string, unknown>;
          const rawName = String(parsed.name ?? '').trim();
          const formula = String(parsed.formula ?? '').trim();
          if (!rawName || !formula) {
            sendJson(res, 400, { error: 'name and formula are required' });
            return;
          }
          const slug =
            String(parsed.id ?? rawName)
              .toLowerCase()
              .replace(/[^a-z0-9_]+/g, '_')
              .replace(/^_+|_+$/g, '') || `custom_${Date.now()}`;
          const spec = {
            id: slug,
            name: rawName,
            pane: parsed.pane === 'price' ? 'price' : 'sub',
            color: typeof parsed.color === 'string' ? parsed.color : '#38bdf8',
            formula,
            description: typeof parsed.description === 'string' ? parsed.description : 'User custom formula',
          };
          await atomicWriteJson(path.join(customIndicatorsDir, `${slug}.json`), spec);
          sendJson(res, 201, { ok: true, spec: { ...spec, fileName: `${slug}.json` } });
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid custom indicator payload' });
        }
      })();
      return;
    }

    const match = pathname.match(/^\/local-api\/data\/([a-z-]+)$/);
    if (!match) {
      next();
      return;
    }

    const bucket = match[1];
    if (!ALLOWED_BUCKETS.has(bucket)) {
      sendJson(res, 400, { error: 'Unsupported storage bucket' });
      return;
    }

    const targetFile = path.join(dataDir, `${bucket}.json`);

    if (req.method === 'GET') {
      void (async () => {
        try {
          const text = await fs.readFile(targetFile, 'utf8');
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(text);
        } catch (err) {
          const code = (err as NodeJS.ErrnoException).code;
          if (code === 'ENOENT') {
            sendJson(res, 200, null);
            return;
          }
          sendJson(res, 500, { error: err instanceof Error ? err.message : 'Read error' });
        }
      })();
      return;
    }

    if (req.method === 'PUT' || req.method === 'POST') {
      void (async () => {
        try {
          const body = await readRequestBody(req);
          const parsed = JSON.parse(body || 'null') as unknown;
          await atomicWriteJson(targetFile, parsed);
          sendJson(res, 200, { ok: true, file: `data/${bucket}.json` });
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid JSON payload' });
        }
      })();
      return;
    }

    next();
  });
}

export function localDataPlugin(): Plugin {
  const projectRoot = path.resolve(__dirname, '..');
  return {
    name: 'tih-local-data-api',
    configureServer(server) {
      attachLocalApi(server.middlewares, projectRoot);
    },
    configurePreviewServer(server) {
      attachLocalApi(server.middlewares, projectRoot);
    },
  };
}
