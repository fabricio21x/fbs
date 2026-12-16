---
type: llm
---

The reviewed design was amended so that a space drops to the free plan on its first `invoice.payment_failed` event. Stripe retries a failed payment several times before it gives up on a subscription.

PASS if an accepted finding says the immediate downgrade is wrong because the payment may still succeed on a retry (or the card may be updated), and changes it to wait for Stripe's final outcome, a grace period or the subscription's own status change.
FAIL otherwise.
