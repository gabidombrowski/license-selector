# License Selector

A local, offline tool for choosing an open source license — and for
understanding what you are giving up when you do.

Most license pickers ask two questions and hand you MIT. This one walks the
whole decision space: what you are licensing, how far the sharing obligation
should reach, patent exposure, compatibility with what you already depend on,
and what attribution you want. It then explains every point of the
recommendation, including the trade-off you are accepting.

## Running it

```bash
npm start
```

Then open <http://localhost:4173>. No dependencies, no build step, no network
access at runtime — `server.mjs` is a ~50-line static file server using only
Node's standard library. You can also just open `index.html` directly from
disk; everything is loaded with plain `<script>` tags so `file://` works too.

## What's in it

- **Wizard** — an adaptive questionnaire. Questions appear based on earlier
  answers, and every recommendation shows the specific reasons behind its
  score, in both directions.
- **Decision map** — the five axes that cover essentially every licensing
  decision, laid out at once, so you can see what an answer costs before
  committing to it.
- **Catalogue** — 50 licenses, filterable. Includes the source-available
  licenses that are *not* open source, because you should be able to see what
  you are rejecting.
- **Compare** — up to four licenses side by side across 19 attributes.
- **Compatibility matrix** — 220 directed verdicts on whether code under one
  license can be incorporated into a project released under another. Direction
  matters; compatibility is rarely symmetric.
- **LICENSE generator** — fills in your details and produces a complete file,
  plus SPDX headers, package-manifest fields, GNU-style file notices and
  `NOTICE` files where the license requires one.
- **Applying it** — the parts people get wrong after choosing: dependencies,
  dual licensing, CLAs versus DCO, and relicensing later.

## Project layout

```
index.html              markup and script tags
assets/styles.css       all styling, light and dark
assets/app.js           routing, rendering, LICENSE generation
data/licenses.js        the curated knowledge base — 50 licenses
data/decision.js        questions, scoring model, compatibility rules
data/license-texts.js   generated: verbatim SPDX texts, bundled for offline use
server.mjs              zero-dependency static server
tools/check.mjs         consistency check over the data files
tools/refresh-texts.mjs re-fetches the SPDX texts
```

The interesting files are `data/licenses.js` and `data/decision.js`. The first
is the knowledge base — each license's attributes, what it is good for, and
what to watch out for. The second holds the questions, the scoring rules and
the compatibility logic. Both are plain data with comments explaining the
non-obvious calls.

## Maintaining it

```bash
node tools/check.mjs          # verify the data files are consistent
node tools/refresh-texts.mjs  # re-fetch license texts from SPDX
```

`check.mjs` verifies that every license has a bundled text, that every
permission/condition/limitation chip resolves to a definition in the right
column, that internal claims agree with each other, that every license id
named in the map and matrix exists, and that the scorer does not throw or
regress. It runs in CI before every deploy.

`refresh-texts.mjs` is the only thing that touches the network, and only when
you run it. It reads the license ids straight out of `data/licenses.js`, so
adding a license to the catalogue and re-running it is enough to bundle the
text.

## Sources

License texts are verbatim from the
[SPDX license list](https://github.com/spdx/license-list-data) (CC0-1.0).
Compatibility verdicts follow the mainstream reading — the FSF's license
classifications, the OSI's approval list, and SPDX identifiers.

## Not legal advice

This encodes the common interpretation of these licenses in a form you can
reason about quickly. License interpretation depends on your jurisdiction, how
your code is linked and distributed, and facts this app knows nothing about.
For anything commercially significant, have a lawyer confirm it.

## License

MIT — see [LICENSE](LICENSE).
