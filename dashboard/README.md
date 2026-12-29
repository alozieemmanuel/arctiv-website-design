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

## Try the demo

Open `https://arctiv.ca/dashboard/?demo`, or `http://localhost:5174/dashboard/?demo` locally (`cd dashboard && npm install && npm run dev`).

The demo runs on sample data stored in your browser. **Reset** in the demo banner restores the sample data, and signing out leaves demo mode.

## Production: what's deployed

**Supabase project:** `ujsyjjfpqpacqeqfgpgo`

- **Database:** the migrations in `supabase/migrations` are applied. Their file names match the versions Supabase recorded, so the Supabase GitHub integration and `supabase db push` won't re-run them.
- **Security:**
  - Row-level security restricts data to active staff.
  - Anonymous visitors have no table access and reach invoices and documents only through token-protected functions.
  - Only `@arctiv.ca` accounts can become the first Owner or be approved automatically.
- **Edge functions** (all live): `submit-inquiry`, `send-email`, `create-checkout`, `stripe-webhook`, `public-notify`, `send-reminders`, `integrations` (live status and test email on Settings → Integrations).
  - To redeploy one: `supabase functions deploy <name>`. `supabase/config.toml` sets the JWT check for each function.
- **Daily reminders:**
  - The pg_cron job `arctiv-reminders` runs at 14:00 UTC (9 AM Toronto) and calls `send-reminders`.
  - Its shared secret was generated inside the database and is kept in Supabase Vault (`arctiv_cron_secret`), so it never needs to be copied anywhere.
- **Dashboard:** built into the website's Cloudflare Pages site and served at https://arctiv.ca/dashboard. It connects to the project above by default. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` override it.

## Remaining one-time setup (Supabase dashboard)

### Edge Function secrets
Set them in Project Settings → Edge Functions → Secrets. Never commit them.

| Secret | Value |
|---|---|
| `SMTP_USER` | `contact@arctiv.ca` |
| `SMTP_PASS` | A Google **App Password** for contact@arctiv.ca. Create it at myaccount.google.com → Security → 2-Step Verification → App passwords. |
| `STRIPE_SECRET_KEY` | `sk_live_…` (use `sk_test_…` to try it out first) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` from the Stripe webhook below |
| `APP_URL` *(optional)* | Defaults to `https://arctiv.ca/dashboard` |
| `NOTIFY_EMAIL` *(optional)* | Defaults to `contact@arctiv.ca` |

Email goes out through Gmail SMTP on port 465. Until `SMTP_PASS` is set:
- Inquiries are still saved, but no emails are sent.
- Sending an invoice from the dashboard shows "Email is not configured".

### Stripe webhook
In Stripe, open Developers → Webhooks and add an endpoint:
- URL: `https://ujsyjjfpqpacqeqfgpgo.supabase.co/functions/v1/stripe-webhook`
- Event: `checkout.session.completed`

Copy its signing secret into `STRIPE_WEBHOOK_SECRET`.

### Auth settings
- **URL Configuration:** set the Site URL to `https://arctiv.ca/dashboard`, and add `https://arctiv.ca/dashboard/**` to the redirect URLs. Without this, sign-up and password-reset emails link to localhost.
- **SMTP Settings (recommended):** use the same Gmail account (`smtp.gmail.com`, port 465, user `contact@arctiv.ca`, the App Password). Supabase's built-in sender is limited to a few emails per hour.
- **Providers → Email:** keep **Confirm email** turned on.

### First login
1. Click **Request access** at arctiv.ca/dashboard with an **@arctiv.ca** address, e.g. contact@arctiv.ca. The first @arctiv.ca account becomes the **Owner**.
2. Confirm the email, then sign in.
3. Other @arctiv.ca staff are approved automatically. Anyone else waits for approval in **Settings → Team**.
4. Fill in **Settings**: company details, HST number (CRA requires it on invoices of $100 or more), payment terms, e-Transfer instructions, document wording and reminder schedule.

## Website contact form

`src/pages/ContactPage.tsx` sends each inquiry to the `submit-inquiry` function, which:
- Saves it to **Inquiries**
- Emails contact@arctiv.ca (subject flagged 🚨 for emergencies)
- Sends the visitor an automatic acknowledgement

The form still posts to the existing Google Apps Script sheet as a backup. A hidden honeypot field and a limit of 5 submissions per email per hour block spam.

## Documents and compliance notes

- **Work authorizations** follow Arctiv's condo and private-owner samples. For private homeowners they include the Ontario Consumer Protection Act notice: a 10-day cancellation right for agreements made in the home, and estimates may not be exceeded by more than 10%. The wording can be edited under Settings → Documents.
- **Certificates of Satisfaction and Direction of Payment** support direct, joint or either-party payment directions.
- **Invoices** support Construction Act holdback (10% by default) and deposits. They carry the information required for a "proper invoice" under the prompt-payment rules.
- **Signatures:**
  - Each records the signer's name, time, IP address, device and method (drawn or typed) in an audit trail.
  - Links are unguessable and work without a login.
  - Arctiv countersigns inside the Hub.
- Have Arctiv's lawyer review the document and notice wording before going live.
