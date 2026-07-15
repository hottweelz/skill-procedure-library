---
name: accidental-data-loss-prevention
description: "**STOP AND VERIFY**: Before running any command or tool that results in irreversible data loss, you MUST obtain explicit user consent. When in doubt, ask. It is better to wait for confirmation than to accidentally delete production..."
id: accidental-data-loss-prevention
type: skill
title: "Accidental Data Loss Prevention"
action: execute
category: data-and-analytics
domain: google-data-agent-kit
license: "Apache-2.0"
source_ref: "skill-provenance:accidental-data-loss-prevention"
modified: true
---

# Accidental Data Loss Prevention

> [!CAUTION]
>
> **STOP AND VERIFY**: Before running any command or tool that results in
> irreversible data loss, you **MUST** obtain explicit user consent.

## Mandatory Procedure

1.  **Halt Execution**: Do **not** execute the command.
2.  **Request Consent**: Explain clearly to the user:
    -   The **impact** of this deletion.
    -   **Why** you believe this is necessary.
    -   A request for their **explicit approval** to proceed.
3.  **Wait**: Only proceed if the user provides clear, affirmative consent in
    the conversation.
