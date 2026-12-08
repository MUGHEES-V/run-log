// Turn a checked run log into one HTML page. No outside requests: the styles and the script are inlined.

import { readFileSync } from 'node:fs';
import { idFamily, idMentions, stats } from './validate.mjs';

const here = (name) => new URL(name, import.meta.url);
const CSS = readFileSync(here('./page.css'), 'utf8');
const JS = readFileSync(here('./page.js'), 'utf8');

export const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const runsWord = (n) => (n === 1 ? '1 run' : `${n} runs`);

/** Escape a note and turn every mention of another run of this log into a link to its row. */
export function linkNote(note, ids, families, self) {
  let out = '';
  let last = 0;
  for (const m of idMentions(note, families)) {
    if (!ids.has(m.id) || m.id === self) continue;
    out += esc(note.slice(last, m.index)) + `<a href="#${esc(m.id)}">${esc(m.id)}</a>`;
    last = m.index + m.id.length;
  }
  return out + esc(note.slice(last));
}

function runRow(r, verdict, ids, families) {
  const tone = verdict.tone || 'neutral';
  const setup = r.setup ? `<p class="run-setup"><span class="lbl">Setup:</span> ${esc(r.setup)}</p>` : '';
  const date = r.date ? `<p class="run-date"><time datetime="${esc(r.date)}">${esc(r.date)}</time></p>` : '';
  const links = r.links && r.links.length
    ? `<p class="run-links">${r.links.map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`).join(' · ')}</p>` : '';
  return `<details class="run" id="${esc(r.id)}" data-verdict="${esc(r.verdict)}" data-project="${esc(r.project)}" data-tone="${tone}">
<summary><span class="run-sum"><span class="run-id">${esc(r.id)}</span><span class="run-title">${esc(r.title)}</span><span class="run-result">${esc(r.result)}</span><span class="run-verdict">${esc(verdict.label)}</span></span></summary>
<div class="run-body">${setup}<p>${linkNote(r.note, ids, families, r.id)}</p>${links}${date}</div>
</details>`;
}

/**
 * render(log, options) -> HTML text.
 * options.credit: false leaves out the "Made with run-log" line.
 * The output depends only on the log and the options, so the same log always gives the same bytes.
 */
export function render(log, options = {}) {
  const s = stats(log);
  const verdicts = new Map(log.verdicts.map((v) => [v.id, v]));
  const ids = new Set(log.runs.map((r) => r.id));
  const families = new Set([...ids].map(idFamily).filter(Boolean));
  const groups = log.projects
    .map((p) => ({ ...p, runs: log.runs.filter((r) => r.project === p.id) }))
    .filter((g) => g.runs.length);
  const used = log.verdicts.filter((v) => s.byVerdict.get(v.id) > 0);
  const labels = (tone) => used.filter((v) => (v.tone || 'neutral') === tone).map((v) => v.label).join(' or ');

  const counts = [`<div><dt>Runs logged</dt><dd>${s.runs}</dd></div>`];
  if (labels('dropped')) counts.push(`<div class="n-dropped"><dt>${esc(labels('dropped'))}</dt><dd>${s.dropped}</dd></div>`);
  if (labels('good')) counts.push(`<div class="n-good"><dt>${esc(labels('good'))}</dt><dd>${s.good}</dd></div>`);

  const lanes = groups.map((g) => {
    const cells = g.runs.map((r) => {
      const v = verdicts.get(r.verdict);
      return `<a class="c" href="#${esc(r.id)}" data-tone="${v.tone || 'neutral'}" data-verdict="${esc(r.verdict)}" title="${esc(`${r.id}: ${r.title} (${v.label})`)}"><span class="sr">${esc(r.id)}</span></a>`;
    }).join('');
    return `<div class="lane" data-project="${esc(g.id)}"><a class="lane-name" href="#g-${esc(g.id)}">${esc(g.name)}</a><span class="lane-cells">${cells}</span></div>`;
  }).join('\n');

  const legend = used.map((v) => `<li data-tone="${v.tone || 'neutral'}"><b>${esc(v.label)}:</b> ${esc(v.means)}</li>`).join('\n');
  const buttons = [`<button class="fbtn" type="button" data-f="all" aria-pressed="true">All ${s.runs}</button>`]
    .concat(used.map((v) => `<button class="fbtn" type="button" data-f="${esc(v.id)}" aria-pressed="false">${esc(v.label)} ${s.byVerdict.get(v.id)}</button>`))
    .join('');
  const options_ = ['<option value="all">All projects</option>']
    .concat(groups.map((g) => `<option value="${esc(g.id)}">${esc(g.name)} (${g.runs.length})</option>`)).join('');

  const sections = groups.map((g) => {
    const dropped = g.runs.filter((r) => (verdicts.get(r.verdict).tone || 'neutral') === 'dropped').length;
    const about = [g.about ? esc(g.about) : '', g.link ? `<a href="${esc(g.link)}">Read more<span class="sr"> about ${esc(g.name)}</span></a>` : '']
      .filter(Boolean).join(' ');
    return `<section class="run-group" data-project="${esc(g.id)}" id="g-${esc(g.id)}">
<h2>${esc(g.name)}</h2>
<p class="rg-meta">${runsWord(g.runs.length)}${dropped ? `, ${dropped} dropped` : ''}.${about ? ' ' + about : ''}</p>
<div class="runs">
${g.runs.map((r) => runRow(r, verdicts.get(r.verdict), ids, families)).join('\n')}
</div>
</section>`;
  }).join('\n');

  const credit = options.credit === false ? ''
    : '<footer><p>Made with <a href="https://github.com/MUGHEES-V/run-log">run-log</a>.</p></footer>\n';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(log.title)}</title>
<meta name="description" content="${esc(`${log.title}: ${runsWord(s.runs)} across ${groups.length} ${groups.length === 1 ? 'project' : 'projects'}, each with a verdict.`)}">
<style>
${CSS}</style>
</head>
<body>
<main>
<header class="head">
<h1>${esc(log.title)}</h1>
${log.intro ? `<p class="lede">${esc(log.intro)}</p>\n` : ''}<dl class="counts">${counts.join('')}</dl>
</header>
<figure class="wall" aria-label="One cell per run, one row per project">
${lanes}
</figure>
<ul class="legend">
${legend}
</ul>
<div class="filters" role="group" aria-label="Filter the log">${buttons}<label class="sr" for="fproj">Project</label><select id="fproj">${options_}</select></div>
<p class="fcount" aria-live="polite"></p>
<div data-runs>
${sections}
</div>
</main>
${credit}<script>
${JS}</script>
</body>
</html>
`;
}
