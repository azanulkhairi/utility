/**
 * Loads environment variables from the project-root `.env` file into
 * `process.env` so the rest of the app can read them via `process.env.*`.
 *
 * Works in two ways:
 *   1. If the `dotenv` package is installed, it uses that (handles quoting,
 *      comments, multi-line values, etc.).
 *   2. Otherwise it falls back to a tiny built-in parser so `.env` still
 *      works with zero extra dependencies.
 *
 * `.env` is resolved by walking up from this file and also checking the
 * current working directory, so it works both for `ts-node src/run.ts`
 * (dev) and the compiled `node dist/index.js` (prod), as well as for the
 * standalone `*.ts` scripts at the repo root.
 */
import * as path from 'path';
import * as fs from 'fs';

function findEnvFile(): string | null {
  const candidates: string[] = [];
  let dir = __dirname;
  for (let i = 0; i < 6; i++) {
    candidates.push(path.join(dir, '.env'));
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  candidates.push(path.join(process.cwd(), '.env'));
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

const envPath = findEnvFile();

if (envPath) {
  try {
    // Prefer the real dotenv package when available.
    // override: true -> .env always wins over existing shell env vars.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const dotenv = require('dotenv');
    dotenv.config({ path: envPath, override: true });
  } catch {
    // Fallback parser: .env values always override existing env vars.
    const text = fs.readFileSync(envPath, 'utf-8');
    for (const raw of text.split('\n')) {
      const line = raw.trim();
      if (!line || line.startsWith('#') || line.includes('=') === false) continue;
      const eq = line.indexOf('=');
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key) {
        process.env[key] = value;
      }
    }
  }
}

export {};
