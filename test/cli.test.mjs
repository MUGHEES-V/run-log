import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { main, STARTER } from '../runlog.mjs';
import { render } from '../src/render.mjs';
import { validate } from '../src/validate.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const SMALL = at('../examples/small/runs.json');
const PORTFOLIO = at('../examples/portfolio/runs.json');

function run(...argv) {
  const out = [], err = [];
  const code = main(argv, (l) => out.push(l), (l) => err.push(l));
  return { code, out, err };
}
function temp(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'runlog-'));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('check: a good log exits 0 and says how many runs', () => {
  const r = run('check', SMALL);
  assert.equal(r.code, 0);
  assert.deepEqual(r.out, [`${SMALL}: fine. 5 runs, every one with a verdict.`]);
});

test('check: a log with an error exits 1 and names the run', () => temp((dir) => {
  const log = JSON.parse(readFileSync(SMALL, 'utf8'));
  delete log.runs[3].verdict;
  const file = join(dir, 'bad.json');
  writeFileSync(file, JSON.stringify(log));
  const r = run('check', file);
  assert.equal(r.code, 1);
  assert.ok(r.err.includes('error: run rr.01: has no verdict. Every run needs one'));
  assert.equal(run('build', file, '--out', join(dir, 'site')).code, 1);
  assert.throws(() => readFileSync(join(dir, 'site', 'index.html')), /ENOENT/);
}));

test('check --strict: a warning is enough to fail', () => temp((dir) => {
  const log = JSON.parse(readFileSync(SMALL, 'utf8'));
  log.runs[0].note += ' See ls.77.';
  const file = join(dir, 'warn.json');
  writeFileSync(file, JSON.stringify(log));
  assert.equal(run('check', file).code, 0);
  const strict = run('check', file, '--strict');
  assert.equal(strict.code, 1);
  assert.ok(strict.err[0].startsWith('warning: run ls.01: the note mentions ls.77'));
}));

test('a missing file, broken JSON or a bad command exits 2', () => temp((dir) => {
  assert.equal(run('check', join(dir, 'nope.json')).code, 2);
  const file = join(dir, 'broken.json');
  writeFileSync(file, '{ "title": ');
  const r = run('check', file);
  assert.equal(r.code, 2);
  assert.ok(r.err[0].includes('is not valid JSON'));
  assert.equal(run().code, 2);
  assert.equal(run('publish', SMALL).code, 2);
  assert.equal(run('check', SMALL, '--fast').code, 2);
  assert.equal(run('build', SMALL).code, 2);
  assert.equal(run('check', SMALL, 'extra').code, 2);
}));

test('a file saved with a byte order mark still loads', () => temp((dir) => {
  const file = join(dir, 'bom.json');
  writeFileSync(file, '﻿' + readFileSync(SMALL, 'utf8'));
  assert.equal(run('check', file).code, 0);
}));

test('stats prints the counts', () => {
  const r = run('stats', SMALL);
  assert.equal(r.code, 0);
  assert.deepEqual(r.out, ['5 runs in 2 projects', 'by verdict:', '     1  Shipped', '     2  Killed', '     1  Finding', '     1  Baseline',
    'by project:', '     3  Leaf spots', '     2  Receipt reader']);
});

test('build writes index.html, identical to render()', () => temp((dir) => {
  const r = run('build', SMALL, '--out', join(dir, 'a', 'b'));
  assert.equal(r.code, 0);
  const html = readFileSync(join(dir, 'a', 'b', 'index.html'), 'utf8');
  assert.equal(html, render(JSON.parse(readFileSync(SMALL, 'utf8'))));
  assert.equal(run('build', SMALL, '--out', join(dir, 'c'), '--no-credit').code, 0);
  assert.ok(!readFileSync(join(dir, 'c', 'index.html'), 'utf8').includes('<footer>'));
}));

test('init writes a starter that passes its own check, and never overwrites', () => temp((dir) => {
  const file = join(dir, 'runs.json');
  assert.equal(run('init', file).code, 0);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), STARTER);
  const checked = validate(STARTER);
  assert.deepEqual(checked.errors, []);
  assert.ok(checked.warnings.every((w) => w.endsWith('is not used by any run')));      // a one-run starter cannot use every verdict
  assert.equal(run('check', file).code, 0);
  assert.equal(run('init', file).code, 2);
}));

test('the command works as a real process, with real exit codes', () => temp((dir) => {
  const cli = at('../runlog.mjs');
  const ok = spawnSync(process.execPath, [cli, 'check', SMALL], { encoding: 'utf8' });
  assert.equal(ok.status, 0);
  assert.ok(ok.stdout.includes('fine. 5 runs'));
  const bad = spawnSync(process.execPath, [cli, 'check', join(dir, 'missing.json')], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.ok(bad.stderr.includes('cannot read'));
}));

test('the portfolio example: 114 runs, no errors, no warnings', () => {
  const log = JSON.parse(readFileSync(PORTFOLIO, 'utf8'));
  assert.deepEqual(validate(log), { errors: [], warnings: [] });
  assert.equal(log.runs.length, 114);
  assert.equal(log.runs.filter((r) => r.verdict === 'killed').length, 35);
  assert.equal(log.runs.filter((r) => r.verdict === 'shipped').length, 26);
});

test('the page in docs/ is the current build of the portfolio example', () => {
  const log = JSON.parse(readFileSync(PORTFOLIO, 'utf8'));
  assert.equal(readFileSync(at('../docs/index.html'), 'utf8'), render(log), 'run: npm run docs');
});
