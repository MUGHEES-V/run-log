# run-log

[![tests](https://github.com/MUGHEES-V/run-log/actions/workflows/test.yml/badge.svg)](https://github.com/MUGHEES-V/run-log/actions/workflows/test.yml)

A log of experiments where every run has a verdict, and a small tool that turns the log into one page. The example is my own log: 114 training runs and experiments across 12 projects, 35 of them killed.

**[Open the live page](https://mughees-v.github.io/run-log/)**

[![The page: 114 runs logged, 35 killed, 26 shipped, with one cell per run in a row per project](media/page.png)](https://mughees-v.github.io/run-log/)

## Why keep one

Most of what I learn on a project comes from runs that did not work, and those are the first to be forgotten. A results table keeps the winner. A log keeps the baseline it beat, the three ideas that lost to it, and the measurement that showed the metric was wrong.

The one rule is that a run is not logged until it has a verdict: shipped, killed, replaced, a finding, a baseline. Writing "killed" next to a week of work is uncomfortable, and that is what makes the log worth reading later.

[![Rows of the log: an id, what was tried, the result, the verdict, with one run opened to show its setup and note](media/rows.png)](https://mughees-v.github.io/run-log/#fs.24)

## The format

One JSON file. You choose the verdicts and what they mean.

```json
{
  "title": "Experiments",
  "verdicts": [
    { "id": "shipped", "label": "Shipped", "means": "in use.", "tone": "good" },
    { "id": "killed", "label": "Killed", "means": "tried and dropped.", "tone": "dropped" },
    { "id": "baseline", "label": "Baseline", "means": "a reference point to compare against." }
  ],
  "projects": [{ "id": "leaf-spots", "name": "Leaf spots" }],
  "runs": [
    {
      "id": "ls.02",
      "project": "leaf-spots",
      "verdict": "killed",
      "title": "Bigger backbone",
      "setup": "ResNet-101, 40 epochs",
      "result": "F1 0.62 on 200 test leaves",
      "note": "One point above ls.01 for ten times the compute. The errors were the same pale spots."
    }
  ]
}
```

| Field of a run | | |
|---|---|---|
| `id` | required | Short and unique, such as `ls.02`. |
| `project`, `verdict` | required | Ids from the two lists above. |
| `title` | required | What was tried. |
| `result` | required | The number, with its unit and its test set. |
| `note` | required | What happened. The id of another run in the text becomes a link to it. |
| `setup` | optional | How it was run. |
| `date` | optional | `2026-12-08`. |
| `links` | optional | A list of `{ "label", "href" }`. |

A verdict's `tone` decides how the page draws it: `good` is filled in, `dropped` is struck through and drops out of line on the wall, anything else is plain. The full rules are in [`schema/runlog.schema.json`](schema/runlog.schema.json). Add `"$schema": "https://mughees-v.github.io/run-log/runlog.schema.json"` at the top of a log and an editor will complete the fields.

## Use it

It needs Node 22 or later and nothing else. There is no package to install.

```
git clone https://github.com/MUGHEES-V/run-log
cd run-log
node runlog.mjs init  my-runs.json              # a starter log
node runlog.mjs check my-runs.json              # is every run complete?
node runlog.mjs stats my-runs.json              # counts by verdict and project
node runlog.mjs build my-runs.json --out site   # writes site/index.html
```

The page is one HTML file with its styles and script inside it. It makes no request to any other server, follows the reader's light or dark setting, and reads fine with scripts off (the filters need them). A link such as `index.html?verdict=killed&project=leaf-spots` opens with those filters set, and `index.html#ls.02` opens that run.

What `check` refuses:

- a run with no verdict, or with a verdict or project that is not in the lists;
- two runs, verdicts or projects with the same id;
- a missing title, result or note;
- a key it does not know, so a typing slip such as `verdit` is caught and not ignored;
- a date that is not a date, and a link that is not a relative or http(s) address.

It warns, without failing, when a note mentions a run that is not in the log, when a verdict is never used and when a project has no runs. `--strict` turns warnings into failures, which is what I use in CI. Exit codes: 0 fine, 1 the log has errors, 2 the file or the command could not be read.

To keep a log honest in a repository, run the check on every push:

```yaml
- run: node runlog.mjs check runs.json --strict
```

## The example

[`examples/portfolio/runs.json`](examples/portfolio/runs.json) is my log, as it is shown on [my site](https://mugheesulhaq.online/runs.html): 114 runs across 12 projects. 26 shipped, 35 were killed, 32 are findings, 7 were replaced by a later run, 6 are results I kept out of production, 5 are baselines and 3 are ties. The runs come from client work, so the clients are not named and each number belongs to the test set named in its run. The page in [`docs/`](docs/) is built from that file, and a test fails if the two drift apart.

[`examples/small/runs.json`](examples/small/runs.json) is a made-up log of five runs that shows every field. None of those runs happened.

## What was run

December 2026, Node 26.13 on Windows 11.

- `node --test`: 40 tests pass. They cover each rule of the check, escaping of every field, the links between runs, the counts on the page, the address-bar filters, the exit codes of the real command, and that the same log always gives the same bytes.
- `node runlog.mjs check examples/portfolio/runs.json --strict`: fine, 114 runs.
- The built page opened in headless Chrome: the filters, a link to a single run, and a 390-pixel-wide screen with no sideways scroll. This check is by hand and is not part of the tests.
- CI runs the tests and the two example checks on Node 22 and 24.

## Limits

- It is a file and a page. There is no database, no search beyond the two filters and no charts.
- The check can see that a run has a verdict and a result. It cannot see whether the result is true.
- Notes are plain text. Only run ids become links.
- A log with thousands of runs would make a long page; mine has 114.

## Licence

MIT. The example log is my own writing and comes under the same licence.
