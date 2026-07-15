# Skill Procedure Library

This repository contains 952 reviewed, portable skill packages exported from a frozen release set. Each package lives under `skills/<id>/` and starts at `SKILL.md`.

## Licensing

This is a mixed-license collection. No repository-wide MIT license or other blanket license applies. Check [LICENSE.md](LICENSE.md), the package's own `LICENSE` and `NOTICE` files when present, and [provenance/sources.json](provenance/sources.json) before reuse.

- Apache-2.0 packages: 866
- MIT packages: 86

## Integrity and provenance

The public export contains only sources approved as `allow-with-notices`. Conditional and excluded lineages are not present. Internal byte-exact reconstruction files under `references/source/` are deliberately omitted. Required progressive-disclosure and reviewed variant resources remain bundled.

- Source lineage records: 1,006
- Direct compatibility aliases: 54
- Verified upstream groups: 10
- File hashes: [provenance/export-manifest.json](provenance/export-manifest.json)

Run the zero-dependency public release audit with:

```sh
node scripts/validate.mjs
```

Read [METHODOLOGY.md](METHODOLOGY.md) for the GPT-5.6-oriented reduction and validation method. Provenance and deduplication follow the playfully named but legally precise [Finders Keepers, Losers Weepers Policy](FINDERS_KEEPERS_POLICY.md).

## Use

Copy a package directory into a compatible agent's skills directory, or read its `SKILL.md` directly. Review scripts before execution and honor the authorization, approval, and safety boundaries in each procedure.
