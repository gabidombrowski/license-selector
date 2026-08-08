#!/usr/bin/env node
/* Consistency check for the data files. The app has no build step and no test
   framework, so this is the guard that stops the catalogue, the vocabulary and
   the bundled texts drifting apart.

   Usage: node tools/check.mjs                                                */

import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const win = {};
for (const f of ['data/licenses.js', 'data/decision.js', 'data/license-texts.js']) {
  new Function('window', await readFile(resolve(ROOT, f), 'utf8'))(win);
}

const { LICENSES, EXCEPTIONS, TERMS, QUESTIONS, LICENSE_TEXTS, MAP, COMPAT_SOURCES, COMPAT_TARGETS } = win;
const errors = [];
const err = m => errors.push(m);

const FAMILIES = ['permissive', 'public-domain', 'weak-copyleft', 'strong-copyleft',
  'network-copyleft', 'source-available', 'content', 'data', 'font', 'hardware'];
const KINDS = ['code', 'docs', 'media', 'data', 'font', 'hardware'];
const COPYLEFT = ['none', 'file', 'library', 'project', 'network'];
const PATENT = ['none', 'implicit', 'explicit'];
const READING = ['short', 'medium', 'long'];

const ids = new Set(LICENSES.map(l => l.id));
if (ids.size !== LICENSES.length) err('duplicate license ids');

for (const l of LICENSES) {
  const at = `${l.id}:`;
  for (const k of ['name', 'family', 'kinds', 'tldr', 'copyleft', 'patent', 'reading', 'url',
                   'permissions', 'conditions', 'limitations', 'goodFor', 'watchOut', 'usedBy'])
    if (l[k] == null) err(`${at} missing ${k}`);

  if (!FAMILIES.includes(l.family))   err(`${at} bad family "${l.family}"`);
  if (!COPYLEFT.includes(l.copyleft)) err(`${at} bad copyleft "${l.copyleft}"`);
  if (!PATENT.includes(l.patent))     err(`${at} bad patent "${l.patent}"`);
  if (!READING.includes(l.reading))   err(`${at} bad reading "${l.reading}"`);
  if (typeof l.uses !== 'number' || l.uses < 0 || l.uses > 5) err(`${at} uses out of range`);
  for (const k of l.kinds || []) if (!KINDS.includes(k)) err(`${at} bad kind "${k}"`);

  // Every chip must resolve to a definition, in the right column.
  for (const [group, kind] of [['permissions', 'permission'], ['conditions', 'condition'], ['limitations', 'limitation']])
    for (const t of l[group] || []) {
      if (!TERMS[t]) err(`${at} unknown term "${t}"`);
      else if (TERMS[t].kind !== kind) err(`${at} "${t}" is a ${TERMS[t].kind}, listed under ${group}`);
    }

  // Bundled text, directly or via an alias.
  if (!LICENSE_TEXTS.texts[LICENSE_TEXTS.alias[l.id] || l.id]) err(`${at} no bundled text`);

  // Claims that must agree with each other.
  if (l.patent === 'explicit' && (l.limitations || []).includes('no-patent-grant'))
    err(`${at} claims an express patent grant and also lists no-patent-grant`);
  if (l.family === 'source-available' && !(l.limitations || []).includes('not-osi'))
    err(`${at} source-available but not flagged not-osi`);
  if ((l.limitations || []).includes('not-osi') && l.osi)
    err(`${at} flagged not-osi but osi: true`);
  if (l.networkTrigger && !['network', 'project'].includes(l.copyleft))
    err(`${at} networkTrigger set on a ${l.copyleft}-copyleft license`);
}

for (const x of EXCEPTIONS) {
  if (!ids.has(x.base)) err(`exception ${x.id}: base "${x.base}" is not in the catalogue`);
  if (!x.expr.startsWith(x.base)) err(`exception ${x.id}: expr does not start with its base`);
}

// Every id named anywhere in the UI must exist.
for (const ax of MAP)
  for (const b of ax.branches)
    for (const id of b.ids)
      if (!ids.has(id)) err(`map "${ax.axis}" → "${b.label}": unknown license ${id}`);
for (const id of COMPAT_SOURCES) if (!ids.has(id)) err(`COMPAT_SOURCES: unknown license ${id}`);
for (const id of COMPAT_TARGETS) if (id !== 'PROPRIETARY' && !ids.has(id)) err(`COMPAT_TARGETS: unknown license ${id}`);

// The matrix must be total and well-formed.
let cells = 0;
for (const s of COMPAT_SOURCES) for (const t of COMPAT_TARGETS) {
  const c = win.compat(s, t); cells++;
  if (!c || !['yes', 'conditional', 'no'].includes(c.level) || !c.note)
    err(`compat(${s}, ${t}) is malformed`);
}

// Wizard: option values unique, and the scorer survives every single answer.
for (const q of QUESTIONS) {
  const vs = q.options.map(o => o.v);
  if (new Set(vs).size !== vs.length) err(`question "${q.id}": duplicate option values`);
  for (const o of q.options) {
    if (!o.score && !o.gate && !q.gate) err(`question "${q.id}" option "${o.v}": no effect at all`);
    if (!o.score) continue;
    for (const l of LICENSES) {
      let out;
      try { out = o.score(l, {}); }
      catch (e) { err(`question "${q.id}" option "${o.v}" threw on ${l.id}: ${e.message}`); break; }
      if (out == null) continue;
      if (!Array.isArray(out) || typeof out[0] !== 'number' || Number.isNaN(out[0]))
        err(`question "${q.id}" option "${o.v}" returned a bad score for ${l.id}`);
    }
  }
}

// End to end: a plausible answer set must produce a ranking.
const probe = win.evaluate({ kind: 'code', philosophy: 'permissive', shape: 'library', patents: 'yes',
  attribution: 'yes', inbound: 'none', gpl2: 'no', org: 'company', osi: 'yes', monetize: 'no', length: 'thorough' });
if (!probe.ranked.length) err('evaluate() returned no ranked results for a normal answer set');
if (probe.ranked[0].license.id !== 'Apache-2.0')
  err(`evaluate() regression: expected Apache-2.0 for a patent-conscious corporate library, got ${probe.ranked[0].license.id}`);

if (errors.length) {
  console.error(`FAILED — ${errors.length} problem${errors.length === 1 ? '' : 's'}:`);
  for (const e of errors) console.error('  ' + e);
  process.exit(1);
}
console.log(`OK — ${LICENSES.length} licenses, ${EXCEPTIONS.length} exceptions, ${Object.keys(TERMS).length} terms, ${QUESTIONS.length} questions, ${cells} compatibility cells.`);
