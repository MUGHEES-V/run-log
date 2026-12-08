import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { idFamily, idMentions, safeHref, stats, validate } from '../src/validate.mjs';

const small = () => JSON.parse(readFileSync(new URL('../examples/small/runs.json', import.meta.url), 'utf8'));
const errorsOf = (change) => { const log = small(); change(log); return validate(log).errors; };
const has = (list, part) => assert.ok(list.some((e) => e.includes(part)), `expected a message containing "${part}" in:\n${list.join('\n')}`);

test('the made-up example is a valid log with no warnings', () => {
  assert.deepEqual(validate(small()), { errors: [], warnings: [] });
});

test('a log that is not an object is refused without throwing', () => {
  for (const bad of [null, [], 'x', 3]) assert.equal(validate(bad).errors.length, 1);
});

test('every run needs a verdict', () => {
  has(errorsOf((l) => { delete l.runs[1].verdict; }), 'run ls.02: has no verdict');
  has(errorsOf((l) => { l.runs[1].verdict = '  '; }), 'run ls.02: has no verdict');
});

test('a verdict or project that is not in the lists is an error', () => {
  has(errorsOf((l) => { l.runs[0].verdict = 'maybe'; }), 'run ls.01: unknown verdict "maybe"');
  has(errorsOf((l) => { l.runs[0].project = 'nowhere'; }), 'run ls.01: unknown project "nowhere"');
});

test('ids must be unique in runs, verdicts and projects', () => {
  has(errorsOf((l) => { l.runs[1].id = 'ls.01'; }), 'two runs share the id "ls.01"');
  has(errorsOf((l) => { l.verdicts[1].id = 'shipped'; }), 'two verdicts share the id "shipped"');
  has(errorsOf((l) => { l.projects[1].id = 'leaf-spots'; }), 'two projects share the id "leaf-spots"');
});

test('each required field of a run is checked by name', () => {
  for (const key of ['project', 'title', 'result', 'note']) {
    has(errorsOf((l) => { delete l.runs[2][key]; }), `run ls.03: "${key}" is missing`);
  }
  assert.deepEqual(errorsOf((l) => { delete l.runs[2].setup; delete l.runs[2].date; delete l.runs[2].links; }), []);
});

test('a misspelt key is caught instead of being ignored', () => {
  has(errorsOf((l) => { l.runs[0].verdit = 'killed'; }), 'run ls.01: unknown key "verdit"');
  has(errorsOf((l) => { l.colour = 'red'; }), 'log: unknown key "colour"');
  has(errorsOf((l) => { l.verdicts[0].color = 'red'; }), 'unknown key "color"');
});

test('ids are lower case with digits, dots, dashes or underscores', () => {
  has(errorsOf((l) => { l.runs[0].id = 'LS 01'; }), 'run 1: "id" must be');
  has(errorsOf((l) => { l.runs[0].id = '<b>'; }), 'run 1: "id" must be');
});

test('dates must be real calendar-shaped dates', () => {
  has(errorsOf((l) => { l.runs[0].date = '5 Jan 2026'; }), 'run ls.01: "date" must look like');
  has(errorsOf((l) => { l.runs[0].date = '2026-13-45'; }), 'run ls.01: "date" must look like');
  assert.deepEqual(errorsOf((l) => { l.runs[0].date = '2026-12-08'; }), []);
});

test('links with a script or data scheme are refused', () => {
  assert.equal(safeHref('https://example.org/a'), true);
  assert.equal(safeHref('notes/run.html#x'), true);
  assert.equal(safeHref('/abs/path'), true);
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', '//evil.example', '', '   ', null]) {
    assert.equal(safeHref(bad), false, String(bad));
  }
  has(errorsOf((l) => { l.runs[2].links[0].href = 'javascript:alert(1)'; }), 'run ls.03: link 1 needs');
  has(errorsOf((l) => { l.projects[1].link = 'javascript:alert(1)'; }), 'project ocr: "link" must be');
});

test('tone is one of three words', () => {
  has(errorsOf((l) => { l.verdicts[0].tone = 'great'; }), 'verdict shipped: "tone" must be one of good, dropped, neutral');
});

test('a note that mentions a run that does not exist gives a warning, not an error', () => {
  const log = small();
  log.runs[1].note = 'Worse than ls.09 and the same as ls.01.';
  const r = validate(log);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, ['run ls.02: the note mentions ls.09, which is not a run in this log']);
});

test('numbers and words that only look a little like ids are left alone', () => {
  const families = new Set(['ls', 'rr']);
  const ids = (text) => idMentions(text, families).map((m) => m.id);
  assert.deepEqual(ids('conf 0.30, lr 1e-4, v2.01, ResNet-18 and YOLOv8-face'), []);
  assert.deepEqual(ids('See ls.02. Also (rr.01), then ls.03; not xls.04 or path/ls.05'), ['ls.02', 'rr.01', 'ls.03']);
  assert.equal(idFamily('fs.01'), 'fs');
  assert.equal(idFamily('exp-2026-07'), 'exp-2026');
  assert.equal(idFamily('alone'), '');
});

test('unused verdicts and empty projects are warnings', () => {
  const log = small();
  log.verdicts.push({ id: 'tie', label: 'Tie', means: 'no clear difference.' });
  log.projects.push({ id: 'empty', name: 'Empty' });
  assert.deepEqual(validate(log).warnings, ['verdict "tie" is not used by any run', 'project "empty" has no runs']);
});

test('an empty list of runs, verdicts or projects is an error', () => {
  has(errorsOf((l) => { l.runs = []; }), '"runs" must be a list with at least one run');
  has(errorsOf((l) => { l.verdicts = []; }), '"verdicts" must be a list');
  has(errorsOf((l) => { delete l.projects; }), '"projects" must be a list');
});

test('stats counts by verdict, project and tone', () => {
  const s = stats(small());
  assert.equal(s.runs, 5);
  assert.deepEqual([...s.byVerdict], [['shipped', 1], ['killed', 2], ['finding', 1], ['baseline', 1]]);
  assert.deepEqual([...s.byProject], [['leaf-spots', 3], ['ocr', 2]]);
  assert.equal(s.good, 1);
  assert.equal(s.dropped, 2);
});

test('the JSON Schema file lists the same keys as the checker', async () => {
  const { LOG_KEYS, VERDICT_KEYS, PROJECT_KEYS, RUN_KEYS, RUN_REQUIRED } = await import('../src/validate.mjs');
  const schema = JSON.parse(readFileSync(new URL('../schema/runlog.schema.json', import.meta.url), 'utf8'));
  const keys = (o) => Object.keys(o.properties).sort();
  assert.deepEqual(keys(schema), [...LOG_KEYS].sort());
  assert.deepEqual(keys(schema.properties.verdicts.items), [...VERDICT_KEYS].sort());
  assert.deepEqual(keys(schema.properties.projects.items), [...PROJECT_KEYS].sort());
  assert.deepEqual(keys(schema.properties.runs.items), [...RUN_KEYS].sort());
  assert.deepEqual([...schema.properties.runs.items.required].sort(), [...RUN_REQUIRED].sort());
});

test('a log may name the schema for an editor, and the copy in docs/ is the same file', () => {
  const log = small();
  log.$schema = 'https://mughees-v.github.io/run-log/runlog.schema.json';
  assert.deepEqual(validate(log), { errors: [], warnings: [] });
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.equal(read('../docs/runlog.schema.json'), read('../schema/runlog.schema.json'));
});
