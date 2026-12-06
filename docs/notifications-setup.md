# Email notifications

Seekers get an email when:
1. a recruiter lists a test that fits their role (same track and level) or one of their skills,
2. a practice template that fits is published,
3. a recruiter views their profile for the first time (once per recruiter, ever). Pro seekers see who; free seekers only see "a recruiter".

Matches in 1 and 2 are bundled into one email per person per run. Every email has an unsubscribe link, and the switches are on the Profile page.

## Set it up (Render, API service)
1. Create a Resend account, verify your sending domain, create an API key.
2. Add env vars: `EMAIL_API_KEY`, `EMAIL_FROM` (e.g. `JobPrep <notifications@yourdomain.com>`), `API_PUBLIC_URL` (the API's public URL, used in unsubscribe links), `APP_URL` (already set).
3. Optional: `NOTIFY_RUN_SECRET`, then `POST /notifications/run` with header `x-run-secret` runs a pass on demand.

The API runs a pass every minute by itself. Until `EMAIL_API_KEY` and `EMAIL_FROM` are set nothing is sent; emails stay queued in `notification_outbox` and go out once you add them.
On Render's free plan the API sleeps when idle, so emails wait until it wakes. Ping `/health` every few minutes (or use a paid instance) for prompt delivery.

## How it works
Triggers write a row to `notification_events` when a test is listed or a practice template is published (once per test/template). The worker fans events out to matching seekers (`process_notification_events`), then sends from `notification_outbox`. Failed sends retry up to 5 times; see `last_error`.

## Admin messages (Admin > Messages)
Automations, campaigns and the newsletter are sent by the same worker, from `marketing_outbox`, about 30 emails a minute (kept slow to stay under Resend's rate limit).

- **Automations**: "Signed up, not onboarded" and "Onboarded, no CV yet". Both start switched off. Turning one on only reaches people who qualify from then on, unless "include people who already qualify" is ticked. Each person gets at most N emails, spaced by a gap, and an email is dropped at send time if the person has since finished.
- **Campaigns**: pick an audience (newsletter, seekers, recruiters, not onboarded, no CV, everyone), write the email from blocks (heading, text, image, button, divider), send yourself a test, then send.
- **Frequency cap** (default 3 days): nobody gets two campaign or automation emails inside it. A campaign can override this with "send even to people who got an email recently".
- **Unsubscribe**: every one of these emails has an unsubscribe link and the `List-Unsubscribe` header. It stops all marketing mail for that address (account and newsletter). Members can also switch "Updates and offers" off on their Profile page.
- **Images** are uploaded to the public `email-images` bucket (2 MB, PNG/JPG/WebP/GIF).
- Resend's free plan allows 100 emails a day, so large sends need a paid plan.
