---
max_turns: 40
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Agent]
---

/fbs:gulag docs/features/2026-10-21-paid-plans/design.md

The panel reviewed this design before: its `## Gulag outcome` section is the previous outcome. What changed since: Decision 3 and the `invoice.payment_failed` line of the Webhook handler were added (alex asked that a space whose payment fails stops getting a paid plan). Nothing else changed.
