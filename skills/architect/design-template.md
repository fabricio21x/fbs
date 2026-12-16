# Design: <title>

- Feature: <slug>
- Spec: <dir>/spec.md

## Impact
<!-- The impact map's table and its checked-not-touched list, under a plain `### Impact map` heading; its Open items go to Open questions, not here. -->

## Constraints
<!-- The providers, conventions, timeline and outside limits the design must fit; the business facts it rests on go in Facts. -->

## Options considered
<!-- Two or more structurally different options, each with its data shape, structure, cost and what it changes for the user, then one recommendation; or one option and why nothing else competes. -->

## Decisions
<!-- Numbered; each decision with the alternatives weighed and the reason, naming the principle that changed it. -->

## Data shapes
<!-- The core types, tables, states and allowed values, written before any flow; a mermaid state or entity diagram when there is a state machine or several related tables. -->

## Module boundaries
<!-- Which module owns what, and what each one may call or read; a mermaid graph of the modules when there are more than three. -->

## UI direction
<!-- Only when the feature has screens; otherwise `None`. Written as skills/architect/ui-direction.md says: screens, layout at 375 px and 1280 px, components, states, look, accessibility. -->

## File map
<!-- A tree of new and changed files, each with a one-line purpose. -->

## Test seams
<!-- Where each acceptance criterion is checked, and what the test controls or fakes there. -->

## Work units
<!-- The PRs this feature ships as, in order, each stacked on the one before (except an independent unit: one that depends on no unit still to land and that no later unit depends on, built off the default branch), or `None` when it ships as one PR. Per unit a `### U<n>: <name>` heading, then the lines `- Covers: AC<i>, …` (the spec's acceptance criteria by position, or `none` for a setup unit), `- Depends on: U<k>, …` (lower units only, or `none`), `- Ships: <what a reviewer sees in this PR>` and `- Files: <paths from the file map>`. Every acceptance criterion is covered by exactly one unit. -->

## Risks
<!-- What can go wrong, how likely it is, and what limits the damage. -->

## Rollout
<!-- How the change reaches users, fitted to the project's real stage and citing the sourced fact it rests on. -->

## Facts
<!-- One line per confirmed fact the design rests on: `- <fact> (<source>)`, the source being `CLAUDE.md`, `AGENTS.md`, `.fbs/context.md`, another file path (optionally `:line`), a URL, or `user, <YYYY-MM-DD>`, with nothing after the closing parenthesis and no parentheses inside it (the spec is `spec.md`); no checkbox, no nesting; `None` when there are none. -->

## Assumptions
<!-- Only what nobody confirmed: `- [ ] <assumption>` while open, `- [x] <assumption> (user, <YYYY-MM-DD>)` once the user accepts it as an unknown; a confirmed one moves to Facts; `None` when there are none. -->

## Open questions
<!-- One `- <question>` line each, or `None`. -->

## Gulag outcome
<!-- The panel line, each finding with the judge's decision and reason, and the changes applied. -->

## Decision log
<!-- One line per decision: `- <YYYY-MM-DD>: <decision>. Why: <reason>.`, adding `Principle: <skill name>` (such as `principle-smallest-change`) when a principle changed it. -->
