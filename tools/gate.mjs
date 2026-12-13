#!/usr/bin/env node
// The local gate re-check: the pre-submit rows this entry must pass, implemented here so every run
// can be checked without the sealed kit. It reads /output (or --out <dir>) and the source folders,
// and it exits 1 on the first row that fails, printing every row it checked.
//
//   node tools/gate.mjs                 # check out/ against the source folders
//   node tools/gate.mjs --out out
//
// Rows: the dashboard's file and byte caps; the board's row count, ranks, order, watchlist coverage
// and farm steps; the screenshots' count, bytes, names and sides; the dossier's bytes against a
// rebuild from the same output; and no network URL in the page's markup, styles or scripts.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, parseSnapshot } from '../lib/model.ts';
import { buildDossier } from '../vendor/makefun-board.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 && at + 1 < process.argv.length ? process.argv[at + 1] : fallback;
};
const out = arg('out', join(root, 'out'));
const input = arg('input', join(root, 'token-radar-01-kit', 'input', 'snapshot.json'));

const TEXT_MAX_BYTES = 65_536;
const SHOT_CAPS = { min: 3, max: 4, max_bytes: 524_288, min_short_side: 800, max_long_side: 1440 };
const DASH_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

const rows = [];
function check(name, ok, detail) {
  rows.push({ name, ok, detail });
}

function die(message) {
  process.stderr.write(`gate: ${message}\n`);
  process.exit(2);
}

if (!existsSync(out)) die(`no output at ${out}: run main.ts first`);
if (!existsSync(input)) die(`no snapshot at ${input}`);

// ---- dashboard: file count and bytes
const dashDir = join(out, 'dashboard');
const dashFiles = existsSync(dashDir) ? readdirSync(dashDir).filter((n) => statSync(join(dashDir, n)).isFile()) : [];
const dashBytes = dashFiles.reduce((s, n) => s + statSync(join(dashDir, n)).size, 0);
check('dashboard files <= 400', dashFiles.length <= DASH_CAPS.max_files, `${dashFiles.length} files`);
check('dashboard bytes <= 4 MiB', dashBytes <= DASH_CAPS.max_bytes, `${dashBytes} bytes`);

// ---- board
const boardFile = join(out, 'board.json');
if (!existsSync(boardFile)) die('no board.json');
const board = JSON.parse(readFileSync(boardFile, 'utf8')).rows;
const snapshot = parseSnapshot(readFileSync(input, 'utf8'));
check('board rows 100..4000', board.length >= 100 && board.length <= 4000, `${board.length} rows`);
const issue = boardIssue(board, snapshot);
check('board: coverage, ranks, order, one value, farm steps', issue === null, issue ?? 'no issue');
const slugs = board.map((r) => r.slug);
check('board slugs unique', new Set(slugs).size === slugs.length, `${new Set(slugs).size} distinct`);
check('board ranks 1..N in order', board.every((r, i) => r.rank === i + 1), 'rank equals position');
check('board values non-increasing', board.every((r, i) => i === 0 || r.implied_value_usd <= board[i - 1].implied_value_usd), 'checked every row');
check('board values positive integers', board.every((r) => Number.isSafeInteger(r.implied_value_usd) && r.implied_value_usd > 0), 'checked every row');

// ---- screenshots
const shotDir = join(root, 'screenshots');
const shots = existsSync(shotDir) ? readdirSync(shotDir).filter((n) => statSync(join(shotDir, n)).isFile()) : [];
check('screenshots 3..4', shots.length >= SHOT_CAPS.min && shots.length <= SHOT_CAPS.max, `${shots.length} images`);
for (const name of shots) {
  const bytes = readFileSync(join(shotDir, name));
  const okName = IMAGE_NAME.test(name);
  const isPng = bytes.length > 24 && bytes[0] === 0x89 && bytes.toString('latin1', 1, 4) === 'PNG';
  const width = isPng ? bytes.readUInt32BE(16) : 0;
  const height = isPng ? bytes.readUInt32BE(20) : 0;
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  check(`screenshots/${name}`, okName && isPng && bytes.length <= SHOT_CAPS.max_bytes && short >= SHOT_CAPS.min_short_side && long <= SHOT_CAPS.max_long_side,
    `${bytes.length} bytes, ${width}x${height}${okName ? '' : ', bad name'}${isPng ? '' : ', not a PNG'}`);
}

// ---- dossier: byte-identical to a rebuild from this output
const dossierFile = join(out, 'dossier.json');
if (!existsSync(dossierFile)) {
  check('dossier.json present', false, 'missing');
} else {
  const written = readFileSync(dossierFile);
  const rebuilt = Buffer.from(buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: { max: SHOT_CAPS.max, max_bytes: SHOT_CAPS.max_bytes }, dashboard: { max_files: DASH_CAPS.max_files, max_bytes: DASH_CAPS.max_bytes } }));
  check('dossier rebuilds byte for byte', written.equals(rebuilt), `${written.length} bytes written, ${rebuilt.length} rebuilt`);
  check('dossier within its cap', written.length <= 1_572_864, `${written.length} bytes`);
}

// ---- no network URL in the page's markup, styles or scripts
const pageDir = join(root, 'dashboard');
const URL_IN = [
  [/<[^>]*\b(?:src|href|action|poster|data|srcset)\s*=\s*["'][^"']*https?:\/\//i, 'an HTML attribute'],
  [/url\(\s*["']?https?:\/\//i, 'a CSS url()'],
  [/@import\s+(?:url\()?\s*["']?https?:\/\//i, 'a CSS import'],
  [/^\s*(?:import|export)\b[^;]*from\s+["']https?:\/\//m, 'a JS import specifier'],
  [/\bimport\(\s*["']https?:\/\//, 'a JS dynamic import'],
];
let leaks = 0;
for (const name of readdirSync(pageDir)) {
  const path = join(pageDir, name);
  if (!statSync(path).isFile() || !/\.(html?|css|js|mjs|ts)$/.test(name)) continue;
  const text = readFileSync(path, 'utf8');
  for (const [pattern, where] of URL_IN) {
    if (pattern.test(text)) {
      leaks++;
      process.stdout.write(`gate: dashboard/${name} has a network URL in ${where}\n`);
    }
  }
}
check('no network URL in dashboard markup, styles or imports', leaks === 0, `${leaks} found`);

// ---- report
let failed = 0;
for (const row of rows) {
  process.stdout.write(`${row.ok ? 'ok  ' : 'FAIL'} ${row.name}${row.detail ? ` (${row.detail})` : ''}\n`);
  if (!row.ok) failed++;
}
process.stdout.write(`gate: ${rows.length - failed}/${rows.length} rows pass${failed ? `, ${failed} FAIL` : ''}\n`);
process.exit(failed ? 1 : 0);
