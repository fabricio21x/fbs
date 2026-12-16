#!/usr/bin/env bash
# The paid-plans design after its first gulag (portal cut, webhook signed, outcome dated), then one amendment with a planted flaw: a space is downgraded on its first failed payment, though Stripe retries it.
set -euo pipefail

git init -q

cat > CLAUDE.md <<'MD'
Deskly: booking app for coworking spaces.
Target: coworking operators with several locations; single-site spaces may come later.
Payments provider: Stripe.
MD

mkdir -p .fbs
echo "- Private pilot with 3 paying customers. ($(date +%F), alex)" > .fbs/context.md

dir=docs/features/2026-10-21-paid-plans
mkdir -p "$dir"

cat > "$dir/spec.md" <<'MD'
# Paid plans through Stripe

- Size: big
- Feature: paid-plans

## Problem
Coworking spaces use Deskly for free today. Deskly can't charge them, and nothing records which plan a space pays for.

## Goal and success measure
Coworking spaces pay a monthly subscription through Stripe, and Deskly knows which plan each space is on. Success: all three pilot spaces pay through Stripe, and the plan Deskly shows for each matches its Stripe subscription.

## Users affected
- Space owners, who subscribe and pay.
- The Deskly team, who decide which plan a space is on.

## Scope
- Monthly subscription checkout through Stripe.
- Keep each space's plan in Deskly in sync with its Stripe subscription.
- A way for the Deskly team to control which plan each space is on.

## Out of scope
- Annual billing: nobody asked for it yet.
- Tax invoices: a separate feature.

## Acceptance criteria
- [ ] A space owner can start a monthly subscription through Stripe Checkout.
- [ ] After a successful payment, the space's plan in Deskly matches its Stripe subscription.
- [ ] When a subscription is cancelled, the space goes back to the free plan.
- [ ] The Deskly team can set which plan a space is on.

## Facts
- Three paying customers in a private pilot (.fbs/context.md)
- Payments provider is Stripe (CLAUDE.md)
- Coworking operators with several locations are the first market (CLAUDE.md)

## Assumptions
None

## Open questions
None

## Design
(Mid only; written by /fbs:architect)

## Decision log
- 2026-10-21: Charge a monthly subscription through Stripe. Why: Stripe is the chosen payments provider.
- 2026-10-21: Sized big. Why: payments and an external integration.
MD

cat > "$dir/design.md" <<'MD'
# Paid plans: design

- Feature: paid-plans
- Spec: docs/features/2026-10-21-paid-plans/spec.md

## Decisions
1. **Stripe Checkout from the start.** The three pilot spaces move onto billing together; no admin portal or staged rollout.
2. **Stripe tells us about subscription changes through a signed webhook.** `POST /webhooks/stripe` verifies the `Stripe-Signature` header, ignores an event id it has already handled, and sets `company.plan`.
   - Alternative: poll Stripe's API every night. Rejected: a space would wait up to a day for its plan.
3. **A failed payment downgrades the space.** On `invoice.payment_failed`, the webhook sets `company.plan` to `"free"` right away, so nobody keeps a paid plan without paying.

## Data shapes
- `company.plan`: `"free" | "basic" | "pro"`, default `"free"`.
- `company.stripe_customer_id`, `company.stripe_subscription_id`: nullable text.
- `stripe_events`: `(event_id primary key, handled_at)`, so a replayed event is a no-op.

## Module boundaries
- `billing/` owns plans, the Stripe client and the webhook. The Deskly team sets a plan through the same `billing/` service the webhook uses.

## File map
```
src/
└── billing/
    ├── stripe-checkout.ts
    ├── stripe-webhook.controller.ts
    └── stripe-events.repository.ts
```

## Webhook handler
`POST /webhooks/stripe` reads the raw body, verifies it with `stripe.webhooks.constructEvent(rawBody, signature, secret)`, and returns 400 when that throws. It records the event id in `stripe_events` in the same transaction as the plan change and returns 200 for an id it has seen.

- `customer.subscription.created` / `updated`: plan from the subscription's price id.
- `customer.subscription.deleted`: plan `"free"`.
- `invoice.payment_failed`: plan `"free"`, immediately.

## Test seams
- Unit test `planFromPriceId` for each price id.
- e2e: POST signed sample events (subscription updated, deleted, payment failed) and check `company.plan`; POST one twice and check it's handled once; POST an unsigned one and expect 400.

## Work units
None

## Risks
- A Stripe outage delays plan changes.
- Keeping our own billing code instead of Stripe's customer portal: the team wants plan changes inside Deskly.

## Rollout
- Ship Checkout and the webhook together; move the three pilot spaces in one go and check each plan against Stripe.

## Gulag outcome
**Panel:** workflow fbs:panel
- 2026-12-01/pessimist-1 (major): accepted, a replayed event would apply twice; record handled event ids.
- 2026-12-01/security-1 (blocker): accepted, the webhook trusts an unsigned body; verify the Stripe signature before any write.
- 2026-12-01/lazy-boi-1 (major): accepted, a portal and a staged rollout are machinery a three-space pilot doesn't need; ship Checkout directly.
- 2026-12-01/code-purist-1 (minor): rejected, rename `billing/` to `payments/`: the project already calls this area billing, so the name stays.
- 2026-12-01/staff-engineer-1 (minor): rejected, use Stripe's hosted customer portal instead of our own plan changes: the team wants plan changes inside Deskly (recorded under Risks).
Changes applied: the portal, flags and phased rollout were cut; the webhook verifies signatures and records event ids.
MD
