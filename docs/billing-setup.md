# Billing setup (Bachs)

Payments are **off** until `BILLING_ENABLED=true`. The 14-day no-card trial for job seekers works without Bachs.

## What you need from Bachs

1. A Bachs account. Test everything in the **sandbox** first (simulated money), then swap the key and URL to go live.
2. In the Developer Portal, an **API key** with the `payments:write` and `customers:write` permissions (write includes read, which is what looking up a checkout needs). Sandbox keys start `sk_sandbox_`, live keys `sk_live_`.
3. Naira payment methods switched on for your account: **NGN card** and **NGN bank transfer**. Naira checkouts only offer these two, and Bachs never adds a method your account does not already have.
4. A **webhook endpoint** (steps below) and its **signing secret**.

Naira, dollar and pound plans need no products in Bachs. The price is taken from `packages/shared/src/billing.ts` when the checkout is created, so that file is the only place a naira price lives.

## Environment variables

API (Render or wherever it runs):

| Variable | Value |
| - | - |
| `BILLING_ENABLED` | `true` |
| `BACHS_SECRET_KEY` | `sk_sandbox_...` first, `sk_live_...` to go live |
| `BACHS_WEBHOOK_SECRET` | the signing secret from the webhook endpoint |
| `BACHS_BASE_URL` | `https://sandbox-api.bachs.io` (default) or `https://api.bachs.io` |
| `APP_URL` | public https address of the web app, e.g. `https://jobprep.example.com` (no trailing path) |

Already needed by the API: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CORS_ORIGINS` (include the web app address).

Web app: on the live site the browser calls `/api/...` on the site's own address and Vercel forwards it to the API (`apps/web/vercel.json`), so `VITE_API_URL` is only used when developing locally. If the API ever moves, change the `/api/:path*` rewrite in `vercel.json`.

Optional, only if you want a catalog product instead of the inline price: `BACHS_PRODUCT_<ROLE>_<NGN|USD|GBP>_<1|3|12>`, for example `BACHS_PRODUCT_SEEKER_NGN_1`. Recruiter products carry the tier: `BACHS_PRODUCT_RECRUITER_PRO_NGN_1`. The auto-renewing USD card plans always need a product: `BACHS_PRODUCT_RECRUITER_PRO_MONTH` and `..._PRO_YEAR` (Pro is $40 a month, $360 a year). The old `BACHS_PRODUCT_RECRUITER_MONTH` was the $80 plan, which is now Business, so it is no longer used. If you set one, its NGN price must be at least the price in `billing.ts`, or the payment is not accepted.

## Webhook

In the Bachs Developer Portal, add the endpoint `https://<your-api>/billing/webhook` and tick: `checkout.completed`, `collection.succeeded`. (For card plans also tick `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`.) Copy its signing secret into `BACHS_WEBHOOK_SECRET`.

- Every delivery is checked against the `X-Bachs-Signature-V2` header on the raw body (5 minute window). A bad signature gets a 400.
- The body is still never trusted. The endpoint picks out the checkout or subscription id and asks Bachs for the real state.
- If Bachs cannot be reached, or the database write fails, the endpoint answers 503 so Bachs sends the event again (up to 5 tries over about 80 minutes). Duplicates are ignored.
- Rotating the secret: Bachs signs with both for 24 hours, and this endpoint accepts either, so update `BACHS_WEBHOOK_SECRET` any time in that window.

## How a plan gets switched on
1. `/billing/checkout` creates a Bachs checkout with `user_id`, `role`, `plan` and `amount` in its metadata.
2. After paying, Bachs sends the person to `/app/billing?checkout_id=...`. The page calls `/billing/confirm`, which fetches the checkout from Bachs and records it (`grant_prepaid` for naira, `sync_card_subscription` for cards).
3. The webhook does the same, so a person who pays by bank transfer and closes the tab still gets their plan.
4. A naira plan is only granted if the money received is at least the `amount` in the checkout metadata, so a wrongly priced product cannot hand out a plan for less.

A second payment before the plan ends adds time on top of what is left.

## What each plan unlocks today (enforced in the database)

Recruiter tiers (`subscriptions.tier`, read through `_recruiter_tier()`):

| | Free | Pro (N60,000 a month) | Business (N120,000, coming soon) |
| - | - | - | - |
| Live tests | 3 | 10 | unlimited |
| Results per test | first 5 | all | all |
| Applicants per job (people who applied) | first 5 in full, later ones show fit only | all | all |
| People listed per Discover search | best 6 (own applicants and saved are never limited) | all, 18 a page | all |
| Full CVs in Discover | short preview | 25 a month (Lagos calendar month) | unlimited |
| Topic strengths per candidate | no | yes | yes |

Business cannot be bought yet: `/billing/checkout` answers 409 for it. Subscriptions from before tiers existed are treated as Business. Opening the same CV again in a month, or the CV of anyone who took one of your tests, does not use up a CV. Compare, shortlists, CSV export and team seats are not built yet and are shown as coming soon.

Seeker Plus: **nothing is restricted for free seekers yet**, so Plus does not unlock anything beyond what free seekers already get. Decide the free limits and add them before opening seeker payments.

## Test in the sandbox
1. Set the variables above with sandbox values and deploy the API. Open `https://<your-api>/billing/config`; it should say `{"enabled":true}`.
2. Sign in as a recruiter, open Plans & billing, click pay, finish the checkout with a sandbox payment.
3. You land back on the billing page and it says your plan is on. Check the `subscriptions` row has `source = prepaid`, `status = active`, and a `current_period_end` one month away.
4. In the Bachs portal, resend the `collection.succeeded` event. Nothing should change or error (the plan is not granted twice).
5. Pay a second time. `current_period_end` moves forward by another month from the old end date.

## Refunds and cancelling a plan by hand
A refund in Bachs does not switch the plan off by itself. Until that is automated, after refunding run:

```sql
update public.subscriptions set status = 'expired', current_period_end = now()
 where user_id = '<user id>' and role = '<seeker or recruiter>';
```

## Going live
Swap `BACHS_SECRET_KEY` for the live key and `BACHS_BASE_URL` for `https://api.bachs.io`, add the webhook endpoint again in the live portal (it has its own signing secret), and update `BACHS_WEBHOOK_SECRET`. Bachs also needs your account verified before it takes real money.

## Still to do
- Card plans (USD) are built in the API but the billing page only offers naira, one month at a time. They need subscriptions and trials turned on by Bachs support (`SUBSCRIPTIONS_NOT_ENABLED`, `TRIALS_NOT_ENABLED`) and USD recurring products.
- Cancel and change card, through the Bachs customer portal.
- Switch the plan off automatically on refunds and disputes.
- Update Privacy and Terms pages before taking real payments.
- Reminder email before a trial ends (the page promises none).
