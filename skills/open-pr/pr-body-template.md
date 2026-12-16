<!-- The PR description, written from the feature's documents for a reviewer (a person or an agent) who hasn't read them. Short: what and why first, then proof. When the project has .github/pull_request_template.md, its sections win and this content goes into them. Links point at the head commit so they don't move. Remove every guidance comment. -->

## What and why
<!-- Two or three sentences from the spec's Problem and Goal: what the user gets. -->

## What changed
<!-- One line per commit, in order: what it does, in plain words. -->

## Evidence
<!-- From verdict.md: each acceptance criterion and what proves it (a test, or validate evidence). The suite's summary line. -->

## Screenshots
<!-- Only with `fbs pr evidence` JSON: each file as ![<criterion>](<url>), one per driven criterion. Otherwise remove this section. -->

## After the deploy
<!-- Only when `fbs status show` lists rollout criteria: each one (`AC<n>` and its text), which can only be shown once this is deployed and is checked after the merge. Otherwise remove this section. -->

## Risks and rollout
<!-- The design's main risks in one line each, and how it reaches users. Say whether it's a one-way door (a migration, data written, an outside system changed) or a two-way door (revertable by reverting this PR). -->

## Documents
<!-- Links at the head commit: spec, design, overview, verdict (and plan). -->
