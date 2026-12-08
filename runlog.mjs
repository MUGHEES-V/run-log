#!/usr/bin/env node
// run-log: keep a log of experiments with a verdict on every run, and turn it into one page.
//
//   node runlog.mjs init  runs.json              write a small starter log
//   node runlog.mjs check runs.json [--strict]   check the log; --strict treats warnings as errors
//   node runlog.mjs stats runs.json              counts by verdict and by project
//   node runlog.mjs build runs.json --out site/  check, then write site/index.html
//
// Exit codes: 0 fine, 1 the log has errors, 2 the command or the file could not be read.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from './src/render.mjs';
import { stats, validate } from './src/validate.mjs';

const USAGE = `usage:
  runlog init  <file>
  runlog check <file> [--strict]
  runlog stats <file>
  runlog build <file> --out <folder> [--strict] [--no-credit]`;

export const STARTER = {
  title: 'Experiments',
  intro: 'Every run I logged, including the ones that went nowhere.',
  verdicts: [
    { id: 'shipped', label: 'Shipped', means: 'in use.', tone: 'good' },
    { id: 'killed', label: 'Killed', means: 'tried and dropped.', tone: 'dropped' },
    { id: 'finding', label: 'Finding', means: 'something measured or learned, with nothing to ship.' },
    { id: 'baseline', label: 'Baseline', means: 'a reference point to compare against.' },
  ],
  projects: [{ id: 'first-project', name: 'First project', about: 'One line about the project.' }],
  runs: [
    {
      id: 'fp.01',
      project: 'first-project',
      verdict: 'baseline',
      title: 'What was tried',
      setup: 'How it was run: model, data, settings',
      result: 'The number, with its unit and its test set',
      note: 'What happened, in a few sentences. Mention another run by its id, such as fp.01, and it becomes a link.',
      date: '2026-01-01',
    },
  ],
};

class Problem extends Error {}

function load(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch (e) { throw new Problem(`cannot read ${file}: ${e.code || e.message}`); }
  try { return JSON.parse(text.replace(/^﻿/, '')); } catch (e) { throw new Problem(`${file} is not valid JSON: ${e.message}`); }
}

function report(file, result, strict, out) {
  for (const w of result.warnings) out(`warning: ${w}`);
  for (const e of result.errors) out(`error: ${e}`);
  const bad = result.errors.length + (strict ? result.warnings.length : 0);
  if (bad) out(`${file}: ${result.errors.length} ${result.errors.length === 1 ? 'error' : 'errors'}, ${result.warnings.length} ${result.warnings.length === 1 ? 'warning' : 'warnings'}${strict && result.warnings.length ? ' (strict)' : ''}`);
  return bad === 0;
}

/** Run the command line. Returns the exit code. `out` and `err` receive one line at a time. */
export function main(argv, out = console.log, err = console.error) {
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const outAt = argv.indexOf('--out');
  const outDir = outAt !== -1 ? argv[outAt + 1] : null;
  const args = argv.filter((a, i) => !a.startsWith('--') && (outAt === -1 || i !== outAt + 1));
  const [command, file] = args;
  const known = ['--strict', '--no-credit', '--out'];
  const unknown = [...flags].find((f) => !known.includes(f));
  if (!command || !file || args.length > 2 || unknown || !['init', 'check', 'stats', 'build'].includes(command)) {
    if (unknown) err(`unknown option ${unknown}`);
    err(USAGE);
    return 2;
  }
  const strict = flags.has('--strict');
  try {
    if (command === 'init') {
      if (existsSync(file)) throw new Problem(`${file} already exists; I will not overwrite it`);
      writeFileSync(file, JSON.stringify(STARTER, null, 2) + '\n');
      out(`wrote ${file}`);
      return 0;
    }
    const log = load(file);
    const result = validate(log);
    if (!report(file, result, strict, err)) return 1;
    if (command === 'check') {
      out(`${file}: fine. ${log.runs.length} ${log.runs.length === 1 ? 'run' : 'runs'}, every one with a verdict.`);
      return 0;
    }
    const s = stats(log);
    if (command === 'stats') {
      out(`${s.runs} runs in ${[...s.byProject.values()].filter(Boolean).length} projects`);
      out('by verdict:');
      for (const v of log.verdicts) out(`  ${String(s.byVerdict.get(v.id)).padStart(4)}  ${v.label}`);
      out('by project:');
      for (const p of log.projects) out(`  ${String(s.byProject.get(p.id)).padStart(4)}  ${p.name}`);
      return 0;
    }
    if (!outDir || outDir.startsWith('--')) { err('build needs --out <folder>'); err(USAGE); return 2; }
    mkdirSync(outDir, { recursive: true });
    const target = join(outDir, 'index.html');
    const html = render(log, { credit: !flags.has('--no-credit') });
    writeFileSync(target, html);
    out(`wrote ${target.replace(/\\/g, '/')} (${s.runs} runs, ${Buffer.byteLength(html)} bytes)`);
    return 0;
  } catch (e) {
    if (e instanceof Problem) { err(e.message); return 2; }
    throw e;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}

export const ROOT = dirname(fileURLToPath(import.meta.url));
