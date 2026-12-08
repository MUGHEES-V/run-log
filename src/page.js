// The page's own script: filters, the address bar, and opening the run a link points at.
// The page reads fine without it; only the filters need it.
(function (root) {
  'use strict';

  /** Read ?verdict=..&project=.. from a query string. Unknown values fall back to "all". */
  function parseQuery(search, verdicts, projects) {
    var out = { verdict: 'all', project: 'all' };
    String(search || '').replace(/^\?/, '').split('&').forEach(function (pair) {
      var i = pair.indexOf('=');
      if (i < 1) return;
      var key = pair.slice(0, i), value;
      try { value = decodeURIComponent(pair.slice(i + 1).replace(/\+/g, ' ')); } catch (e) { return; }
      if (key === 'verdict' && verdicts.indexOf(value) !== -1) out.verdict = value;
      if (key === 'project' && projects.indexOf(value) !== -1) out.project = value;
    });
    return out;
  }

  /** The query string for a filter state. Empty when nothing is filtered. */
  function toQuery(state) {
    var parts = [];
    if (state.verdict !== 'all') parts.push('verdict=' + encodeURIComponent(state.verdict));
    if (state.project !== 'all') parts.push('project=' + encodeURIComponent(state.project));
    return parts.length ? '?' + parts.join('&') : '';
  }

  /** Does a run with this verdict and project show under this filter state? */
  function shows(state, verdict, project) {
    return (state.verdict === 'all' || state.verdict === verdict) && (state.project === 'all' || state.project === project);
  }

  /** The line under the filters. */
  function countLine(shown, total) {
    if (shown === total) return 'Showing all ' + total + (total === 1 ? ' run' : ' runs');
    if (shown === 0) return 'No runs match these filters.';
    return 'Showing ' + shown + ' of ' + total + (total === 1 ? ' run' : ' runs');
  }

  var api = { parseQuery: parseQuery, toQuery: toQuery, shows: shows, countLine: countLine };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  if (!root || !root.document) return;

  var d = root.document;
  var box = d.querySelector('[data-runs]');
  if (!box) return;
  var runs = [].slice.call(box.querySelectorAll('details.run'));
  var groups = [].slice.call(box.querySelectorAll('.run-group'));
  var cells = [].slice.call(d.querySelectorAll('.wall .c'));
  var lanes = [].slice.call(d.querySelectorAll('.wall .lane'));
  var buttons = [].slice.call(d.querySelectorAll('.fbtn'));
  var select = d.getElementById('fproj');
  var line = d.querySelector('.fcount');
  var verdicts = buttons.map(function (b) { return b.getAttribute('data-f'); }).filter(function (v) { return v !== 'all'; });
  var projects = groups.map(function (g) { return g.getAttribute('data-project'); });
  var state = parseQuery(root.location.search, verdicts, projects);

  function paint(push) {
    var shown = 0;
    runs.forEach(function (r) {
      var on = shows(state, r.getAttribute('data-verdict'), r.getAttribute('data-project'));
      r.hidden = !on;
      if (on) shown += 1;
    });
    groups.forEach(function (g) {
      g.hidden = !g.querySelector('details.run:not([hidden])');
    });
    lanes.forEach(function (l) {
      l.classList.toggle('off', state.project !== 'all' && l.getAttribute('data-project') !== state.project);
    });
    cells.forEach(function (c) {
      c.classList.toggle('off', state.verdict !== 'all' && c.getAttribute('data-verdict') !== state.verdict);
    });
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-f') === state.verdict)); });
    if (select) select.value = state.project;
    if (line) line.textContent = countLine(shown, runs.length);
    if (push && root.history && root.history.replaceState) {
      root.history.replaceState(null, '', root.location.pathname + toQuery(state) + root.location.hash);
    }
  }

  /** Open the run the address points at, clearing a filter that would hide it. */
  function openTarget() {
    var id = root.location.hash.slice(1);
    if (!id) return;
    var el;
    try { el = d.getElementById(decodeURIComponent(id)); } catch (e) { return; }
    if (!el || !el.classList.contains('run')) return;
    if (!shows(state, el.getAttribute('data-verdict'), el.getAttribute('data-project'))) {
      state = { verdict: 'all', project: 'all' };
      paint(true);
    }
    el.open = true;
    if (el.scrollIntoView) el.scrollIntoView({ block: 'start' });
  }

  buttons.forEach(function (b) {
    b.addEventListener('click', function () { state.verdict = b.getAttribute('data-f'); paint(true); });
  });
  if (select) select.addEventListener('change', function () { state.project = select.value; paint(true); });
  root.addEventListener('hashchange', openTarget);

  paint(false);
  openTarget();
})(typeof window !== 'undefined' ? window : null);
