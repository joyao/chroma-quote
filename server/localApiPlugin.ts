import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import worker from '../worker/src/index.ts';
import type { D1DatabaseLike, D1PreparedStatementLike } from '../worker/src/d1Types.ts';

interface SqliteStatement {
  all(...params: unknown[]): unknown[];
  get(...params: unknown[]): unknown;
  run(...params: unknown[]): unknown;
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
}

async function openLocalD1(rootDir: string): Promise<D1DatabaseLike> {
  const { DatabaseSync } = (await import('node:sqlite')) as unknown as {
    DatabaseSync: new (filePath: string) => SqliteDatabase;
  };

  const dbDir = path.join(rootDir, '.local-db');
  fs.mkdirSync(dbDir, { recursive: true });
  const dbPath = path.join(dbDir, 'chroma-quote.sqlite');
  const db = new DatabaseSync(dbPath);

  db.exec(`
    CREATE TABLE IF NOT EXISTS _local_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  const applied = new Set(
    (db.prepare('SELECT name FROM _local_migrations').all() as Array<{ name: string }>).map(
      (r) => r.name
    )
  );
  const insertMig = db.prepare('INSERT OR IGNORE INTO _local_migrations (name) VALUES (?)');

  const migrationsDir = path.join(rootDir, 'worker', 'migrations');
  if (fs.existsSync(migrationsDir)) {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
      try {
        db.exec(sql);
      } catch (err) {
        // Legacy .local-db created before _local_migrations existed may already have ALTER columns
        const msg = err instanceof Error ? err.message : String(err);
        if (!/duplicate column name/i.test(msg)) throw err;
      }
      insertMig.run(file);
    }
  }

  return {
    prepare(query: string): D1PreparedStatementLike {
      const stmt = db.prepare(query);
      const makeBound = (params: unknown[]): D1PreparedStatementLike => ({
        bind(...nextParams: unknown[]) {
          return makeBound(nextParams);
        },
        async first<T = unknown>(): Promise<T | null> {
          const row = stmt.get(...params);
          return (row ?? null) as T | null;
        },
        async all<T = unknown>() {
          const rows = stmt.all(...params) as T[];
          return { results: rows, success: true };
        },
        async run() {
          stmt.run(...params);
          return { success: true };
        },
      });
      return makeBound([]);
    },
  };
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export function localChromaApiPlugin(): Plugin {
  let dbPromise: Promise<D1DatabaseLike> | null = null;

  return {
    name: 'chroma-quote-local-api',
    configureServer(server) {
      const rootDir = server.config.root;
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        if (!req.url || !req.url.startsWith('/api/')) {
          return next();
        }

        try {
          if (!dbPromise) {
            dbPromise = openLocalD1(rootDir);
          }
          const db = await dbPromise;

          const protocol = 'http';
          const host = req.headers.host || 'localhost:5173';
          const fullUrl = `${protocol}://${host}${req.url}`;

          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (Array.isArray(v)) headers.set(k, v.join(', '));
            else if (typeof v === 'string') headers.set(k, v);
          }

          const method = req.method || 'GET';
          const hasBody = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
          const bodyBuffer = hasBody ? await readBody(req) : undefined;

          const webReq = new Request(fullUrl, {
            method,
            headers,
            body: bodyBuffer && bodyBuffer.length > 0 ? new Uint8Array(bodyBuffer) : undefined,
          });

          const webRes = await worker.fetch(webReq, {
            DB: db,
            ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'chroma-dev-admin',
            TOKEN_SECRET: process.env.TOKEN_SECRET || 'chroma-local-token-secret',
            ALLOWED_ORIGINS: '*',
          });

          res.statusCode = webRes.status;
          webRes.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });
          const resBuf = Buffer.from(await webRes.arrayBuffer());
          res.end(resBuf);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Local API error',
            })
          );
        }
      });
    },
  };
}
