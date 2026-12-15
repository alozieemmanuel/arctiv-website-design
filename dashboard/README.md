# Arctiv Hub

The Arctiv Hub is the back office for Arctiv. It covers:

- Website inquiries
- Clients and jobs
- Estimates and interactive invoices with online payment
- Work authorizations for condo corporations and private owners
- Certificates of Satisfaction and Direction of Payment, signed electronically
- Payments and reminders

All email goes through contact@arctiv.ca.

```
dashboard/            React + Vite + Tailwind app (this folder)
supabase/migrations/  Database schema, security rules and public RPCs
supabase/functions/   Edge functions (email, Stripe, inquiries, reminders)
src/pages/ContactPage.tsx  Website form → Hub inquiries
```

## Try it without a backend

```bash
cd dashboard && npm install && npm run dev
```

Open `http://localhost:5174/dashboard/?demo`. If no Supabase variables are set, the app runs on sample data stored in the browser. The **Reset** button in the banner restores the sample data.

## Production setup

### 1. Database

Project `ujsyjjfpqpacqeqfgpgo`. Use one of these:

- **GitHub integration:** In Supabase, open Project Settings → Integrations → GitHub. Set the working directory to `.` and the production branch to `main`. Migrations in `supabase/migrations` are applied on merge.
- **CLI:**

  ```bash
  supabase link --project-ref ujsyjjfpqpacqeqfgpgo
  ```

  ```bash
  supabase db push
  ```

### 2. Edge functions

```bash
supabase functions deploy send-email
supabase functions deploy create-checkout
supabase functions deploy stripe-webhook --no-verify-jwt
supabase functions deploy submit-inquiry --no-verify-jwt
supabase functions deploy public-notify --no-verify-jwt
supabase functions deploy send-reminders --no-verify-jwt
```

`supabase/config.toml` already sets `verify_jwt` for each function.

### 3. Secrets

Set these in Dashboard → Edge Functions → Secrets, or with `supabase secrets set NAME=value`. Never commit them.

| Secret | Value |
|---|---|
| `SMTP_USER` | `contact@arctiv.ca` |
| `SMTP_PASS` | A Google **App Password** for contact@arctiv.ca. Create it at myaccount.google.com → Security → 2-Step Verification → App passwords. The account needs 2-Step Verification on. |
| `SMTP_FROM_NAME` | `Arctiv` (optional) |
| `APP_URL` | `https://arctiv.ca/dashboard`. Used for Pay Now and Sign links. |
| `NOTIFY_EMAIL` | Inbox for staff alerts (default `contact@arctiv.ca`) |
| `STRIPE_SECRET_KEY` | `sk_live_…` (use `sk_test_…` first) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` from step 4 |
| `CRON_SECRET` | Any long random string |

Email is sent through Gmail SMTP on port 465. Supabase blocks ports 25 and 587.

### 4. Stripe (Pay Now)

1. In Stripe, open Developers → Webhooks → Add endpoint:
   - URL: `https://ujsyjjfpqpacqeqfgpgo.supabase.co/functions/v1/stripe-webhook`
   - Event: `checkout.session.completed`
2. Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.

When a webhook arrives, the function:

- Records the payment, using the session id so a retried webhook is never recorded twice
- Updates the invoice balance
- Emails the client a receipt and notifies staff

### 5. Automatic reminders (daily)

Enable the `pg_cron` and `pg_net` extensions, then run this in the SQL editor with your own secret:

```sql
select cron.schedule('arctiv-reminders', '0 14 * * *', $$
  select net.http_post(
    url := 'https://ujsyjjfpqpacqeqfgpgo.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := '{}'::jsonb);
$$);
```

### 6. Hosting: https://arctiv.ca/dashboard

The dashboard is built into the website's own Netlify site. The root `netlify.toml` builds the website, then builds `dashboard/` into `dist/dashboard`. Its redirect rules send `/dashboard/*` to the dashboard and every other path to the website. Merging to `main` deploys both.

In Netlify, open Site configuration → Environment variables and add:

- `VITE_SUPABASE_URL=https://ujsyjjfpqpacqeqfgpgo.supabase.co`
- `VITE_SUPABASE_ANON_KEY=<anon/publishable key>`

Then trigger a deploy. Until these are set, `/dashboard` runs in demo mode with sample data that stays in each visitor's browser.

Use `https://arctiv.ca/dashboard` in two places:

- The `APP_URL` secret
- Supabase → Auth → URL Configuration: set it as the Site URL and add `https://arctiv.ca/dashboard/**` to the redirect URLs

Pay and signing links then look like `https://arctiv.ca/dashboard/pay/…`.

To host the dashboard on its own domain instead, change `base` in `dashboard/vite.config.ts` to `/`.

### 7. Website contact form

`src/pages/ContactPage.tsx` sends each inquiry to the `submit-inquiry` function, which:

- Saves it to **Inquiries**
- Emails contact@arctiv.ca (subject flagged 🚨 for emergencies)
- Sends the visitor an automatic acknowledgement

The form still posts to the existing Google Apps Script sheet as a backup. A hidden honeypot field and a limit of 5 submissions per email per hour block spam.

Optional website env vars: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The form defaults to the project URL.

### 8. First login and team

- The **first account** to sign up becomes the Owner.
- Accounts with an `@arctiv.ca` email are approved automatically.
- Anyone else waits until an Owner or Admin approves them in **Settings → Team**.
- You can turn off public sign-ups under Supabase → Auth → Providers once the team is set up.

Then fill in **Settings**:

- Company details and HST number. CRA requires the HST number on invoices of $100 or more.
- Payment terms, e-Transfer instructions, document wording and reminder schedule.

## Documents and compliance notes

- **Work authorizations** follow Arctiv's condo and private-owner samples. For private homeowners they include the Ontario Consumer Protection Act notice: a 10-day cancellation right for agreements made in the home, and estimates may not be exceeded by more than 10%. The wording can be edited under Settings → Documents.
- **Certificates of Satisfaction and Direction of Payment** support direct, joint or either-party payment directions.
- **Invoices** support Construction Act holdback (10% by default) and deposits. They carry the information required for a "proper invoice" under the prompt-payment rules.
- **Signatures:**
  - Each records the signer's name, time, IP address, device and method (drawn or typed) in an audit trail.
  - Links are unguessable and work without a login.
  - Arctiv countersigns inside the Hub.
- Have Arctiv's lawyer review the document and notice wording before going live.
