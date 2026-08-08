/* ==========================================================================
   decision.js — the questions, the scoring model, and the compatibility map
   --------------------------------------------------------------------------
   The wizard is a weighted scorer, not a rigid tree. Each answer can:
     gate   remove licenses outright (with a stated reason)
     score  add or subtract points, each with a human-readable reason
   Nothing is hidden: every point a license earns or loses carries a sentence
   explaining it, and the result screen shows those sentences.
   ========================================================================== */

/* --------------------------------------------------------------------------
   Small helpers used by the rules below
   -------------------------------------------------------------------------- */
const has = (arr, v) => Array.isArray(arr) && arr.includes(v);
const isOSS = l => l.family !== 'source-available' && !has(l.limitations, 'not-osi');

/* How far a license's sharing obligation reaches, on one scale. Scoring on
   this rather than on the family name means the hardware and content licenses
   sort correctly too — CERN-OHL-S is "whole project" copyleft even though its
   family is 'hardware'. */
const REACH = { none: 0, file: 2, library: 2, project: 4, network: 5 };
const REACH_DESC = {
  none:    'places no sharing obligation on anyone downstream',
  file:    'requires changes to its own files to be published, and nothing more',
  library: 'keeps the library itself free while letting closed programs call it',
  project: 'requires the whole distributed program to be open source',
  network: 'requires source even when the software is only offered as a service',
};

/* Distance from the reach the user asked for, turned into points and a
   sentence explaining the gap in either direction. */
function reachScore(l, want) {
  if (l.family === 'source-available')
    return [-10, 'Not open source, and you did not ask to restrict who may use it.'];
  const d = REACH[l.copyleft] - want;
  const pts = 9 - 5 * Math.abs(d);
  const lead = d === 0 ? 'Exactly the reach you asked for: it '
             : d > 0   ? 'Goes further than you asked — it '
                       : 'Weaker than you asked — it ';
  // A near miss can still score positively, but it is never a selling point.
  return [pts, lead + REACH_DESC[l.copyleft] + '.', d === 0 ? 'pro' : 'con'];
}

window.QUESTIONS = [

  /* ---------------------------------------------------------------- 1 */
  {
    id: 'kind',
    title: 'What are you licensing?',
    help: 'Software, prose and datasets need genuinely different licenses. This is the one answer that rules options out completely rather than just nudging the score.',
    options: [
      { v: 'code',     label: 'Software source code', hint: 'Libraries, applications, services, scripts' },
      { v: 'docs',     label: 'Documentation or written content', hint: 'Guides, articles, specifications' },
      { v: 'media',    label: 'Images, video or audio', hint: 'Design assets, illustrations, recordings' },
      { v: 'data',     label: 'A dataset or database', hint: 'Tabular data, corpora, training sets' },
      { v: 'font',     label: 'A typeface', hint: 'Font files' },
      { v: 'hardware', label: 'A hardware design', hint: 'Schematics, PCB layouts, mechanical CAD' },
    ],
    gate: (l, v) => has(l.kinds, v),
    gateReason: v => `Not intended for ${({code:'software',docs:'documentation',media:'media',data:'datasets',font:'fonts',hardware:'hardware designs'})[v]}.`,
  },

  /* ---------------------------------------------------------------- 2 */
  {
    id: 'philosophy',
    title: 'What should someone be allowed to do with it?',
    help: 'This is the real decision. Everything after it is refinement. Copyleft is not "more free" or "less free" than permissive — it trades adoption for a guarantee that derivatives stay open.',
    when: a => a.kind === 'code' || a.kind === 'hardware',
    options: [
      {
        v: 'permissive',
        label: 'Anything at all, including building it into closed-source products',
        hint: 'Maximum adoption. You accept that someone can take it commercial without giving back.',
        score: l => reachScore(l, 0),
      },
      {
        v: 'weak',
        label: 'Use it anywhere, but improvements to my files must stay open',
        hint: 'The middle path. Companies can embed it; they just cannot privatise your code itself.',
        score: l => reachScore(l, 2),
      },
      {
        v: 'strong',
        label: 'Any program that includes my code must itself be open source',
        hint: 'Strong copyleft. Distributing a derived work means shipping its source under the same license.',
        score: l => reachScore(l, 4),
      },
      {
        v: 'network',
        label: 'The same, and running it as a hosted service counts as distributing it',
        hint: 'Network copyleft. Closes the loophole where a company runs your modified code as SaaS and never ships a binary.',
        score: l => reachScore(l, 5),
      },
      {
        v: 'pd',
        label: 'Absolutely nothing required — treat it as public domain',
        hint: 'Not even attribution. Best for samples, templates and snippets meant to be pasted without ceremony.',
        score: l => {
          const [pts, why] = reachScore(l, 0);
          if (pts < 0) return [pts, why];
          return l.attribution
            ? [pts - 5, 'Still requires your copyright notice to travel with every copy.']
            : [pts + 4, 'No conditions at all, not even attribution.'];
        },
      },
      {
        v: 'protect',
        label: 'Source should be public, but competitors must not resell it',
        hint: 'This takes you outside open source. It is a legitimate commercial choice, and it costs you specific things.',
        note: 'You are choosing a source-available license, which is not open source. That is a real business strategy — Terraform, Sentry, Elasticsearch and CockroachDB all made it — but be clear about the price. Debian, Fedora and Red Hat will not package it. GitHub shows no license badge. Corporate dependency scanners flag it, removing you from enterprise stacks by default. Some contributors will leave, and every project that has switched from open source to source-available has been forked: OpenTofu from Terraform, Valkey from Redis, OpenSearch from Elasticsearch. If your real goal is only to stop a hyperscaler reselling you, AGPL-3.0 achieves most of that while staying genuinely open source — which is why it appears below alongside the source-available options. And whatever you pick, do not call it open source in your README.',
        /* Within source-available, separate the licenses that block only
           competitive resale from the ones that block all commercial use —
           the latter would also block the author's own paying customers. */
        score: l => l.family === 'source-available'
                   ? (has(l.conditions, 'noncommercial-only') || has(l.conditions, 'ethical-use') || has(l.conditions, 'size-threshold')
                      ? [4, 'Goes well beyond blocking resale — it restricts ordinary commercial use, including by the customers you want.', 'con']
                      : [12, 'Built precisely for this: public source, with competitive resale carved out.'])
                 : l.copyleft === 'network' && isOSS(l) ? [2, 'Deters most resellers while staying genuinely open source — worth weighing against your stated goal.']
                 : l.copyleft === 'project' ? [-2, 'Deters some reuse, but a competitor can still host it without publishing anything.']
                 : [-8, 'Places no limit at all on a competitor reselling your work.'],
      },
    ],
  },

  /* ---------------------------------------------------------------- 3 */
  {
    id: 'shape',
    title: 'What kind of thing is it?',
    help: 'Adoption pressure differs enormously. A library lives or dies on how easy it is to depend on; an end-user application does not.',
    when: a => a.kind === 'code',
    options: [
      {
        v: 'library',
        label: 'A library or SDK other developers will depend on',
        score: l => l.family === 'permissive' ? [4, 'Dependencies get adopted when their license raises no questions.']
                 : l.family === 'public-domain' ? [2, 'Zero friction for consumers.']
                 : l.family === 'weak-copyleft' ? [1, 'Workable for a library, though some companies still screen it out.']
                 : l.copyleft === 'project' ? [-6, 'Whole-program copyleft on a library means almost nobody can depend on it.']
                 : l.copyleft === 'network' ? [-7, 'A network-copyleft library is effectively unusable for most consumers.']
                 : l.family === 'source-available' ? [-5, 'Package registries and corporate scanners will flag it.'] : null,
      },
      {
        v: 'app',
        label: 'An application people install and run',
        score: l => l.copyleft === 'project' ? [4, 'Copyleft works well for end-user software — there is no dependency friction to lose.']
                 : l.family === 'permissive' ? [1, 'Fine, though a vendor can fork it closed.'] : null,
      },
      {
        v: 'service',
        label: 'A server or web service you host',
        score: l => l.family === 'source-available' ? [5, 'Written specifically to control how the software may be offered as a service.']
                 : l.copyleft === 'network' ? [5, 'Network copyleft was designed for exactly this deployment model.']
                 : l.copyleft === 'project' ? [0, 'Copyleft, but a competitor hosting it never has to publish anything.']
                 : l.family === 'permissive' ? [0, null] : null,
      },
      {
        v: 'cli',
        label: 'A command-line tool or script',
        score: l => l.reading === 'short' ? [2, 'A short license suits a small tool.']
                 : l.reading === 'long' ? [-1, 'A five-thousand-word license on a small script is disproportionate.'] : null,
      },
      {
        v: 'sample',
        label: 'Example code, a template or a tutorial',
        score: l => l.family === 'public-domain' ? [7, 'Sample code should be copy-pasteable without an attribution obligation.']
                 : l.family === 'permissive' ? [2, 'Usable, but every copy-paste drags a notice along.']
                 : l.copyleft !== 'none' ? [-8, 'Copyleft on sample code means nobody can safely paste it into their project.'] : null,
      },
      {
        v: 'plugin',
        label: 'A plugin or extension for an existing project',
        score: l => [0, null],
        note: 'Check the host project first — plugins often inherit its license by necessity, especially in GPL ecosystems like WordPress and Linux.',
      },
    ],
  },

  /* --------------------------------------------------------------- 3b */
  {
    id: 'sharealike',
    title: 'Should adaptations of it stay under the same license?',
    help: 'For writing, media and data, this is the equivalent of the copyleft question. Creative Commons calls it ShareAlike.',
    when: a => ['docs', 'media', 'data'].includes(a.kind),
    options: [
      {
        v: 'no',
        label: 'No — anyone may reuse and adapt it however they like, with credit',
        hint: 'CC BY and its equivalents. Maximum reuse.',
        score: l => has(l.limitations, 'commercial-restriction') ? [-8, 'Forbids commercial reuse, which is narrower than you asked for.']
                 : l.sameLicense ? [-6, 'Forces adaptations to carry the same license, which you did not want.']
                 : l.attribution ? [7, 'Attribution required, no further conditions — exactly what you described.'] : [2, 'No conditions on adaptations.'],
      },
      {
        v: 'yes',
        label: 'Yes — adaptations must be shared on the same terms',
        hint: 'ShareAlike. The Wikipedia model.',
        score: l => has(l.limitations, 'commercial-restriction') ? [-8, 'Forbids commercial reuse, which is narrower than you asked for.']
                 : l.sameLicense ? [8, 'ShareAlike keeps adaptations open.']
                 : [-5, 'Adaptations could be locked down.'],
      },
      {
        v: 'none',
        label: 'No conditions at all — put it in the public domain',
        hint: 'CC0. Best for datasets and government data.',
        score: l => has(l.limitations, 'commercial-restriction') ? [-8, 'Forbids commercial reuse, which is the opposite of a public domain dedication.']
                 : l.family === 'public-domain' ? [9, 'A public domain dedication, with no conditions of any kind.']
                 : l.attribution ? [-4, 'Still requires attribution.'] : null,
      },
      {
        v: 'nc',
        label: 'Reuse is fine, but not commercially',
        hint: 'This is not an open license.',
        score: l => has(l.limitations, 'commercial-restriction') ? [8, 'Restricts commercial use, which is what you asked for.']
                 : [-6, 'Permits commercial reuse.'],
        note: 'Noncommercial restrictions fail both the Open Source Definition and the Definition of Free Cultural Works. Wikipedia, Wikimedia Commons and most open repositories will refuse NC-licensed material, and "commercial" is vague enough to catch a blog with ads.',
      },
    ],
  },

  /* ---------------------------------------------------------------- 4 */
  {
    id: 'patents',
    title: 'Do you need an explicit patent grant?',
    help: 'Without one, contributors could theoretically sue users over patents covering the code they contributed. A patent grant closes that; patent retaliation additionally terminates the license of anyone who sues.',
    when: a => a.kind === 'code' || a.kind === 'hardware',
    options: [
      {
        v: 'yes',
        label: 'Yes — contributors or my employer may hold patents',
        hint: 'Standard for company-backed projects and anything in a patent-dense field.',
        score: l => l.patent === 'explicit' ? [6, 'Grants patent rights explicitly, with retaliation if someone sues.']
                 : l.patent === 'implicit' ? [-4, 'No express patent grant; only an implied one, which is legally uncertain.']
                 : [-6, 'Grants no patent rights at all.'],
      },
      { v: 'no', label: 'No — patents are not a realistic concern here', hint: 'Reasonable for personal projects and small utilities.',
        score: l => l.patent === 'explicit' ? [1, 'Includes a patent grant anyway, which costs you nothing.'] : null },
      { v: 'unsure', label: 'I am not sure', hint: 'Then take the grant. It is free insurance.',
        score: l => l.patent === 'explicit' ? [3, 'Includes a patent grant, which is the safe default when unsure.'] : null },
    ],
  },

  /* ---------------------------------------------------------------- 5 */
  {
    id: 'attribution',
    title: 'Must people credit you?',
    when: a => a.philosophy === 'permissive' || a.philosophy === 'pd',
    help: 'Attribution is the price of a permissive license. Dropping it is irreversible in practice, because code escapes without your name attached.',
    options: [
      { v: 'yes', label: 'Yes — my copyright notice must travel with the code',
        score: l => l.attribution ? [4, 'Requires your copyright notice to be preserved.'] : [-6, 'Requires no credit at all.'] },
      { v: 'no', label: 'No — I want zero strings attached',
        score: l => !l.attribution ? [6, 'No attribution required, which is what you asked for.'] : [-3, 'Still requires the notice to be carried along.'] },
      { v: 'either', label: 'I do not really mind', score: () => null },
    ],
  },

  /* ---------------------------------------------------------------- 6 */
  {
    id: 'inbound',
    title: 'Does your project already include code under a copyleft license?',
    help: 'You cannot grant more rights than you were given. Whatever you bundle into what you ship constrains the license you can ship it under — and where that conflicts with your preference, the dependency wins. Count anything you distribute, including transitive dependencies and vendored code. Build-time-only tools you never ship, like linters and test runners, do not count.',
    when: a => a.kind === 'code',
    options: [
      { v: 'none', label: 'No — only permissive dependencies, or none at all', score: () => null,
        note: 'Permissive dependencies barely constrain your choice, but they are not free of obligations: you must ship their license texts and copyright notices with your distribution. Collect them into a THIRD-PARTY-NOTICES file. Apache-2.0 dependencies also require carrying their NOTICE file content forward.' },
      {
        v: 'gpl2', label: 'Yes — GPL-2.0-only code (for example Linux kernel code)',
        gate: l => l.id === 'GPL-2.0-only' || l.id === 'GPL-2.0-or-later',
        gateReason: () => 'GPL-2.0-only dependencies force the combined work to be GPL-2.0.',
        score: l => l.id === 'GPL-2.0-only' ? [10, 'The only option that satisfies a GPL-2.0-only dependency.'] : [4, 'Compatible with the GPL-2.0-only code you are combining with.'],
      },
      {
        v: 'gpl3', label: 'Yes — GPL-3.0 code',
        gate: l => ['GPL-3.0-only', 'GPL-3.0-or-later', 'AGPL-3.0-only', 'AGPL-3.0-or-later'].includes(l.id),
        gateReason: () => 'A GPL-3.0 dependency requires the combined work to be GPL-3.0 or AGPL-3.0.',
        score: l => l.id.startsWith('GPL-3.0') ? [10, 'Matches your GPL-3.0 dependency exactly.'] : [5, 'Compatible with GPL-3.0 and adds a network clause.'],
      },
      {
        v: 'agpl', label: 'Yes — AGPL-3.0 code',
        gate: l => l.id.startsWith('AGPL-3.0'),
        gateReason: () => 'AGPL-3.0 code pulls the whole work into AGPL-3.0.',
        score: l => [10, 'Required by your AGPL-3.0 dependency.'],
      },
      {
        v: 'lgpl', label: 'Yes — LGPL, dynamically linked',
        score: l => [0, null],
        note: 'LGPL dependencies do not dictate your license — this is the whole point of the "Lesser" GPL. What they do impose is that users must be able to swap in their own build of the library: ship it as a separate shared object and do not statically link it. If you must link statically, you owe recipients your object files so they can relink, which is a genuine engineering burden and the reason many companies ban LGPL outright for mobile and embedded targets.',
      },
      {
        v: 'weak', label: 'Yes — MPL or EPL files',
        score: l => [0, null],
        note: 'File-level copyleft only reaches the files that came from that project. Your own files keep whatever license you choose, and those files stay MPL or EPL forever, including any changes you make to them. This mixed state is normal and correct — just say so explicitly in your LICENSE file or README, because a repository labelled MIT that silently contains MPL files is the kind of thing that fails a downstream audit.',
      },
      { v: 'unsure', label: 'I do not know', score: () => null,
        note: 'Find out before you publish, not after. A scanner over your full dependency tree — `npx license-checker`, `pip-licenses`, `cargo deny check licenses`, `go-licenses` or ORT — takes a minute and is the only way to know what you are actually shipping. Transitive dependencies are where the surprises live; almost nobody adds a GPL dependency knowingly.' },
    ],
  },

  /* ---------------------------------------------------------------- 7 */
  {
    id: 'gpl2',
    title: 'Does your code need to be usable inside GPL-2.0-only projects?',
    help: 'GPL-2.0-only cannot absorb Apache-2.0 or GPL-3.0 code. If the Linux kernel or another GPL-2.0-only codebase is a target, that rules out several otherwise-excellent options.',
    when: a => a.kind === 'code' && a.philosophy !== 'protect',
    options: [
      {
        v: 'yes', label: 'Yes — GPL-2.0-only compatibility matters',
        score: l => ['Apache-2.0', 'LGPL-3.0-or-later', 'GPL-3.0-only', 'GPL-3.0-or-later', 'AGPL-3.0-only', 'AGPL-3.0-or-later', 'AFL-3.0', 'OSL-3.0', 'CDDL-1.0', 'EPL-1.0', 'MS-PL'].includes(l.id)
                 ? [-9, 'Cannot be combined with GPL-2.0-only code.']
                 : l.family === 'permissive' || l.family === 'public-domain' ? [3, 'Combines cleanly into GPL-2.0-only projects.'] : null,
      },
      { v: 'no', label: 'No', score: () => null },
    ],
  },

  /* ---------------------------------------------------------------- 8 */
  {
    id: 'org',
    title: 'Who is releasing it?',
    when: a => !!a.kind,
    help: 'Institutional context changes what will survive review.',
    options: [
      { v: 'individual', label: 'An individual or small group',
        score: l => l.reading === 'short' ? [2, 'Short enough to actually read before you commit to it.'] : null },
      /* Deliberately not re-rewarding the patent grant here — the patents
         question already asked directly, and counting it twice was enough to
         float obscure licenses like AFL-3.0 above MIT. What a company adds is
         a preference for licenses its lawyers have already seen. */
      { v: 'company', label: 'A company',
        score: l => l.family === 'public-domain' ? [-2, 'Public-domain dedications often stall in corporate review.']
                 : l.uses >= 4 ? [3, 'Familiar enough that legal review is routine rather than a project.']
                 : l.uses <= 2 ? [-3, 'Unfamiliar licenses turn a five-minute legal review into a multi-week one.'] : null },
      { v: 'foundation', label: 'A foundation or standards body',
        score: l => l.osi ? [3, 'OSI-approved, which foundation policies generally require.'] : [-6, 'Not OSI-approved; most foundations will not accept it.'] },
      { v: 'eu-public', label: 'A European public-sector body',
        score: l => l.id === 'EUPL-1.2' ? [8, 'Drafted for EU public administrations and legally valid in 23 languages.'] : null,
        note: 'Several EU member states mandate or strongly prefer the EUPL for publicly funded software. Check your national policy before deciding.' },
      { v: 'university', label: 'A university or research group',
        score: l => l.id === 'BSD-3-Clause' ? [3, 'The long-standing convention in academic software.']
                 : l.family === 'permissive' ? [1, 'Permissive licensing maximises citation and reuse.'] : null,
        note: 'Check your institution\'s IP policy — many universities own the copyright in work by staff and require a tech-transfer sign-off.' },
    ],
  },

  /* ---------------------------------------------------------------- 9 */
  {
    id: 'osi',
    title: 'Does it need to be OSI-approved?',
    help: 'OSI approval is the practical definition of "open source" — the label is not just a philosophical badge, it is the switch that a lot of infrastructure keys off. Choosing a non-approved license is a legitimate decision, but it should be a decision, not an accident.',
    when: a => !!a.kind && a.philosophy !== 'protect' && a.sharealike !== 'nc',
    options: [
      {
        v: 'yes', label: 'Yes — it must be recognised as open source',
        hint: 'Required for: inclusion in Debian, Fedora and Homebrew; most foundation and corporate contribution policies; a lot of public-sector procurement; grant conditions that specify open source; and any claim that your project "is open source".',
        gate: l => l.osi, gateReason: () => 'Not approved by the Open Source Initiative.',
      },
      {
        v: 'prefer', label: 'Strongly prefer it, but I would trade it for the right terms',
        hint: 'You get the practical benefits by default, but a non-approved license can still win if it is clearly the better fit.',
        score: l => l.osi ? [3, 'OSI-approved, so registries, distributions and corporate policies treat it as open source.']
                          : [-5, 'Not OSI-approved, so tooling and policies will treat your project as proprietary.'],
      },
      {
        v: 'no', label: 'No — I am willing to publish something that is not open source',
        hint: 'Reasonable when the restriction is the whole point: a noncommercial research tool, an ethical-use clause, or a product defending itself against cloud resellers.',
        score: () => null,
        note: 'Going non-OSI has concrete costs, not just reputational ones. Debian, Fedora and Red Hat will not package it. GitHub will not show a license badge and will label the repository as having custom terms. Corporate dependency scanners flag it, which quietly removes you from a lot of enterprise stacks. Some contributors will decline on principle, and OSS-only grant funding is off the table. Take all of that knowingly, and do not describe the result as open source — that is the specific claim the OSI polices, and getting it wrong damages trust more than the license ever earns you.',
      },
    ],
  },

  /* ---------------------------------------------------------------- 10 */
  {
    id: 'monetize',
    title: 'Do you plan to sell commercial licenses for it?',
    help: 'Selling an exception to your own copyleft license is a legitimate and well-worn business model — but only if you own or have been assigned all the copyright.',
    when: a => a.kind === 'code' && a.philosophy !== 'pd',
    options: [
      { v: 'yes', label: 'Yes — open core or dual licensing',
        score: l => l.family === 'source-available' ? [6, 'Built for exactly this: the license itself is the thing customers pay to be released from.']
                 : l.copyleft === 'network' && isOSS(l) ? [6, 'Strong enough that commercial users will want to buy an exception, while staying open source.']
                 : l.copyleft === 'project' ? [4, 'Copyleft creates the demand for a paid exception.']
                 : l.family === 'permissive' || l.family === 'public-domain' ? [-6, 'Nobody buys an exception to a license that already permits everything.'] : null,
        note: 'You will need a CLA or copyright assignment from every contributor. Retrofitting one later is painful and drives people away — set it up on day one.' },
      { v: 'no', label: 'No', score: () => null },
    ],
  },

  /* ---------------------------------------------------------------- 11 */
  {
    id: 'length',
    title: 'Short and readable, or thorough and precise?',
    help: 'A tiebreaker, not a principle. Short licenses are easier to trust; long ones cover more ground.',
    when: a => !!a.kind,
    options: [
      { v: 'short', label: 'Short — I want to understand every line',
        score: l => l.reading === 'short' ? [3, 'Short enough to read in a minute.'] : l.reading === 'long' ? [-2, 'Thousands of words.'] : null },
      { v: 'thorough', label: 'Thorough — cover the edge cases',
        score: l => l.reading === 'long' ? [2, 'Comprehensive coverage of edge cases.'] : l.reading === 'medium' ? [1, 'Reasonably detailed.'] : null },
      { v: 'either', label: 'No preference', score: () => null },
    ],
  },
];

/* ==========================================================================
   Scorer
   ========================================================================== */
window.evaluate = function evaluate(answers) {
  const results = window.LICENSES.map(l => ({ license: l, score: 0, pros: [], cons: [], notes: [], excluded: null }));
  const byId = Object.fromEntries(results.map(r => [r.license.id, r]));
  const notes = [];

  for (const q of window.QUESTIONS) {
    if (q.when && !q.when(answers)) continue;
    const v = answers[q.id];
    if (v == null) continue;
    const opt = q.options.find(o => o.v === v);
    if (!opt) continue;
    if (opt.note) notes.push({ q: q.title, text: opt.note });
    if (q.note) notes.push({ q: q.title, text: q.note });

    for (const r of results) {
      // Question-level gate (kind)
      if (q.gate && !q.gate(r.license, v) && !r.excluded) r.excluded = q.gateReason(v);
      // Option-level gate
      if (opt.gate && !opt.gate(r.license, v) && !r.excluded) r.excluded = opt.gateReason(v);
      if (!opt.score) continue;
      const out = opt.score(r.license, v);
      if (!out) continue;
      // A rule may force which column its sentence lands in: a near-miss can
      // still score positively without being something to recommend it for.
      const [pts, reason, force] = out;
      r.score += pts;
      if (reason) ((force === 'con' || (force !== 'pro' && pts < 0)) ? r.cons : r.pros).push(reason);
    }
  }

  // Adoption is a real criterion, not just a tiebreaker. Between two licenses
  // with the same terms, the familiar one is cheaper to adopt: tooling already
  // detects it, lawyers already have an opinion, contributors already trust it.
  // This is what keeps Artistic-2.0 and AFL-3.0 from beating MIT on a technical
  // detail neither the author nor their users will ever exercise.
  for (const r of results) {
    const l = r.license;
    r.score += l.uses * 1.6;
    if (l.uses >= 4) r.pros.push('Widely used, so tooling and reviewers already recognise it.');
    if (l.uses <= 1) { r.score -= 3; r.cons.push('Rarely used, which invites questions in any license review.'); }

    // Some licenses are technically fine but live inside one community. Outside
    // it they are all cost and no benefit, which raw popularity understates.
    if (l.niche) { r.score -= 5; r.cons.push(`In practice confined to ${l.niche}; elsewhere it is unfamiliar without being any better.`); }
    if (l.rejected) { r.score -= 4; r.cons.push(l.rejected); }
  }

  const ranked = results.filter(r => !r.excluded).sort((a, b) => b.score - a.score || b.license.uses - a.license.uses);
  const excluded = results.filter(r => r.excluded);
  return { ranked, excluded, notes };
};

/* ==========================================================================
   Compatibility — "can code under A be included in a project released as B?"
   --------------------------------------------------------------------------
   Returns { level: 'yes' | 'conditional' | 'no', note }.
   This encodes the mainstream reading (FSF + SPDX + common practice). Edge
   cases exist; the note says so where they matter.
   ========================================================================== */

const PERMISSIVE_ANY = ['MIT', 'MIT-0', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Zlib',
  'BSL-1.0', 'Unlicense', 'CC0-1.0', 'PostgreSQL', 'NCSA', 'WTFPL', 'Artistic-2.0', 'CDLA-Permissive-2.0'];

const GPL2_FAMILY   = ['GPL-2.0-only', 'GPL-2.0-or-later'];
const GPL3_FAMILY   = ['GPL-3.0-only', 'GPL-3.0-or-later'];
const AGPL_FAMILY   = ['AGPL-3.0-only', 'AGPL-3.0-or-later'];
const GPL_INCOMPAT  = ['CDDL-1.0', 'EPL-1.0', 'MS-PL', 'OSL-3.0', 'AFL-3.0'];
const NOT_OSS       = ['SSPL-1.0', 'BUSL-1.1', 'Elastic-2.0', 'PolyForm-Noncommercial-1.0.0',
  'PolyForm-Small-Business-1.0.0', 'Hippocratic-2.1', 'CC-BY-NC-4.0'];

// 'PROPRIETARY' is a valid target: a closed-source product you ship.
window.COMPAT_TARGETS = ['MIT', 'Apache-2.0', 'MPL-2.0', 'LGPL-3.0-or-later', 'EPL-2.0',
  'GPL-2.0-only', 'GPL-3.0-or-later', 'AGPL-3.0-or-later', 'EUPL-1.2', 'PROPRIETARY'];

window.COMPAT_SOURCES = ['MIT', '0BSD', 'BSD-3-Clause', 'ISC', 'Apache-2.0', 'MPL-2.0',
  'LGPL-2.1-or-later', 'LGPL-3.0-or-later', 'EPL-2.0', 'EPL-1.0', 'CDDL-1.0', 'MS-PL',
  'GPL-2.0-only', 'GPL-2.0-or-later', 'GPL-3.0-or-later', 'AGPL-3.0-or-later', 'EUPL-1.2',
  'OSL-3.0', 'AFL-3.0', 'SSPL-1.0', 'BUSL-1.1', 'Elastic-2.0'];

window.compat = function compat(src, tgt) {
  const Y = n => ({ level: 'yes', note: n });
  const C = n => ({ level: 'conditional', note: n });
  const N = n => ({ level: 'no', note: n });

  if (src === tgt) return Y('Same license.');

  const gplish  = [...GPL2_FAMILY, ...GPL3_FAMILY, ...AGPL_FAMILY, 'LGPL-2.1-or-later', 'LGPL-3.0-or-later', 'EUPL-1.2'];
  const isGPLTarget = gplish.includes(tgt);

  /* --- sources that are not open source ------------------------------- */
  if (NOT_OSS.includes(src)) {
    if (tgt === 'PROPRIETARY')
      return C('Permitted only within the license\'s own use limits — read the specific carve-out. It is not a general grant.');
    return N('Not an open source license. Its use restrictions cannot be satisfied by an open source project.');
  }

  /* --- permissive sources go anywhere --------------------------------- */
  if (PERMISSIVE_ANY.includes(src)) {
    if (src === 'CC0-1.0') return Y('Public domain dedication. Note it withholds patent rights explicitly.');
    if (src === 'Artistic-2.0' && isGPLTarget) return Y('FSF-classified as GPL-compatible.');
    return Y('Permissive. Keep the copyright notice and license text with the code.');
  }

  /* --- Apache-2.0 ------------------------------------------------------ */
  if (src === 'Apache-2.0') {
    if (tgt === 'GPL-2.0-only')
      return N('Incompatible. The FSF reads Apache-2.0\'s patent-termination and indemnification clauses as restrictions GPLv2 does not allow.');
    if (tgt === 'LGPL-2.1-or-later')
      return C('Only via the "or later" upgrade path to LGPL-3.0. Not possible with LGPL-2.1-only.');
    return Y('Apache-2.0 combines into this. Preserve the NOTICE file and mark changed files.');
  }

  /* --- MPL-2.0 --------------------------------------------------------- */
  if (src === 'MPL-2.0') {
    if (isGPLTarget)
      return Y('MPL-2.0\'s Secondary Licenses clause makes it GPL-compatible, unless the author added the Exhibit B "Incompatible With Secondary Licenses" notice.');
    return C('Allowed as part of a Larger Work. The MPL files themselves stay MPL and your changes to them must be published.');
  }

  /* --- LGPL ------------------------------------------------------------ */
  if (src === 'LGPL-2.1-or-later') {
    if (tgt === 'PROPRIETARY')
      return C('Allowed if you link dynamically and let users relink against a modified library. Static linking requires shipping object files.');
    if (['MIT', 'Apache-2.0', 'MPL-2.0', 'EPL-2.0'].includes(tgt))
      return C('The LGPL parts remain LGPL and the relinking obligation still applies to your distribution.');
    return Y('LGPL-2.1-or-later can be taken up into any GPL version.');
  }
  if (src === 'LGPL-3.0-or-later') {
    if (tgt === 'GPL-2.0-only') return N('LGPL-3.0 is built on GPL-3.0 terms, which GPL-2.0-only cannot accept.');
    if (tgt === 'PROPRIETARY')
      return C('Dynamic linking plus relinking rights, and anti-tivoization applies if you ship consumer hardware.');
    if (['MIT', 'Apache-2.0', 'MPL-2.0', 'EPL-2.0'].includes(tgt))
      return C('The LGPL parts stay LGPL and the relinking obligation travels with your distribution.');
    return Y('Compatible with GPL-3.0 and AGPL-3.0.');
  }

  /* --- EPL ------------------------------------------------------------- */
  if (src === 'EPL-2.0') {
    if (tgt === 'GPL-2.0-only' || tgt === 'GPL-3.0-or-later' || AGPL_FAMILY.includes(tgt) || tgt === 'GPL-2.0-or-later')
      return C('Only if the author included the "Secondary Licenses" notice naming GPL-2.0-or-later. Without it, incompatible.');
    if (tgt === 'PROPRIETARY') return C('Allowed in a Larger Work; the EPL Contributions stay EPL and their source must be available.');
    return C('EPL files stay EPL and their source must be made available.');
  }
  if (src === 'EPL-1.0') {
    if (isGPLTarget) return N('EPL-1.0 is GPL-incompatible and has no secondary-license escape hatch.');
    if (tgt === 'PROPRIETARY') return C('Allowed in a Larger Work; EPL Contributions stay EPL.');
    return C('EPL files stay EPL and their source must be made available.');
  }

  /* --- other GPL-incompatible weak copylefts ---------------------------- */
  if (GPL_INCOMPAT.includes(src)) {
    if (isGPLTarget) return N(`${src} is classified GPL-incompatible by the FSF.`);
    if (tgt === 'PROPRIETARY')
      return src === 'OSL-3.0' || src === 'AFL-3.0'
        ? (src === 'AFL-3.0' ? C('Permissive, so proprietary use is fine — but the license is unusual enough to attract legal review.')
                             : N('OSL-3.0 treats External Deployment as distribution, so a hosted or shipped proprietary derivative must publish source.'))
        : C('Allowed in a Larger Work; the licensed files themselves stay under this license.');
    return C('The licensed files stay under this license; your own files need not.');
  }

  /* --- GPL family sources ------------------------------------------------ */
  if (src === 'GPL-2.0-only') {
    if (tgt === 'GPL-2.0-only') return Y('Same license.');
    if (tgt === 'GPL-2.0-or-later') return C('Permitted, but the resulting combined work is locked to GPL-2.0-only.');
    return N('GPL-2.0-only cannot be relicensed, so it cannot enter a GPL-3.0, AGPL, permissive or proprietary work.');
  }
  if (src === 'GPL-2.0-or-later') {
    if (GPL2_FAMILY.includes(tgt) || GPL3_FAMILY.includes(tgt) || AGPL_FAMILY.includes(tgt))
      return Y('The "or later" clause lets it move up to whichever GPL version the target uses.');
    return N('Strong copyleft. The whole work would have to be GPL.');
  }
  if (GPL3_FAMILY.includes(src)) {
    if (GPL3_FAMILY.includes(tgt)) return Y('Same license family.');
    if (AGPL_FAMILY.includes(tgt)) return Y('GPL-3.0 code may be combined into an AGPL-3.0 work.');
    if (tgt === 'GPL-2.0-only') return N('GPL-2.0-only cannot accept GPL-3.0 terms.');
    return N('Strong copyleft. The entire distributed work must be GPL-3.0.');
  }
  if (AGPL_FAMILY.includes(src)) {
    if (AGPL_FAMILY.includes(tgt)) return Y('Same license.');
    if (GPL3_FAMILY.includes(tgt))
      return C('Sections 13 of both licenses permit the combination, but the AGPL network clause keeps applying to the AGPL portion. In practice, treat the result as AGPL.');
    return N('Network copyleft. The whole work, including hosted use, must be AGPL.');
  }

  /* --- EUPL -------------------------------------------------------------- */
  if (src === 'EUPL-1.2') {
    if (isGPLTarget || ['MPL-2.0', 'EPL-2.0'].includes(tgt))
      return Y('The EUPL Appendix lists this as a compatible licence, so the combined work may be released under it.');
    return N('Copyleft, and the target is not on the EUPL\'s compatibility list.');
  }

  return C('Check the specific terms — this combination is not a standard pattern.');
};

/* ==========================================================================
   The map: how the whole decision space is organised
   ========================================================================== */
window.MAP = [
  {
    axis: 'What is being licensed',
    why: 'Software licenses lack the provisions content needs, and content licenses lack the source-code and patent provisions software needs. Getting this wrong is the most common mistake.',
    branches: [
      { label: 'Source code',   leads: 'The full code catalogue below', ids: [] },
      { label: 'Documentation and media', leads: 'Creative Commons', ids: ['CC-BY-4.0', 'CC-BY-SA-4.0', 'CC0-1.0'] },
      { label: 'Datasets',      leads: 'Data-specific or CC0', ids: ['CC0-1.0', 'CDLA-Permissive-2.0', 'ODbL-1.0'] },
      { label: 'Typefaces',     leads: 'One real answer', ids: ['OFL-1.1'] },
      { label: 'Hardware designs', leads: 'CERN OHL v2, in three strengths', ids: ['CERN-OHL-P-2.0', 'CERN-OHL-W-2.0', 'CERN-OHL-S-2.0'] },
    ],
  },
  {
    axis: 'How far the sharing obligation reaches',
    why: 'This is the spine of the whole decision. Each step outward buys a stronger guarantee that derivatives stay open, and costs you some set of potential adopters.',
    branches: [
      { label: 'Nothing required', leads: 'Public-domain-equivalent', ids: ['0BSD', 'MIT-0', 'Unlicense', 'CC0-1.0'] },
      { label: 'Keep my notice',   leads: 'Permissive', ids: ['MIT', 'Apache-2.0', 'BSD-3-Clause', 'ISC'] },
      { label: 'Share changes to my files', leads: 'File-level copyleft', ids: ['MPL-2.0', 'EPL-2.0', 'CDDL-1.0'] },
      { label: 'Keep the library free',     leads: 'Library copyleft', ids: ['LGPL-3.0-or-later', 'LGPL-2.1-or-later'] },
      { label: 'Open the whole program',    leads: 'Strong copyleft', ids: ['GPL-3.0-or-later', 'GPL-2.0-only', 'EUPL-1.2'] },
      { label: 'Open it even when only hosted', leads: 'Network copyleft', ids: ['AGPL-3.0-or-later', 'OSL-3.0'] },
      { label: 'Block competitors outright', leads: 'Source-available — not open source', ids: ['BUSL-1.1', 'Elastic-2.0', 'SSPL-1.0', 'PolyForm-Noncommercial-1.0.0'] },
    ],
  },
  {
    axis: 'Patent exposure',
    why: 'A copyright license does not automatically license patents. If a contributor holds a patent reading on the code they contributed, an express grant is what stops them asserting it against your users.',
    branches: [
      { label: 'Express grant plus retaliation', leads: 'The safe default for anything corporate', ids: ['Apache-2.0', 'MPL-2.0', 'EPL-2.0', 'GPL-3.0-or-later', 'AGPL-3.0-or-later'] },
      { label: 'Implied at best', leads: 'Fine for personal projects', ids: ['MIT', 'BSD-3-Clause', 'ISC', 'GPL-2.0-only'] },
      { label: 'Expressly withheld', leads: 'Read carefully before adopting', ids: ['CC0-1.0'] },
    ],
  },
  {
    axis: 'Compatibility constraints',
    why: 'Your inbound dependencies can decide this for you. Licenses also differ in what they can absorb — the classic traps are Apache-2.0 into GPL-2.0-only, and CDDL into anything GPL.',
    branches: [
      { label: 'Combines with almost anything', leads: 'Permissive', ids: ['MIT', 'BSD-3-Clause', 'ISC', '0BSD'] },
      { label: 'GPL-compatible copyleft', leads: 'Safe inside the GNU ecosystem', ids: ['MPL-2.0', 'LGPL-3.0-or-later', 'GPL-3.0-or-later', 'AGPL-3.0-or-later'] },
      { label: 'Deliberately GPL-incompatible', leads: 'Creates permanent friction', ids: ['CDDL-1.0', 'EPL-1.0', 'MS-PL', 'OSL-3.0', 'AFL-3.0'] },
      { label: 'Compatible by an explicit list', leads: 'The EUPL approach', ids: ['EUPL-1.2'] },
    ],
  },
  {
    axis: 'Attribution and naming',
    why: 'Attribution is the minimum thing most authors want, and the thing most easily lost. Some licenses go further and protect your project\'s name.',
    branches: [
      { label: 'None required', leads: 'Frictionless copy-paste', ids: ['0BSD', 'MIT-0', 'CC0-1.0', 'Unlicense'] },
      { label: 'Notice in source only', leads: 'No binary attribution list needed', ids: ['BSL-1.0', 'Zlib'] },
      { label: 'Notice everywhere', leads: 'The normal case', ids: ['MIT', 'Apache-2.0', 'ISC'] },
      { label: 'Notice plus name protection', leads: 'Endorsement or trademark clauses', ids: ['BSD-3-Clause', 'Apache-2.0', 'OFL-1.1'] },
    ],
  },
];
