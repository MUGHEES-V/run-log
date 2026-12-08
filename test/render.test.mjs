import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { esc, linkNote, render } from '../src/render.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const small = () => JSON.parse(read('../examples/small/runs.json'));
const count = (text, part) => text.split(part).length - 1;

test('the page has one row and one wall cell per run', () => {
  const html = render(small());
  assert.equal(count(html, '<details class="run"'), 5);
  assert.equal(count(html, '<a class="c" '), 5);
  assert.equal(count(html, '<section class="run-group"'), 2);
  assert.equal(count(html, '<div class="lane"'), 2);
});

test('the counts on the page are computed from the log', () => {
  const html = render(small());
  assert.ok(html.includes('<dt>Runs logged</dt><dd>5</dd>'));
  assert.ok(html.includes('<div class="n-dropped"><dt>Killed</dt><dd>2</dd></div>'));
  assert.ok(html.includes('<div class="n-good"><dt>Shipped</dt><dd>1</dd></div>'));
  assert.ok(html.includes('data-f="all" aria-pressed="true">All 5</button>'));
  assert.ok(html.includes('data-f="killed" aria-pressed="false">Killed 2</button>'));
  assert.ok(html.includes('<option value="leaf-spots">Leaf spots (3)</option>'));
  assert.ok(html.includes('<p class="rg-meta">3 runs, 1 dropped. An invented classifier for spots on leaves.</p>'));
});

test('a verdict nobody uses gets no button and no legend line', () => {
  const log = small();
  log.verdicts.push({ id: 'tie', label: 'Tie', means: 'no clear difference.' });
  const html = render(log);
  assert.ok(!html.includes('data-f="tie"'));
  assert.ok(!html.includes('<b>Tie:</b>'));
});

test('every field is escaped', () => {
  const log = small();
  const bad = '<script>alert("x")</script> & \'q\'';
  log.title = bad; log.intro = bad;
  log.verdicts[0].label = bad; log.verdicts[0].means = bad;
  log.projects[0].name = bad; log.projects[0].about = bad;
  Object.assign(log.runs[0], { title: bad, setup: bad, result: bad, note: bad });
  log.runs[2].links[0].label = bad;
  const html = render(log);
  const body = html.slice(0, html.lastIndexOf('<script>'));       // everything before the page's own script
  assert.equal(count(body, '<script'), 0);
  assert.ok(!body.includes('alert("x")'));
  assert.ok(body.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;'));
  assert.equal(esc(`<>&"'`), '&lt;&gt;&amp;&quot;&#39;');
});

test('a run id in a note becomes a link to that row, and nothing else does', () => {
  const ids = new Set(['ls.01', 'ls.02']);
  const families = new Set(['ls']);
  assert.equal(linkNote('Beats ls.01. Not ls.09, not xls.01, conf 0.30.', ids, families, 'ls.02'),
    'Beats <a href="#ls.01">ls.01</a>. Not ls.09, not xls.01, conf 0.30.');
  assert.equal(linkNote('This is ls.02 itself.', ids, families, 'ls.02'), 'This is ls.02 itself.');
  assert.equal(linkNote('<b>ls.01</b>', ids, families, 'x'), '&lt;b&gt;<a href="#ls.01">ls.01</a>&lt;/b&gt;');
  const html = render(small());
  assert.ok(html.includes('One point above <a href="#ls.01">ls.01</a> for ten times the compute.'));
});

test('the same log always gives the same bytes, and the page asks nothing of the network', () => {
  const a = render(small());
  assert.equal(a, render(small()));
  assert.ok(!/<link\b|<img\b|src=|@import|url\(/.test(a));
  const outside = [...a.matchAll(/href="(https?:[^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(outside.sort(), ['https://example.org/receipts', 'https://example.org/relabel', 'https://github.com/MUGHEES-V/run-log']);
});

test('the credit line can be left out', () => {
  assert.ok(render(small()).includes('<footer>'));
  assert.ok(!render(small(), { credit: false }).includes('<footer>'));
});

test('optional parts are left out cleanly when a run has none', () => {
  const log = small();
  for (const r of log.runs) { delete r.setup; delete r.date; delete r.links; }
  delete log.intro;
  const html = render(log);
  assert.ok(!html.includes('run-setup"') && !html.includes('<time') && !html.includes('class="run-links"') && !html.includes('class="lede"'));
  assert.ok(!html.slice(0, html.lastIndexOf('<script>')).includes('undefined'));
});

// The page's own script, loaded the way a browser would not: as a module with exports.
const page = (() => {
  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(read('../src/page.js'), sandbox);
  return sandbox.module.exports;
})();

test('the address bar round-trips through the filter state', () => {
  const V = ['shipped', 'killed'];
  const P = ['leaf-spots', 'ocr'];
  const same = (a, b) => assert.deepEqual({ ...a }, b);
  same(page.parseQuery('', V, P), { verdict: 'all', project: 'all' });
  same(page.parseQuery('?verdict=killed&project=ocr', V, P), { verdict: 'killed', project: 'ocr' });
  same(page.parseQuery('?verdict=nonsense&project=%E0%A4%A', V, P), { verdict: 'all', project: 'all' });
  same(page.parseQuery('?project=leaf-spots&x=1&verdict', V, P), { verdict: 'all', project: 'leaf-spots' });
  assert.equal(page.toQuery({ verdict: 'all', project: 'all' }), '');
  assert.equal(page.toQuery({ verdict: 'killed', project: 'all' }), '?verdict=killed');
  assert.equal(page.toQuery({ verdict: 'killed', project: 'ocr' }), '?verdict=killed&project=ocr');
  same(page.parseQuery(page.toQuery({ verdict: 'shipped', project: 'leaf-spots' }), V, P), { verdict: 'shipped', project: 'leaf-spots' });
});

test('a run shows only when both filters allow it', () => {
  assert.equal(page.shows({ verdict: 'all', project: 'all' }, 'killed', 'ocr'), true);
  assert.equal(page.shows({ verdict: 'killed', project: 'all' }, 'killed', 'ocr'), true);
  assert.equal(page.shows({ verdict: 'killed', project: 'all' }, 'shipped', 'ocr'), false);
  assert.equal(page.shows({ verdict: 'killed', project: 'ocr' }, 'killed', 'leaf-spots'), false);
  assert.equal(page.shows({ verdict: 'all', project: 'ocr' }, 'finding', 'ocr'), true);
});

test('the line under the filters', () => {
  assert.equal(page.countLine(5, 5), 'Showing all 5 runs');
  assert.equal(page.countLine(1, 1), 'Showing all 1 run');
  assert.equal(page.countLine(2, 5), 'Showing 2 of 5 runs');
  assert.equal(page.countLine(0, 5), 'No runs match these filters.');
});
