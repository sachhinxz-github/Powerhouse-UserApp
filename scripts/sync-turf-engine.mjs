// Copies the turf booking engine into the admin app so both apps run identical
// availability, conflict and pricing logic. The member app's copy is the source.
//   node scripts/sync-turf-engine.mjs          copy
//   node scripts/sync-turf-engine.mjs --check  exit 1 if the copies differ
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'src', 'turf-engine');
const target = join(root, '..', 'admin', 'src', 'shared', 'turf-engine');
const files = readdirSync(source).filter(f => f.endsWith('.ts') && !f.endsWith('.test.ts'));

if (!existsSync(join(root, '..', 'admin'))) {
  console.log('admin app not found next to this repo; nothing to sync.');
  process.exit(0);
}

if (process.argv.includes('--check')) {
  const stale = files.filter(f => !existsSync(join(target, f)) || readFileSync(join(source, f), 'utf8') !== readFileSync(join(target, f), 'utf8'));
  if (stale.length) {
    console.error(`admin/src/shared/turf-engine is out of date: ${stale.join(', ')}. Run: npm run sync:engine`);
    process.exit(1);
  }
  console.log('Turf engine copies match.');
} else {
  mkdirSync(target, { recursive: true });
  for (const f of files) cpSync(join(source, f), join(target, f));
  console.log(`Synced ${files.length} engine files to the admin app.`);
}
