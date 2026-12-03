# Billing setup (Bachs)

Payments are **off** until `BILLING_ENABLED=true`. The 14-day no-card trial works without Bachs.

## API environment variables (Render or wherever the API runs)

| Variable | Value |
| - | - |
| `BILLING_ENABLED` | `true` |
| `BACHS_SECRET_KEY` | `sk_sandbox_...` first, `sk_live_...` to go live |
| `BACHS_BASE_URL` | `https://sandbox-api.bachs.io` (default) or `https://api.bachs.io` |
| `APP_URL` | public https address of the web app, e.g. `https://jobprep.example.com` |
| `BACHS_PRODUCT_<ROLE>_<PART>` | product ids, see below |

## Products to create in Bachs

Create each in USD, then add an NGN price under currency options. Prices must match `packages/shared/src/billing.ts`.

Card (recurring, USD only):
- `SEEKER_MONTH` $7 monthly, **14-day trial**; `SEEKER_YEAR` $59 yearly, 14-day trial
- `SEEKER_MONTH_NOTRIAL`, `SEEKER_YEAR_NOTRIAL`: same prices, no trial (for people who already used theirs)
- `RECRUITER_MONTH` $20 monthly; `RECRUITER_YEAR` $180 yearly (no trial)

Naira (one-off, not recurring): `SEEKER_NGN_1`, `_3`, `_12` and `RECRUITER_NGN_1`, `_3`, `_12`, each with the NGN price from `billing.ts`.

Example variable: `BACHS_PRODUCT_SEEKER_NGN_3=prod_...`.

## Webhook

Add `https://<your-api>/billing/webhook` in Bachs and tick `checkout.completed`, `collection.succeeded`, `customer.subscription.created`, `invoice.paid`. The endpoint never trusts the body. It picks out the checkout or subscription id and asks Bachs for the real state.

## How a plan gets switched on
1. `/billing/checkout` creates a Bachs checkout carrying `user_id`, `role`, `plan` in metadata.
2. After paying, Bachs sends the person to `/app/billing?checkout_id=...`. The page calls `/billing/confirm`, which fetches the checkout from Bachs and records it (`grant_prepaid` for naira, `sync_card_subscription` for cards). The webhook does the same, so renewals and failures are picked up too.

## Still to do
- Cancel and change card: needs the Bachs update-subscription and customer-portal docs. Until then the page tells people to email support.
- Verify the webhook signature once the signing scheme is known.
- Confirm naira and annual prices.
- Update Privacy and Terms pages before taking real payments.
- Reminder email before a trial ends (the page promises none).
