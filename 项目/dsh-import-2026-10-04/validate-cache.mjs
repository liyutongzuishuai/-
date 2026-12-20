import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { isJsonValue } from '@deepseek-ai/dsh-util-values';

// Mirrors @deepseek-ai/dsh-session-projection-cache's checkpointRecord schema.
const checkpointRow = z.object({
  ver: z.number().int().nonnegative(),
  seq: z.number().int().gte(-1),
  val: z.custom(isJsonValue, { message: 'checkpoint state must be losslessly JSON-serializable' }),
});
const checkpointIdentity = z.object({
  formatVersion: z.number().int().nonnegative().optional(),
  createdAt: z.number().int().nonnegative(),
  cwd: z.string().optional(),
  isSeeded: z.boolean().optional(),
  inheritedEventCount: z.number().int().nonnegative().optional(),
});
const checkpointRecord = z.object({ identity: checkpointIdentity, rows: z.record(z.string(), checkpointRow) });
const document = z.object({ version: z.number(), record: checkpointRecord });

const dir = process.argv[2];
let ok = 0;
const bad = [];
for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
  try {
    const parsed = document.parse(JSON.parse(readFileSync(join(dir, f), 'utf8')));
    if (parsed.version !== 7) throw new Error(`unexpected document version ${parsed.version}`);
    ok++;
  } catch (e) { bad.push([f, e.message]); }
}
console.log(JSON.stringify({ dir, ok, bad: bad.length, failures: bad.slice(0, 10) }, null, 2));
