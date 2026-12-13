# Toolbox for City Changers

English, German and Slovenian handbook, plus a German Einfache Sprache edition,
for the Erasmus+ Toolbox for City Changers
project. Built with Astro and published as a static site on GitHub Pages.

## Setup and development

Requires **Node ≥22.23.4** and **Python ≥3.12**. In your Python environment,
install the asset tooling; add the export dependencies for PDF/EPUB builds:

```sh
pnpm install --frozen-lockfile
python3 -m pip install -r design/requirements.txt
python3 -m pip install -r requirements.txt  # Optional locally; WeasyPrint also needs platform libraries

pnpm run dev --background      # Local site with hot reload
pnpm run build               # Static site, PDF/EPUB exports and search index
pnpm run preview             # Serve the production build
```

Manage the background server with `pnpm exec astro dev status`, `pnpm exec astro dev logs`
and `pnpm exec astro dev stop`.

Search (`pnpm run build:search`) and PDF/EPUB downloads (`pnpm run build:downloads`)
both write into `dist/` and work in dev once built (or after a full `pnpm run build`),
returning 404 beforehand. Missing export dependencies produce a warning locally; CI requires them.
Normal dev/build commands never regenerate artwork or narration.

## Content and configuration

- **English is the editorial source:** edit `src/content/book/en/` and
  `src/content/pages/en/`, then update German and Slovenian, including headings,
  examples, questions, references and captions. Automated checks compare structure
  and sources; translation meaning still needs editorial review.
- **URLs:** English lives at `/` and `/book/…`; other languages at `/<lang>/`
  and `/book/<lang>/…`. Prefixed English URLs redirect to their canonical paths.
- **Einfache Sprache:** the separate German edition uses `de-x-einfach`.
  Readers select Deutsch and use the “Einfache Sprache” checkbox below the
  language picker to switch reading editions on the equivalent page.
  The checkbox uses an unanimated client-side swap, preserving the exact scroll
  offset, focus and open mobile menu. The footer toggle anchors the footer
  instead. Ordinary links still reload normally.
  Update it alongside German; keep short, clear sentences and explain specialist
  terms. Editorial basis and remaining review: [edition notes](reports/einfache-sprache-de.md).
  It has no narration and is not a certified Leichte Sprache translation.
- **Site settings:** edit `handbook.config.ts` for the URL, base path, download
  slug and languages. Run `pnpm run sync:config` afterward to update `.pages.yml`,
  `public/robots.txt` and `public/site.webmanifest`.
- **Colors:** `design/colors.json` is the source of truth. Use semantic CSS
  variables; after registry edits, run `pnpm run colors:generate` and
  `pnpm run colors:check`. Never hand-edit generated color files.
- **Resource PDFs:** upload and replace files in Pages CMS → Documents
  (`public/resources/`). Link to `/resources/filename.pdf` from chapter Markdown
  or glossary definitions. Glossary definitions support inline Markdown links,
  emphasis and code; PDFs themselves must be edited in their source application.
  PDF/EPUB handbook exports link to the online resource files.

## Design assets

See the [brand library guide](design/README.md) for sources, exports and releases.
The live guide is at `/brand` (unlisted, not access-controlled).

Start with `pnpm run design:plan`; validate with `pnpm run design:check`.
Regenerate only the requested assets—mascot videos require explicit approval.
For static mascot edits, use `python3 design/scripts/build-design.py --stills`.

Website builds prepare lightweight previews and release links. Original assets
and the complete brand kit live in immutable, checksum-verified GitHub Releases.

## Book audio

See the [audio guide](audio/README.md) for generation, testing and publication.
Preparation needs FFmpeg/ffprobe; publishing needs an authenticated GitHub CLI.

- `pnpm run audio:plan` reports narration readiness and generation cost.
- `pnpm run audio:prepare` assembles retained narration without paid calls or uploads.
  The complete local edition goes into `public/audio/`; stale managed folders
  are pruned after success. Private recordings and API responses stay in `.cache/audio/`.
- Dev serves local MP3s/M4Bs; Git ignores them and production builds exclude them.
  Production media comes from GitHub Releases; only cue JSON stays on the site.
- Generation is manual and budget-capped. Commit a reviewed edition on a branch,
  push that branch, then explicitly publish with `pnpm run audio:release --publish`
  before merging its manifests to `main`. Keep credentials out of Git.

## Validation

Run these before merging, and again after rebasing content changes:

```sh
pnpm run check:config    # Generated site/CMS configuration
pnpm run check:glossary  # Term coverage and dictionaries
pnpm run build
pnpm run check:site      # Built pages, translations, links, sitemap and search
pnpm run audio:test     # Offline pipeline, player and release tests
```

For a prepared audio edition, also run `pnpm run audio:check` and
`pnpm run audio:release` (offline attachment verification; no uploads).

## Deployment and analytics

Pull requests and pushes to `main` use the same validation pipeline in
`.github/actions/validate-site/action.yml`: public audio release verification,
design validation, production build and regression tests. Draft, missing or
incomplete audio releases fail PR checks before building. Publish audio first,
then rerun PR checks; a green offline build alone is not release readiness.
Verification is read-only and uses the workflow's read-only token on PRs,
including forks; it never requires narration credentials or local recordings.
Main rechecks the release immediately before uploading Pages, publishes or reuses
the matching brand release, and deploys. Deployment never generates narration
or uploads an audio edition.

Protect `main` with required `build` checks (GitHub Actions), strict up-to-date
branches and required PRs, enforced for administrators too. Do not bypass these
checks. The parity regression test guards the shared pipeline and deployment
ordering. These gates prevent the green-PR/unpublished-audio failure; external
GitHub outages, permissions changes or deleted releases can still fail deployment.

Cookieless [Plausible](https://plausible.io) tracking is production-only. Set the
repository variables `PLAUSIBLE_DOMAIN` and `PLAUSIBLE_SCRIPT_SRC` (the site's
`pa-….js` URL); unset values disable tracking. Enable download/outbound events in
Plausible and verify a real visit after deployment.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/content/`, `src/data/` | MDX pages, book catalogue, navigation, translations and glossary |
| `src/components/`, `src/layouts/` | Shared UI and page layouts |
| `src/lib/`, `src/scripts/` | Rendering, URL helpers and browser interactions |
| `scripts/bin/`, `scripts/handbook/`, `scripts/lib/` | Site checks, export builders and shared tooling |
| `design/` | Brand sources, asset inventory, tooling and documentation |
| `audio/`, `scripts/audio/` | Narration configuration, edition manifests and pipeline |

## License

Code: [AGPL-3.0](LICENSE), Bernhard Hayden. Handbook contents:
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), Wir machen Wien,
Changing Cities & Prostorož, unless stated otherwise.
Site code inspired by [Electric Book](https://github.com/electricbookworks/electric-book) by Electric Book Works.
