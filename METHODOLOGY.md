# Methodology

This library applies a conservative GPT-5.6-oriented reduction method: state routing and execution instructions once, remove redundant import packaging, keep procedures direct, and move optional depth into linked resources without discarding behavior. The approach is informed by OpenAI's official [latest-model guidance](https://developers.openai.com/api/docs/guides/latest-model) and [prompt-engineering guide](https://developers.openai.com/api/docs/guides/prompt-engineering).

## Release method

1. Inventory every registered skill and its bundled resources.
2. Pin provenance and license evidence before considering a public export.
3. Merge only independently reviewed near-duplicates, keeping direct aliases and every material trigger, safety boundary, provider or version branch, failure mode, and validation requirement.
4. Keep the core `SKILL.md` concise; retain optional detail under directly linked progressive or variant resources.
5. Build only from an externally hash-pinned frozen release set.
6. Exclude internal exact-reconstruction files and every unresolved, conditional, or excluded source lineage.
7. Sanitize portable text resources, preserve package legal files byte-for-byte, verify relative links, reject unsafe secret files, and publish deterministic file hashes.

Reduction is accepted only when the exported skill remains behaviorally usable. Similarity alone is never authority to delete a procedure or a stricter constraint.
