// Check a run log. Returns { errors, warnings }: a log with errors is not built.

const ID = /^[a-z0-9][a-z0-9._-]*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TONES = ['good', 'dropped', 'neutral'];

export const LOG_KEYS = ['$schema', 'title', 'intro', 'verdicts', 'projects', 'runs'];      // $schema is for editors
export const VERDICT_KEYS = ['id', 'label', 'means', 'tone'];
export const PROJECT_KEYS = ['id', 'name', 'about', 'link'];
export const RUN_KEYS = ['id', 'project', 'verdict', 'title', 'setup', 'result', 'note', 'date', 'links'];
export const RUN_REQUIRED = ['id', 'project', 'verdict', 'title', 'result', 'note'];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim().length > 0;

/** A link may be relative or http(s). Anything with another scheme (javascript:, data:) is refused. */
export function safeHref(href) {
  if (typeof href !== 'string' || !href.trim()) return false;
  const h = href.trim();
  if (/^https?:\/\//i.test(h)) return true;
  return !/^[a-z][a-z0-9+.-]*:/i.test(h) && !h.startsWith('//');
}

/** The part of a run id before its last separator: "fs" for "fs.01". Empty when there is none. */
export function idFamily(id) {
  const m = /^(.*)[._-][^._-]+$/.exec(id);
  return m ? m[1] : '';
}

/** Every token in a text that looks like a run id of this log (same family as a real id). */
export function idMentions(text, families) {
  const found = [];
  for (const m of String(text).matchAll(/[a-z0-9][a-z0-9._-]*[a-z0-9]/g)) {
    const before = m.index > 0 ? text[m.index - 1] : '';
    if (/[A-Za-z0-9_/]/.test(before)) continue;
    if (families.has(idFamily(m[0])) && /[._-]\d+$/.test(m[0])) found.push({ id: m[0], index: m.index });
  }
  return found;
}

function unknownKeys(obj, allowed, where, errors) {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) errors.push(`${where}: unknown key "${k}" (allowed: ${allowed.join(', ')})`);
  }
}

export function validate(log) {
  const errors = [];
  const warnings = [];
  if (!isObject(log)) return { errors: ['the log must be a JSON object'], warnings };

  unknownKeys(log, LOG_KEYS, 'log', errors);
  if (!isText(log.title)) errors.push('log: "title" is missing');
  if (log.intro !== undefined && typeof log.intro !== 'string') errors.push('log: "intro" must be text');

  // Verdicts.
  const verdicts = new Map();
  if (!Array.isArray(log.verdicts) || log.verdicts.length === 0) {
    errors.push('log: "verdicts" must be a list with at least one verdict');
  } else {
    log.verdicts.forEach((v, i) => {
      const where = `verdict ${i + 1}`;
      if (!isObject(v)) return errors.push(`${where}: must be an object`);
      unknownKeys(v, VERDICT_KEYS, where, errors);
      if (!isText(v.id) || !ID.test(v.id)) return errors.push(`${where}: "id" must be lower case letters, digits, dots or dashes`);
      if (verdicts.has(v.id)) return errors.push(`two verdicts share the id "${v.id}"`);
      if (!isText(v.label)) errors.push(`verdict ${v.id}: "label" is missing`);
      if (!isText(v.means)) errors.push(`verdict ${v.id}: "means" is missing (one line saying when this verdict applies)`);
      if (v.tone !== undefined && !TONES.includes(v.tone)) errors.push(`verdict ${v.id}: "tone" must be one of ${TONES.join(', ')}`);
      verdicts.set(v.id, v);
    });
  }

  // Projects.
  const projects = new Map();
  if (!Array.isArray(log.projects) || log.projects.length === 0) {
    errors.push('log: "projects" must be a list with at least one project');
  } else {
    log.projects.forEach((p, i) => {
      const where = `project ${i + 1}`;
      if (!isObject(p)) return errors.push(`${where}: must be an object`);
      unknownKeys(p, PROJECT_KEYS, where, errors);
      if (!isText(p.id) || !ID.test(p.id)) return errors.push(`${where}: "id" must be lower case letters, digits, dots or dashes`);
      if (projects.has(p.id)) return errors.push(`two projects share the id "${p.id}"`);
      if (!isText(p.name)) errors.push(`project ${p.id}: "name" is missing`);
      if (p.about !== undefined && typeof p.about !== 'string') errors.push(`project ${p.id}: "about" must be text`);
      if (p.link !== undefined && !safeHref(p.link)) errors.push(`project ${p.id}: "link" must be a relative or http(s) address`);
      projects.set(p.id, p);
    });
  }

  // Runs.
  const runs = new Map();
  if (!Array.isArray(log.runs) || log.runs.length === 0) {
    errors.push('log: "runs" must be a list with at least one run');
    return { errors, warnings };
  }
  log.runs.forEach((r, i) => {
    const where = `run ${i + 1}`;
    if (!isObject(r)) return errors.push(`${where}: must be an object`);
    if (!isText(r.id) || !ID.test(r.id)) return errors.push(`${where}: "id" must be lower case letters, digits, dots or dashes`);
    const name = `run ${r.id}`;
    if (runs.has(r.id)) return errors.push(`two runs share the id "${r.id}"`);
    runs.set(r.id, r);
    unknownKeys(r, RUN_KEYS, name, errors);
    for (const k of RUN_REQUIRED) {
      if (!isText(r[k])) errors.push(k === 'verdict' ? `${name}: has no verdict. Every run needs one` : `${name}: "${k}" is missing`);
    }
    if (isText(r.verdict) && !verdicts.has(r.verdict)) errors.push(`${name}: unknown verdict "${r.verdict}"`);
    if (isText(r.project) && !projects.has(r.project)) errors.push(`${name}: unknown project "${r.project}"`);
    if (r.setup !== undefined && typeof r.setup !== 'string') errors.push(`${name}: "setup" must be text`);
    if (r.date !== undefined && !(typeof r.date === 'string' && DATE.test(r.date) && !Number.isNaN(Date.parse(r.date)))) {
      errors.push(`${name}: "date" must look like 2026-12-08`);
    }
    if (r.links !== undefined) {
      if (!Array.isArray(r.links)) errors.push(`${name}: "links" must be a list`);
      else r.links.forEach((l, j) => {
        if (!isObject(l) || !isText(l.label) || !safeHref(l.href)) errors.push(`${name}: link ${j + 1} needs a "label" and a relative or http(s) "href"`);
      });
    }
  });

  // Mentions of other runs in the notes, and things nobody uses.
  const families = new Set([...runs.keys()].map(idFamily).filter(Boolean));
  for (const r of runs.values()) {
    for (const m of idMentions(r.note || '', families)) {
      if (!runs.has(m.id)) warnings.push(`run ${r.id}: the note mentions ${m.id}, which is not a run in this log`);
    }
  }
  const usedVerdicts = new Set([...runs.values()].map((r) => r.verdict));
  for (const id of verdicts.keys()) if (!usedVerdicts.has(id)) warnings.push(`verdict "${id}" is not used by any run`);
  const usedProjects = new Set([...runs.values()].map((r) => r.project));
  for (const id of projects.keys()) if (!usedProjects.has(id)) warnings.push(`project "${id}" has no runs`);

  return { errors, warnings };
}

/** Counts for the page and for `runlog stats`. Call only on a log that passed validate(). */
export function stats(log) {
  const count = (list, key) => {
    const out = new Map(list.map((x) => [x.id, 0]));
    for (const r of log.runs) out.set(r[key], (out.get(r[key]) || 0) + 1);
    return out;
  };
  const byVerdict = count(log.verdicts, 'verdict');
  const byProject = count(log.projects, 'project');
  const tone = (t) => log.verdicts.filter((v) => (v.tone || 'neutral') === t).reduce((n, v) => n + byVerdict.get(v.id), 0);
  return { runs: log.runs.length, byVerdict, byProject, good: tone('good'), dropped: tone('dropped') };
}
