/* ==========================================================================
   app.js — routing, rendering, and the LICENSE file generator
   No build step, no dependencies, no network. Plain scripts so the page also
   works when opened straight off disk with file://
   ========================================================================== */
(function () {
'use strict';

const LICENSES  = window.LICENSES;
const TERMS     = window.TERMS;
const QUESTIONS = window.QUESTIONS;
const TEXTS     = window.LICENSE_TEXTS;
const byId      = Object.fromEntries(LICENSES.map(l => [l.id, l]));

/* ------------------------------------------------------------------ utils */
const $  = (s, r) => (r || document).querySelector(s);
const app = $('#app');
const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const FAMILY_LABEL = {
  'permissive': 'Permissive', 'public-domain': 'Public domain', 'weak-copyleft': 'Weak copyleft',
  'strong-copyleft': 'Strong copyleft', 'network-copyleft': 'Network copyleft',
  'source-available': 'Source available', 'content': 'Content', 'data': 'Data',
  'font': 'Font', 'hardware': 'Hardware',
};
const COPYLEFT_LABEL = {
  none: 'None', file: 'Per file', library: 'Per library', project: 'Whole project', network: 'Whole project + network use',
};
const PATENT_LABEL = { explicit: 'Express grant', implicit: 'Implied only', none: 'None granted' };
const KIND_LABEL = { code: 'Code', docs: 'Documentation', media: 'Media', data: 'Data', font: 'Fonts', hardware: 'Hardware' };

const famChip = l => `<span class="fam" style="color:var(--f-${l.family})">${esc(FAMILY_LABEL[l.family])}</span>`;
const osiBadge = l => l.osi
  ? '<span class="badge osi" title="Approved by the Open Source Initiative">OSI</span>'
  : '<span class="badge noosi" title="Not approved by the Open Source Initiative">not OSI</span>';

/* Group into [key, items[]] pairs, biggest group first. */
function groupBy(arr, keyFn) {
  const m = new Map();
  for (const x of arr) {
    const k = keyFn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1900);
}
function copy(text) {
  const done = () => toast('Copied to clipboard');
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(done, () => fallback());
  } else fallback();
  function fallback() {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('Copy failed — select the text manually'); }
    ta.remove();
  }
}
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Downloaded ' + name);
}

/* ------------------------------------------------------------------ state */
const DEFAULTS = {
  answers: {}, step: 0, compare: [],
  holder: '', year: String(new Date().getFullYear()), project: '', url: '',
  changeDate: '', changeLicense: 'Apache License, Version 2.0', useGrant: 'None',
  fontName: '',
  theme: null,
  filters: { kind: 'all', family: 'all', osi: 'all', copyleft: 'all', q: '' },
};
let S = load();
function load() {
  try {
    const raw = localStorage.getItem('license-selector');
    return raw ? Object.assign({}, DEFAULTS, JSON.parse(raw)) : Object.assign({}, DEFAULTS);
  } catch (e) { return Object.assign({}, DEFAULTS); }
}
function save() {
  try { localStorage.setItem('license-selector', JSON.stringify(S)); } catch (e) { /* private mode */ }
}

/* ------------------------------------------------------------------ theme */
function applyTheme() {
  const t = S.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = t;
}
$('#theme').onclick = () => {
  S.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  save(); applyTheme();
};
applyTheme();

/* ==========================================================================
   LICENSE text generation
   ========================================================================== */
function rawText(id) {
  const key = (TEXTS.alias && TEXTS.alias[id]) || id;
  return TEXTS.texts[key] || null;
}

/* Some SPDX texts deliberately omit the header block you are supposed to add
   yourself. Rebuild those so the generated file is actually complete. */
function prefixFor(l, v) {
  const holder = v.holder || '<your name or organisation>';
  const year   = v.year   || new Date().getFullYear();
  if (l.id === 'OFL-1.1') {
    const font = v.fontName || v.project || '<Font Name>';
    const site = v.url ? ' (' + v.url + ')' : '';
    return `Copyright (c) ${year}, ${holder}${site},\nwith Reserved Font Name "${font}".\n\n`;
  }
  if (l.id === 'BUSL-1.1') {
    return [
      'Parameters', '',
      'Licensor:             ' + holder,
      'Licensed Work:        ' + (v.project || '<project name>') + '\n' +
      '                      The Licensed Work is (c) ' + year + ' ' + holder,
      'Additional Use Grant: ' + (v.useGrant || 'None'),
      'Change Date:          ' + (v.changeDate || '<YYYY-MM-DD, at most four years after release>'),
      'Change License:       ' + (v.changeLicense || 'Apache License, Version 2.0'),
      '', 'For information about alternative licensing arrangements for the Licensed',
      'Work, please contact ' + holder + '.', '',
      '-----------------------------------------------------------------------------',
      '', '',
    ].join('\n');
  }
  if (l.id === 'Elastic-2.0') {
    return `Copyright (c) ${year} ${holder}\n\n`;
  }
  if (l.family === 'content' || l.family === 'data') {
    return `${v.project || 'This work'} is copyright (c) ${year} ${holder}\nand is licensed under the terms below.\n\n`;
  }
  return '';
}

/* A few SPDX texts are the license *as applied to its original project* rather
   than a reusable template — ISC carries Internet Systems Consortium's own
   copyright lines, PostgreSQL carries the Regents of the University of
   California. Shipping those verbatim would credit the wrong party, so they
   get rewritten into the generic form the licenses are normally reused in. */
function rewriteFor(l, t, holder, year) {
  const HOLDER = holder.toUpperCase();

  if (l.id === 'ISC') {
    return t
      .replace(/^ISC License:\n+/, '')
      .replace(/^Copyright \(c\) 2004-2010 by Internet Systems Consortium, Inc\. \("ISC"\)\nCopyright \(c\) 1995-2003 by Internet Software Consortium$/m,
               `Copyright (c) ${year} ${holder}`)
      .replace(/\bISC DISCLAIMS\b/, 'THE AUTHOR DISCLAIMS')
      .replace(/\bSHALL ISC BE LIABLE\b/, 'SHALL THE AUTHOR BE LIABLE');
  }

  if (l.id === 'PostgreSQL') {
    return t
      .replace(/^PostgreSQL Database Management System\n\(formerly known as Postgres, then as Postgres95\)\n+Portions Copyright \(c\) [^\n]+\n+Portions Copyright \(c\) [^\n]+$/m,
               `Copyright (c) ${year}, ${holder}`)
      .replace(/THE UNIVERSITY OF CALIFORNIA/g, HOLDER);
  }

  if (l.id === '0BSD') {
    // 0BSD's text uses bare uppercase tokens rather than angle brackets.
    return t.replace(/^Copyright \(C\) YEAR by AUTHOR EMAIL$/m, `Copyright (C) ${year} by ${holder}`);
  }

  if (l.id === 'WTFPL') {
    // Sam Hocevar's line is the copyright in the license *document* and has to
    // stay. Yours goes above it.
    return `Copyright (C) ${year} ${holder}\n\n` + t;
  }

  return t;
}

function fillText(l, v) {
  let t = rawText(l.id);
  if (!t) return null;
  const holder = v.holder || '<your name or organisation>';
  const year   = v.year   || String(new Date().getFullYear());

  const subs = [
    [/<year>|<Year>|<YEAR>|\[yyyy\]|\[year\]/g, year],
    [/<copyright holders>|<COPYRIGHT HOLDER>|<owner>|<Owner Organization Name>|\[name of copyright owner\]|\[fullname\]|\[name of author\]/g, holder],
    [/<Name of Development Group, Name of Institution>/g, holder],
    [/<Name of Development Group>|<Name of Institution>/g, holder],
    [/<URL for Development Group\/Institution>/g, v.url || 'https://example.org'],
  ];
  for (const [re, val] of subs) t = t.replace(re, val);
  t = rewriteFor(l, t, holder, year);
  return prefixFor(l, v) + t;
}

/* The SPDX short identifier line for source files. */
function headerSnippet(l) {
  const c = l.family === 'public-domain' && !l.attribution ? '' : `// Copyright (c) ${S.year || new Date().getFullYear()} ${S.holder || 'Your Name'}\n`;
  return c + `// SPDX-License-Identifier: ${l.id}`;
}

/* GPL-family projects conventionally carry a longer notice in each file, and
   the -only / -or-later choice lives there rather than in the LICENSE file. */
function gplNotice(l) {
  if (!/^(A?GPL|LGPL)/.test(l.id)) return null;
  const orLater = l.id.endsWith('-or-later');
  const name = l.id.startsWith('AGPL') ? 'GNU Affero General Public License'
             : l.id.startsWith('LGPL') ? 'GNU Lesser General Public License'
             : 'GNU General Public License';
  const ver = l.id.match(/(\d\.\d)/)[1];
  const holder = S.holder || 'Your Name';
  const year = S.year || new Date().getFullYear();
  const proj = S.project || 'This program';
  const clause = orLater
    ? `either version ${ver} of the License, or\n(at your option) any later version.`
    : `version ${ver} of the License only.`;
  return `${proj}
Copyright (C) ${year} ${holder}

This program is free software: you can redistribute it and/or modify
it under the terms of the ${name} as published by
the Free Software Foundation, ${clause}

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
${name} for more details.

You should have received a copy of the ${name}
along with this program.  If not, see <https://www.gnu.org/licenses/>.`;
}

function noticeFile(l) {
  if (!l.noticeFile) return null;
  return `${S.project || 'Project Name'}
Copyright ${S.year || new Date().getFullYear()} ${S.holder || 'Your Name'}

This product includes software developed at
${S.holder || 'Your Organisation'}${S.url ? ' (' + S.url + ')' : ''}.`;
}

/* ==========================================================================
   Views
   ========================================================================== */

/* ------------------------------------------------------------- 1. wizard */
function visibleQuestions() {
  return QUESTIONS.filter(q => !q.when || q.when(S.answers));
}

function viewWizard() {
  const qs = visibleQuestions();
  if (S.step >= qs.length) return viewResults(qs);
  const q = qs[Math.max(0, Math.min(S.step, qs.length - 1))];
  const chosen = S.answers[q.id];

  /* The question set adapts to earlier answers, so the total is unknown until
     the first one is in. Show a bare "Question 1" rather than a count that
     leaps from 4 to 11 the moment they click. */
  const known = S.step > 0;

  app.className = 'narrow';
  app.innerHTML = `
    ${known ? `<div class="progress">${qs.map((_, i) =>
      `<i class="${i < S.step ? 'done' : i === S.step ? 'now' : ''}"></i>`).join('')}</div>` : ''}
    <div class="q-step">Question ${S.step + 1}${known ? ` of ${qs.length}` : ''}</div>
    <h1 class="q-title">${esc(q.title)}</h1>
    ${q.help ? `<p class="q-help">${esc(q.help)}</p>` : ''}
    <div class="opts">
      ${q.options.map(o => `
        <button class="opt ${chosen === o.v ? 'sel' : ''}" data-pick="${esc(o.v)}">
          <b>${esc(o.label)}</b>
          ${o.hint ? `<span>${esc(o.hint)}</span>` : ''}
        </button>`).join('')}
    </div>
    <div class="wizard-nav">
      <button class="btn" data-back ${S.step === 0 ? 'disabled' : ''}>Back</button>
      <button class="btn primary" data-next ${chosen == null ? 'disabled' : ''}>
        ${S.step === qs.length - 1 ? 'See recommendations' : 'Next'}
      </button>
      ${Object.keys(S.answers).length ? '<button class="btn ghost" data-reset>Start over</button>' : ''}
      <span class="dim small" style="margin-left:auto">Answers are kept in this browser only.</span>
    </div>`;

  app.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
    S.answers[q.id] = b.dataset.pick; save();
    S.step = Math.min(S.step + 1, visibleQuestions().length);
    save(); render();
  });
  $('[data-back]').onclick = () => { S.step = Math.max(0, S.step - 1); save(); render(); };
  $('[data-next]').onclick = () => { S.step = S.step + 1; save(); render(); };
  const r = $('[data-reset]');
  if (r) r.onclick = () => { S.answers = {}; S.step = 0; save(); render(); };
}

function viewResults(qs) {
  const { ranked, excluded, notes } = window.evaluate(S.answers);
  const top = ranked[0];

  /* GPL-3.0-only and GPL-3.0-or-later always score within a point of each
     other, so showing both just wastes a slot. Keep the higher-ranked one and
     mention the variant on its detail page instead. */
  const stem = id => id.replace(/-(only|or-later)$/, '');
  const seen = new Set(top ? [stem(top.license.id)] : []);
  const rest = ranked.slice(1).filter(r => {
    const k = stem(r.license.id);
    if (seen.has(k)) return false;
    seen.add(k); return true;
  }).slice(0, 4);

  /* Relative match, purely for the bar width — the raw points are an internal
     detail and would imply a precision this does not have. */
  const lo = ranked.length ? ranked[ranked.length - 1].score : 0;
  const span = Math.max(1, top ? top.score - lo : 1);
  const bar = r => {
    const pct = Math.max(6, Math.round(100 * (r.score - lo) / span));
    return `<span class="matchbar" title="Relative match"><i style="width:${pct}%"></i></span>`;
  };

  /* "Why not this one?" should be specific. The scorer emits two boilerplate
     cons that apply to whole classes of license; if those are all a runner-up
     has, its own curated drawback says more. */
  const GENERIC = /^(Rarely used|Unfamiliar licenses|Widely used)/;
  const whyNot = r => r.cons.find(c => !GENERIC.test(c)) || r.license.watchOut[0] || r.cons[0] || r.license.tldr;
  app.className = '';

  if (!top) {
    app.innerHTML = `<div class="empty"><h1>No license fits every constraint</h1>
      <p class="lede">Your answers rule out everything in the catalogue. Loosen one of them — most often it is the combination of "must be OSI-approved" with a restriction on commercial use.</p>
      <button class="btn primary" data-reset>Start over</button></div>`;
    $('[data-reset]').onclick = () => { S.answers = {}; S.step = 0; save(); render(); };
    return;
  }

  const answerSummary = qs.filter(q => S.answers[q.id]).map(q => {
    const o = q.options.find(x => x.v === S.answers[q.id]);
    return `<tr><td class="muted">${esc(q.title)}</td><td>${esc(o ? o.label : '')}</td></tr>`;
  }).join('');

  app.innerHTML = `
    <div class="page-head">
      <h1>Your recommendation</h1>
      <p class="lede">Ranked by how well each license matches your answers. Every line below is a consequence of something you chose — nothing here is a black box.</p>
    </div>

    <div class="rec top">
      <div class="rec-rank">Best match</div>
      <h2><a href="#/license/${esc(top.license.id)}" style="color:inherit">${esc(top.license.name)}</a>
        <span class="spdx">${esc(top.license.id)}</span> ${famChip(top.license)} ${osiBadge(top.license)}</h2>
      <p class="lede" style="margin-top:10px">${esc(top.license.tldr)}</p>
      <ul class="reasons">
        ${top.pros.slice(0, 6).map(p => `<li class="pro">${esc(p)}</li>`).join('')}
        ${top.cons.slice(0, 4).map(c => `<li class="con">${esc(c)}</li>`).join('')}
      </ul>
      ${top.license.watchOut[0] ? `<div class="callout warn" style="margin-top:16px">
        <b>The trade-off you are accepting:</b> ${esc(top.license.watchOut[0])}</div>` : ''}
      <div class="btn-row" style="margin-top:18px">
        <a class="btn primary" href="#/license/${esc(top.license.id)}">Get the LICENSE file</a>
        <button class="btn" data-cmp>Compare the top ${Math.min(4, ranked.length)}</button>
      </div>
    </div>

    <div class="section">
      <h2>Also worth considering</h2>
      <p class="lede">Close alternatives, with the specific thing each one trades away.</p>
      <div class="runners">
        ${rest.map(r => `
          <div class="runner">
            <div class="runner-name">
              <a href="#/license/${esc(r.license.id)}">${esc(r.license.name)}</a>
              <span class="spdx">${esc(r.license.id)}</span> ${famChip(r.license)}
            </div>
            <div class="score">${bar(r)}</div>
            <p>${esc(whyNot(r))}</p>
          </div>`).join('')}
      </div>
    </div>

    ${notes.length ? `<div class="section">
      <h2>Things to handle regardless of which you pick</h2>
      <div style="display:grid;gap:10px;margin-top:14px">
        ${notes.map(n => `<div class="callout"><b>${esc(n.q)}</b><br>${esc(n.text)}</div>`).join('')}
      </div></div>` : ''}

    ${excluded.length ? `<div class="section">
      <h2>Ruled out</h2>
      <p class="lede">${excluded.length} license${excluded.length === 1 ? '' : 's'} eliminated by a hard constraint rather than by scoring, grouped by reason.</p>
      <div class="tablewrap"><table>
        <thead><tr><th style="width:38%">Why</th><th>Licenses</th></tr></thead>
        <tbody>${groupBy(excluded, e => e.excluded).map(([reason, items]) => `<tr>
          <td class="muted">${esc(reason)}</td>
          <td>${items.map(e => `<a class="pill" href="#/license/${esc(e.license.id)}">${esc(e.license.id)}</a>`).join(' ')}</td>
        </tr>`).join('')}</tbody>
      </table></div></div>` : ''}

    <div class="section">
      <h2>What you told me</h2>
      <div class="tablewrap" style="margin-top:14px"><table><tbody>${answerSummary}</tbody></table></div>
      <div class="btn-row" style="margin-top:14px">
        <button class="btn" data-edit>Change an answer</button>
        <button class="btn ghost" data-reset>Start over</button>
      </div>
    </div>`;

  $('[data-cmp]').onclick = () => {
    S.compare = [top, ...rest].map(r => r.license.id).slice(0, 4);
    save(); location.hash = '#/compare';
  };
  $('[data-edit]').onclick = () => { S.step = Math.max(0, qs.length - 1); save(); render(); };
  $('[data-reset]').onclick = () => { S.answers = {}; S.step = 0; save(); render(); };
}

/* ---------------------------------------------------------------- 2. map */
function viewMap() {
  app.className = '';
  app.innerHTML = `
    <div class="page-head">
      <h1>The decision map</h1>
      <p class="lede">Five axes cover essentially every open source licensing decision. The wizard walks these in order; this page shows the whole space at once, so you can see what a given answer costs you before you commit to it.</p>
    </div>
    ${window.MAP.map(ax => `
      <div class="axis">
        <h2>${esc(ax.axis)}</h2>
        <p class="why">${esc(ax.why)}</p>
        <div class="branches">
          ${ax.branches.map(b => `
            <div class="branch">
              <div class="branch-l"><b>${esc(b.label)}</b><span>${esc(b.leads)}</span></div>
              <div class="branch-r">${b.ids.map(id => byId[id]
                ? `<a class="pill" href="#/license/${esc(id)}">${esc(id)}</a>`
                : '').join('')}</div>
            </div>`).join('')}
        </div>
      </div>`).join('')}

    <div class="section">
      <h2>The three traps</h2>
      <p class="lede">Almost every licensing problem people run into is one of these.</p>
      <div style="display:grid;gap:12px;margin-top:14px">
        <div class="callout warn"><b>Inbound decides outbound.</b> If you link GPL code into your project, the combined work must go out under the GPL. Your preference is irrelevant. Scan your dependency tree before you choose, not after.</div>
        <div class="callout warn"><b>Relicensing later needs everyone's consent.</b> Once other people have contributed, you cannot change the license without permission from each of them, unless you collected a CLA or copyright assignment up front. Decide now or set up a CLA now.</div>
        <div class="callout warn"><b>"Source available" is not open source.</b> BUSL, SSPL, Elastic and the PolyForm licenses all restrict who may use the software or how. That is a legitimate business choice, but calling it open source is not, and distributions and registries will treat the project as proprietary.</div>
      </div>
    </div>

    <div class="section">
      <h2>Exceptions</h2>
      <p class="lede">Standard riders attached to a license with SPDX's <code>WITH</code> operator. They usually exist to solve a linking problem copyleft would otherwise create.</p>
      <div class="tablewrap" style="margin-top:14px"><table>
        <thead><tr><th>SPDX expression</th><th>What it does</th><th>When you would use it</th></tr></thead>
        <tbody>${window.EXCEPTIONS.map(x => `<tr>
          <td class="mono" style="white-space:nowrap">${esc(x.expr)}</td>
          <td>${esc(x.tldr)}</td>
          <td class="muted">${esc(x.useWhen)}</td></tr>`).join('')}</tbody>
      </table></div>
    </div>`;
}

/* ------------------------------------------------------------- 3. browse */
function viewBrowse() {
  const f = S.filters;
  const q = f.q.trim().toLowerCase();
  const list = LICENSES.filter(l =>
    (f.kind === 'all' || l.kinds.includes(f.kind)) &&
    (f.family === 'all' || l.family === f.family) &&
    (f.osi === 'all' || (f.osi === 'yes' ? l.osi : !l.osi)) &&
    (f.copyleft === 'all' || l.copyleft === f.copyleft) &&
    (!q || (l.id + ' ' + l.name + ' ' + (l.aka || []).join(' ') + ' ' + l.tldr + ' ' + (l.usedBy || []).join(' ')).toLowerCase().includes(q))
  ).sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name));

  const sel = (name, opts, cur) =>
    `<select data-f="${name}">${opts.map(([v, t]) =>
      `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;

  app.className = '';
  app.innerHTML = `
    <div class="page-head">
      <h1>Catalogue</h1>
      <p class="lede">${LICENSES.length} licenses, including the source-available ones that are not open source — you should be able to see what you are rejecting, not just what you are choosing.</p>
    </div>
    <div class="filters">
      <input type="search" data-f="q" placeholder="Search name, use, or project…" value="${esc(f.q)}">
      ${sel('kind', [['all','Anything'],['code','Code'],['docs','Documentation'],['media','Media'],['data','Data'],['font','Fonts'],['hardware','Hardware']], f.kind)}
      ${sel('family', [['all','Any family'],...Object.entries(FAMILY_LABEL)], f.family)}
      ${sel('copyleft', [['all','Any reach'],['none','No copyleft'],['file','Per file'],['library','Per library'],['project','Whole project'],['network','Network']], f.copyleft)}
      ${sel('osi', [['all','OSI or not'],['yes','OSI-approved only'],['no','Not OSI-approved']], f.osi)}
      <button class="btn sm ghost" data-clear>Clear</button>
      <span class="dim small" style="margin-left:auto">${list.length} shown</span>
    </div>
    ${list.length ? `<div class="grid">${list.map(l => `
      <div class="lcard">
        <div class="lcard-head">
          <h3><a href="#/license/${esc(l.id)}">${esc(l.name)}</a></h3>
          <button class="cmp-btn ${S.compare.includes(l.id) ? 'on' : ''}" data-cmp="${esc(l.id)}"
            title="Add to comparison">${S.compare.includes(l.id) ? '✓' : '+'}</button>
        </div>
        <div class="chips">${famChip(l)} ${osiBadge(l)}</div>
        <p class="tldr">${esc(l.tldr)}</p>
        <div class="lcard-foot">
          <span class="mono">${esc(l.id)}</span>
          <span>·</span><span>${esc(l.reading)}</span>
          <span>·</span><span>${esc(PATENT_LABEL[l.patent])}</span>
        </div>
      </div>`).join('')}</div>`
    : '<div class="empty">Nothing matches those filters.</div>'}
    ${S.compare.length ? `<div class="btn-row" style="margin-top:22px">
      <a class="btn primary" href="#/compare">Compare ${S.compare.length} selected</a></div>` : ''}`;

  app.querySelectorAll('[data-f]').forEach(el => {
    const k = el.dataset.f;
    if (el.tagName === 'SELECT') el.onchange = () => { S.filters[k] = el.value; save(); render(); };
    else el.oninput = () => {
      S.filters[k] = el.value; save();
      const pos = el.selectionStart; render();
      const n = $('[data-f="q"]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); }
    };
  });
  $('[data-clear]').onclick = () => { S.filters = Object.assign({}, DEFAULTS.filters); save(); render(); };
  app.querySelectorAll('[data-cmp]').forEach(b => b.onclick = () => {
    const id = b.dataset.cmp;
    const i = S.compare.indexOf(id);
    if (i >= 0) S.compare.splice(i, 1);
    else if (S.compare.length >= 4) return toast('Compare holds four at a time');
    else S.compare.push(id);
    save(); render();
  });
}

/* ------------------------------------------------------------- 4. detail */
function viewDetail(id) {
  const l = byId[id];
  if (!l) { location.hash = '#/browse'; return; }
  app.className = '';

  const terms = (list, cls) => list.map(k => {
    const t = TERMS[k];
    return t ? `<li><b>${esc(t.label)}</b><span>${esc(t.desc)}</span></li>` : '';
  }).join('') || `<li class="dim">None</li>`;

  const text = fillText(l, S);
  const notice = noticeFile(l);
  const gpl = gplNotice(l);
  const needsFont = l.id === 'OFL-1.1';
  const needsBusl = l.id === 'BUSL-1.1';

  app.innerHTML = `
    <div class="detail-head">
      <div>
        <div class="chips" style="margin-bottom:8px">${famChip(l)} ${osiBadge(l)}
          ${l.fsf ? '<span class="chip">FSF: free</span>' : '<span class="chip">FSF: not free</span>'}
          <span class="chip">${esc(l.reading)} read</span>
          ${l.kinds.map(k => `<span class="chip">${esc(KIND_LABEL[k])}</span>`).join('')}
        </div>
        <h1>${esc(l.name)}</h1>
        <p class="mono dim" style="margin-top:4px">${esc(l.id)}${l.aka && l.aka.length ? ' · also called ' + esc(l.aka.join(', ')) : ''}</p>
      </div>
      <div class="btn-row">
        <button class="cmp-btn ${S.compare.includes(l.id) ? 'on' : ''}" data-cmp style="padding:7px 12px;font-size:13px">
          ${S.compare.includes(l.id) ? '✓ In comparison' : '+ Compare'}</button>
        <a class="btn sm" href="${esc(l.url)}" target="_blank" rel="noreferrer noopener">Canonical text ↗</a>
      </div>
    </div>

    <p class="lede" style="margin:16px 0 24px">${esc(l.tldr)}</p>

    <dl class="attr-grid">
      <div class="attr"><dt>Copyleft reach</dt><dd>${esc(COPYLEFT_LABEL[l.copyleft])}</dd></div>
      <div class="attr"><dt>Patent grant</dt><dd>${esc(PATENT_LABEL[l.patent])}${l.patentRetaliation ? ' + retaliation' : ''}</dd></div>
      <div class="attr"><dt>Attribution</dt><dd>${l.attribution ? 'Required' : 'Not required'}</dd></div>
      <div class="attr"><dt>Disclose source</dt><dd>${l.discloseSource ? 'Required' : 'Not required'}</dd></div>
      <div class="attr"><dt>Network use</dt><dd>${l.networkTrigger ? 'Counts as distribution' : 'Not covered'}</dd></div>
      <div class="attr"><dt>Mark your changes</dt><dd>${l.stateChanges ? 'Required' : 'Not required'}</dd></div>
      <div class="attr"><dt>Trademark clause</dt><dd>${l.trademark ? 'Yes' : 'No'}</dd></div>
      <div class="attr"><dt>Length</dt><dd>~${l.words.toLocaleString()} words</dd></div>
    </dl>

    <div class="section">
      <div class="cols3">
        <div><div class="col-h perm">Permissions</div><ul class="termlist">${terms(l.permissions)}</ul></div>
        <div><div class="col-h cond">Conditions</div><ul class="termlist">${terms(l.conditions)}</ul></div>
        <div><div class="col-h limit">Limitations</div><ul class="termlist">${terms(l.limitations)}</ul></div>
      </div>
    </div>

    <div class="section">
      <div class="cols3" style="align-items:start">
        <div class="card">
          <h3 style="margin-bottom:10px">Good for</h3>
          <ul class="notelist">${l.goodFor.map(g => `<li>${esc(g)}</li>`).join('')}</ul>
        </div>
        <div class="card">
          <h3 style="margin-bottom:10px">Watch out for</h3>
          <ul class="notelist">${l.watchOut.map(g => `<li>${esc(g)}</li>`).join('')}</ul>
        </div>
        <div class="card">
          <h3 style="margin-bottom:10px">Used by</h3>
          <ul class="notelist">${l.usedBy.map(g => `<li>${esc(g)}</li>`).join('')}</ul>
        </div>
      </div>
    </div>

    <div class="section">
      <h2>Combining it</h2>
      <p class="lede">Whether code under ${esc(l.id)} can go into a project released under each of these.</p>
      <div class="tablewrap"><table>
        <thead><tr><th>Target project license</th><th style="width:110px">Verdict</th><th>Detail</th></tr></thead>
        <tbody>${window.COMPAT_TARGETS.map(t => {
          const c = window.compat(l.id, t);
          return `<tr><td class="mono">${t === 'PROPRIETARY' ? 'A closed-source product' : esc(t)}</td>
            <td class="cell ${c.level}">${c.level === 'yes' ? 'Yes' : c.level === 'no' ? 'No' : 'Conditional'}</td>
            <td class="muted">${esc(c.note)}</td></tr>`;
        }).join('')}</tbody>
      </table></div>
    </div>

    <div class="section">
      <h2>Generate your LICENSE file</h2>
      <p class="lede">Filled in locally. Nothing is sent anywhere.</p>
      <div class="field-row">
        <div class="field"><label>Copyright holder</label><input data-s="holder" value="${esc(S.holder)}" placeholder="Your name or company"></div>
        <div class="field"><label>Year</label><input data-s="year" value="${esc(S.year)}"></div>
        <div class="field"><label>Project name</label><input data-s="project" value="${esc(S.project)}" placeholder="Optional"></div>
        <div class="field"><label>URL</label><input data-s="url" value="${esc(S.url)}" placeholder="Optional"></div>
        ${needsFont ? `<div class="field"><label>Reserved font name</label><input data-s="fontName" value="${esc(S.fontName)}" placeholder="Leave blank for none"></div>` : ''}
        ${needsBusl ? `
          <div class="field"><label>Change date</label><input data-s="changeDate" value="${esc(S.changeDate)}" placeholder="2030-01-01"></div>
          <div class="field"><label>Change license</label><input data-s="changeLicense" value="${esc(S.changeLicense)}"></div>
          <div class="field"><label>Additional use grant</label><input data-s="useGrant" value="${esc(S.useGrant)}"></div>` : ''}
      </div>
      ${needsBusl ? `<div class="callout warn" style="margin-bottom:14px"><b>Fill all three parameters.</b> A BUSL file with an empty Change Date or Change License is not a valid BUSL license, and the four-year maximum is a covenant to MariaDB, not a suggestion.</div>` : ''}
      ${text ? `
        <div class="btn-row" style="margin-bottom:12px">
          <button class="btn primary" data-dl>Download LICENSE</button>
          <button class="btn" data-copy>Copy text</button>
          <span class="dim small">${text.length.toLocaleString()} characters</span>
        </div>
        <pre class="text" id="ltext">${esc(text)}</pre>`
      : '<div class="callout warn">No offline copy of this text is bundled. Use the canonical link above.</div>'}
    </div>

    <div class="section">
      <h2>Declare it in your code</h2>
      <p class="lede">A LICENSE file at the repository root is the minimum. These make the choice machine-readable, which is what scanners, registries and downstream lawyers actually look at.</p>
      <div style="display:grid;gap:14px">
        <div><h3 style="margin-bottom:7px">Source file header</h3>
          <pre class="snippet">${esc(headerSnippet(l))}</pre></div>
        ${gpl ? `<div><h3 style="margin-bottom:7px">GNU-style file notice</h3>
          <p class="small muted" style="margin-bottom:7px">The <code>${l.id.endsWith('-or-later') ? '-or-later' : '-only'}</code> choice lives here, not in the LICENSE file — both variants ship the identical license text.</p>
          <pre class="snippet">${esc(gpl)}</pre></div>` : ''}
        ${notice ? `<div><h3 style="margin-bottom:7px">NOTICE file</h3>
          <p class="small muted" style="margin-bottom:7px">Required by ${esc(l.id)}. Downstream users must carry it forward.</p>
          <pre class="snippet">${esc(notice)}</pre></div>` : ''}
        <div><h3 style="margin-bottom:7px">Package metadata</h3>
          <pre class="snippet">${esc(manifests(l))}</pre></div>
      </div>
    </div>`;

  $('[data-cmp]').onclick = () => {
    const i = S.compare.indexOf(l.id);
    if (i >= 0) S.compare.splice(i, 1);
    else if (S.compare.length >= 4) return toast('Compare holds four at a time');
    else S.compare.push(l.id);
    save(); render();
  };
  app.querySelectorAll('[data-s]').forEach(inp => {
    inp.oninput = () => {
      S[inp.dataset.s] = inp.value; save();
      const t = fillText(l, S);
      const pre = $('#ltext'); if (pre && t) pre.textContent = t;
    };
  });
  const dl = $('[data-dl]'); if (dl) dl.onclick = () => download('LICENSE', fillText(l, S));
  const cp = $('[data-copy]'); if (cp) cp.onclick = () => copy(fillText(l, S));
}

function manifests(l) {
  return [
    '# package.json',       `"license": "${l.id}"`, '',
    '# Cargo.toml',         `license = "${l.id}"`, '',
    '# pyproject.toml (PEP 639)', `license = "${l.id}"`, `license-files = ["LICENSE"]`, '',
    '# composer.json',      `"license": "${l.id}"`, '',
    '# pom.xml',            `<licenses><license><name>${l.id}</name></license></licenses>`,
  ].join('\n');
}

/* ------------------------------------------------------------ 5. compare */
const COMPARE_ROWS = [
  ['SPDX identifier',    l => `<span class="mono">${esc(l.id)}</span>`],
  ['Family',             l => famChip(l)],
  ['OSI-approved',       l => yn(l.osi)],
  ['FSF: free software', l => yn(l.fsf)],
  ['Copyleft reach',     l => esc(COPYLEFT_LABEL[l.copyleft])],
  ['Patent grant',       l => esc(PATENT_LABEL[l.patent])],
  ['Patent retaliation', l => yn(l.patentRetaliation)],
  ['Attribution needed', l => yn(l.attribution)],
  ['Must disclose source', l => yn(l.discloseSource)],
  ['Same license for derivatives', l => yn(l.sameLicense)],
  ['Network use = distribution', l => yn(l.networkTrigger)],
  ['Must mark changes',  l => yn(l.stateChanges)],
  ['Anti-tivoization',   l => yn(l.antiTivo)],
  ['Trademark clause',   l => yn(l.trademark)],
  ['NOTICE file',        l => yn(l.noticeFile)],
  ['Length',             l => `~${l.words.toLocaleString()} words`],
  ['Can be used in closed-source products', l => verdict(window.compat(l.id, 'PROPRIETARY'))],
  ['Can go into a GPL-3.0 project',         l => verdict(window.compat(l.id, 'GPL-3.0-or-later'))],
  ['Can go into a GPL-2.0-only project',    l => verdict(window.compat(l.id, 'GPL-2.0-only'))],
];
const yn = b => b ? '<span style="color:var(--ok);font-weight:600">Yes</span>' : '<span class="dim">No</span>';
const verdict = c => {
  const col = c.level === 'yes' ? 'var(--ok)' : c.level === 'no' ? 'var(--bad)' : 'var(--warn)';
  const label = c.level === 'yes' ? 'Yes' : c.level === 'no' ? 'No' : 'Conditional';
  return `<span style="color:${col};font-weight:600" title="${esc(c.note)}">${label}</span>`;
};

function viewCompare() {
  app.className = '';
  const picks = S.compare.map(id => byId[id]).filter(Boolean);
  if (!picks.length) {
    app.innerHTML = `<div class="page-head"><h1>Compare</h1>
      <p class="lede">Pick up to four licenses in the catalogue and they will line up side by side here.</p></div>
      <a class="btn primary" href="#/browse">Open the catalogue</a>`;
    return;
  }
  app.innerHTML = `
    <div class="page-head">
      <h1>Compare</h1>
      <p class="lede">Hover a Yes / No / Conditional verdict for the reasoning behind it.</p>
    </div>
    <div class="tablewrap"><table>
      <thead><tr><th class="row-head"></th>
        ${picks.map(l => `<th><a href="#/license/${esc(l.id)}">${esc(l.name)}</a></th>`).join('')}</tr></thead>
      <tbody>
        ${COMPARE_ROWS.map(([label, fn]) => `<tr>
          <th class="row-head">${esc(label)}</th>
          ${picks.map(l => `<td>${fn(l)}</td>`).join('')}</tr>`).join('')}
        <tr><th class="row-head">In one line</th>
          ${picks.map(l => `<td class="muted">${esc(l.tldr)}</td>`).join('')}</tr>
        <tr><th class="row-head">Main drawback</th>
          ${picks.map(l => `<td class="muted">${esc(l.watchOut[0] || '—')}</td>`).join('')}</tr>
      </tbody>
    </table></div>
    <div class="btn-row" style="margin-top:18px">
      <a class="btn" href="#/browse">Add another</a>
      <button class="btn ghost" data-clear>Clear comparison</button>
    </div>`;
  $('[data-clear]').onclick = () => { S.compare = []; save(); render(); };
}

/* ------------------------------------------------------------- 6. matrix */
function viewMatrix() {
  app.className = '';
  const T = window.COMPAT_TARGETS, Sc = window.COMPAT_SOURCES;
  app.innerHTML = `
    <div class="page-head">
      <h1>Compatibility matrix</h1>
      <p class="lede">Read it as: <b>code under the row license</b> being incorporated into <b>a project distributed under the column license</b>. Direction matters — compatibility is rarely symmetric. Hover any cell for the reasoning.</p>
    </div>
    <div class="tablewrap"><table>
      <thead><tr><th class="row-head">Source ↓ / Target →</th>
        ${T.map(t => `<th style="text-align:center">${t === 'PROPRIETARY' ? 'Closed<br>source' : esc(t).replace(/-/g, '-<wbr>')}</th>`).join('')}</tr></thead>
      <tbody>${Sc.map(s => `<tr>
        <th class="row-head"><a href="#/license/${esc(s)}">${esc(s)}</a></th>
        ${T.map(t => {
          const c = window.compat(s, t);
          return `<td class="cell ${c.level}" title="${esc(s)} → ${esc(t === 'PROPRIETARY' ? 'closed-source product' : t)}&#10;&#10;${esc(c.note)}">${
            c.level === 'yes' ? 'Yes' : c.level === 'no' ? 'No' : 'Cond.'}</td>`;
        }).join('')}</tr>`).join('')}</tbody>
    </table></div>
    <div class="legend">
      <span><b style="color:var(--ok)">Yes</b> — combine freely, subject to the usual notice requirements.</span>
      <span><b style="color:var(--warn)">Cond.</b> — possible, but a specific condition must hold. Read the cell.</span>
      <span><b style="color:var(--bad)">No</b> — not permitted.</span>
    </div>
    <div class="section">
      <h2>How to read the awkward cases</h2>
      <div style="display:grid;gap:12px">
        <div class="callout"><b>Apache-2.0 into GPL-2.0-only is the classic collision.</b> The FSF treats Apache's patent-termination and indemnification clauses as additional restrictions that GPLv2 section 6 forbids. It resolves itself under GPL-3.0, which was written partly to fix this.</div>
        <div class="callout"><b>Weak copyleft is never a plain "yes" into a permissive project.</b> MPL and EPL files keep their own license forever. Your project can be MIT overall while individual files remain MPL — that is normal and correct, but your LICENSE file must say so.</div>
        <div class="callout"><b>One-way doors.</b> Permissive code flows into copyleft projects and never comes back. That is the intended design, not a bug — but it means an MIT project that absorbs GPL code has silently become a GPL project.</div>
        <div class="callout warn"><b>This table is a map, not the territory.</b> It encodes the mainstream FSF and SPDX reading. Real combinations depend on how the code is linked, what you distribute, and where. For anything commercially significant, have a lawyer confirm it.</div>
      </div>
    </div>`;
}

/* -------------------------------------------------------------- 7. guide */
function viewGuide() {
  app.className = 'narrow';
  app.innerHTML = `
    <div class="page-head">
      <h1>Applying the license</h1>
      <p class="lede">Choosing is the interesting part. Applying it correctly is what actually makes the choice enforceable.</p>
    </div>

    <div class="section" style="margin-top:0">
      <h2>The checklist</h2>
      <ul class="notelist" style="margin-top:12px;font-size:15px">
        <li><b>A <code>LICENSE</code> file at the repository root</b>, containing the complete unmodified text. Do not paraphrase it, do not trim it, do not reflow it.</li>
        <li><b>Your copyright line filled in</b> where the text has a placeholder. A LICENSE file still containing <code>&lt;year&gt; &lt;copyright holders&gt;</code> is a common and embarrassing bug.</li>
        <li><b>An <code>SPDX-License-Identifier</code> header</b> in each source file. This is what scanners read, and it survives files being copied out of your repository.</li>
        <li><b>The license field in your package manifest</b> — <code>package.json</code>, <code>Cargo.toml</code>, <code>pyproject.toml</code>, <code>pom.xml</code>. Registries surface this; humans rarely check the repository.</li>
        <li><b>A <code>NOTICE</code> file</b> if you chose Apache-2.0 and want attribution beyond the copyright line.</li>
        <li><b>A line in the README</b> saying which license applies, linking to the file.</li>
      </ul>
    </div>

    <div class="section">
      <h2>How your dependencies constrain the choice</h2>
      <p>The governing rule is that <b>you cannot grant more rights than you were given</b>. Everything you bundle into what you ship narrows the set of licenses you may ship it under, and where that collides with your preference, the dependency wins. People usually discover this after choosing, which is the wrong order.</p>
      <p>What counts is what you <b>distribute</b>. A GPL linter, compiler or test runner in your build pipeline has no effect on your code's license — you are using the tool, not shipping it. A GPL library you link into your binary is a completely different situation. Transitive dependencies and vendored or copy-pasted code count in full.</p>
      <div class="tablewrap" style="margin:16px 0"><table>
        <thead><tr><th>What you depend on</th><th>What it does to your license</th></tr></thead>
        <tbody>
          <tr><th class="row-head">MIT, BSD, ISC, Zlib</th><td>Constrains nothing. You still have to ship their license texts and copyright notices — collect them into a <code>THIRD-PARTY-NOTICES</code> file.</td></tr>
          <tr><th class="row-head">Apache-2.0</th><td>Constrains nothing, except that you cannot ship the result under GPL-2.0-only. You must carry forward any <code>NOTICE</code> file content.</td></tr>
          <tr><th class="row-head">MPL-2.0, EPL-2.0</th><td>Nothing, for your own files. Those specific files stay under their own license permanently, including your changes to them, and their source must remain available. Say so in your README.</td></tr>
          <tr><th class="row-head">LGPL</th><td>Nothing, if you link dynamically and users can substitute their own build of the library. Static linking obliges you to ship object files so they can relink.</td></tr>
          <tr><th class="row-head">GPL-2.0, GPL-3.0</th><td>Decides it for you. The whole distributed work must go out under that GPL version, with source. There is no permissive option left.</td></tr>
          <tr><th class="row-head">AGPL-3.0</th><td>Same, and it extends to hosting: users interacting with your service over a network must be offered the source.</td></tr>
          <tr><th class="row-head">BUSL, SSPL, Elastic, PolyForm</th><td>Not open source. Their use restrictions cannot be satisfied by an open source project, so bundling one means your project is not open source either.</td></tr>
        </tbody>
      </table></div>
      <p>Two boundaries decide most hard cases. <b>Linking</b> — statically or dynamically pulling a library into your process — creates a derived work under the GPL's reading. <b>Mere aggregation</b> — separate programs on the same disk, or your code invoking a GPL binary as a subprocess over a pipe or socket — generally does not. The line between them is genuinely contested for plugins, and it is the single most common thing to get a lawyer's opinion on.</p>
      <p>The practical sequence: audit first, then choose. If the scan comes back with a copyleft dependency you were not expecting, your options are to accept its license, replace the dependency, or isolate it behind a process boundary — and only the first two are reliably safe.</p>
    </div>

    <div class="section">
      <h2>Multiple licenses in one project</h2>
      <p>Three patterns, and they are frequently confused:</p>
      <ul class="notelist" style="font-size:15px">
        <li><b>Dual licensing (<code>OR</code>)</b> — the recipient picks. <code>MIT OR Apache-2.0</code> is the Rust ecosystem convention: MIT for simplicity, Apache-2.0 for its patent grant, recipient's choice.</li>
        <li><b>Multi-licensing (<code>AND</code>)</b> — all terms apply at once, usually because different files came from different places. <code>Apache-2.0 AND MIT</code> describes what you are shipping, not a choice.</li>
        <li><b>Open core</b> — a copyleft or source-available license for everyone, plus paid commercial terms for those who cannot accept it. Requires that you own all the copyright, which means a CLA from day one.</li>
      </ul>
      <p style="margin-top:12px">Write these as SPDX expressions. <code>Apache-2.0 WITH LLVM-exception</code>, <code>(MIT OR Apache-2.0) AND CC-BY-4.0</code> — the syntax is standard and tooling understands it.</p>
    </div>

    <div class="section">
      <h2>Different licenses for code and content</h2>
      <p>Common and correct: code under MIT or Apache-2.0, documentation under CC BY 4.0, logos under neither. Put this in the README explicitly, with paths:</p>
      <pre class="snippet">Code in this repository is licensed under the MIT License (see LICENSE).
Documentation under docs/ is licensed CC BY 4.0 (see docs/LICENSE).
The project name and logo are trademarks and are not covered by either.</pre>
    </div>

    <div class="section">
      <h2>Contributions</h2>
      <p>By default, contributors licensing work to your project under its stated license is an implicit convention rather than a signed agreement. Two ways to firm that up:</p>
      <ul class="notelist" style="font-size:15px">
        <li><b>DCO (Developer Certificate of Origin)</b> — a <code>Signed-off-by</code> line in each commit. Lightweight, well understood, and enough for most projects. Used by the Linux kernel.</li>
        <li><b>CLA (Contributor License Agreement)</b> — a signed grant, sometimes assigning copyright to you. Heavier, adds friction, and some contributors refuse on principle — but it is the only way to keep the option of relicensing or selling commercial exceptions later.</li>
      </ul>
      <p style="margin-top:12px">If there is any chance you will want to dual-license commercially, set this up before your first outside contribution. Retrofitting means tracking down every past contributor for consent.</p>
    </div>

    <div class="section">
      <h2>Changing the license later</h2>
      <p>You can always relicense code you wrote alone. Once others have contributed, you need permission from each of them, unless a CLA already gave you that right. Projects that have tried this at scale — and the forks that resulted when they could not — are the reason this page keeps mentioning CLAs.</p>
      <p>Note also that relicensing is not retroactive. Versions already published under the old license stay available under it forever. You are changing the terms going forward, not recalling what you shipped.</p>
    </div>

    <div class="section">
      <h2>What a license does not do</h2>
      <ul class="notelist" style="font-size:15px">
        <li><b>It is not a code of conduct.</b> Licenses govern copying, not behaviour. Add a CONTRIBUTING.md and a CODE_OF_CONDUCT.md separately.</li>
        <li><b>It is not a trademark policy.</b> Apache-2.0 and BSD-3 disclaim trademark rights; they do not grant or protect them. If your project name matters, that is a separate document.</li>
        <li><b>It does not give you a warranty against others.</b> Every license here disclaims warranty in both directions.</li>
        <li><b>It does not handle export control, sanctions or privacy law.</b> Those apply regardless of your license.</li>
      </ul>
    </div>

    <div class="section">
      <h2>Auditing what you already ship</h2>
      <p>Before you publish, find out what is actually in your dependency tree. Your license choice has to be compatible with everything you bundle.</p>
      <pre class="snippet">npx license-checker --summary          # Node
pip-licenses --summary                 # Python
cargo deny check licenses              # Rust
go-licenses report ./...               # Go
mvn license:aggregate-third-party-report   # Java</pre>
    </div>

    <footer class="foot">
      <p><b>This tool is not legal advice.</b> It encodes the mainstream reading of these licenses — mostly the FSF's compatibility classifications, the OSI's approval list and SPDX's identifiers — in a form you can reason about quickly. License interpretation depends on your jurisdiction, how your code is linked and distributed, and facts this app knows nothing about. For anything commercially significant, get a lawyer to confirm it.</p>
      <p style="margin-top:10px">License texts are verbatim copies from the <a href="https://github.com/spdx/license-list-data" target="_blank" rel="noreferrer noopener">SPDX license list</a>, bundled locally so this app never touches the network.</p>
    </footer>`;
}

/* ------------------------------------------------------------------ router */
const ROUTES = {
  wizard: viewWizard, map: viewMap, browse: viewBrowse,
  compare: viewCompare, matrix: viewMatrix, guide: viewGuide,
};

function render() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'wizard').split('/');
  const route = parts[0] || 'wizard';
  document.querySelectorAll('#tabs a').forEach(a =>
    a.classList.toggle('on', a.dataset.r === (route === 'license' ? 'browse' : route)));
  window.scrollTo(0, 0);

  if (route === 'license') return viewDetail(decodeURIComponent(parts[1] || ''));
  (ROUTES[route] || viewWizard)();
}

window.addEventListener('hashchange', render);
if (!location.hash) location.hash = '#/wizard';
render();

})();
