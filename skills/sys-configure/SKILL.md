---
name: sys-configure
description: "Configure Claude Octopus — redirects to /octo:setup interactive wizard"
id: sys-configure
type: skill
title: "Sys Configure"
action: execute
category: developer-productivity
domain: claude-octopus
license: "MIT"
source_ref: "skill-provenance:sys-configure"
modified: true
---

# Configuration → Setup Redirect

This skill is an alias for `/octo:setup`. When triggered, invoke the setup command directly.

**Action:** Run `/octo:setup` — the interactive setup wizard handles all configuration:
- Provider installation and auth
- RTK token optimization
- Work mode selection
- First-run onboarding

Do NOT duplicate setup logic here. Just invoke the setup skill.
