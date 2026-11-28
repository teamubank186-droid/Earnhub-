# EarnHub starter connected to Supabase

This is a React + Vite starter. Copy `.env.example` to `.env` and enter your Supabase Project URL and Publishable Key. Do not commit `.env` to GitHub.

## Run locally
1. Install Node.js (18+).
2. In this folder run `npm install`.
3. Run `npm run dev` and open the local URL shown by Vite.
4. For a production build run `npm run build`; deploy the `dist` folder to Netlify.

## Supabase configuration
- `.env` contains `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- The publishable key is intended for browser use. Never add a `service_role` or secret key to this project.
- In Supabase Authentication settings, configure the Site URL and allowed redirect URLs for your local and deployed domains. Configure SMTP/email confirmation if you want reliable signup and password-reset emails.

## Admin setup
1. Create your own account through the website.
2. In Supabase SQL Editor, find your user UUID from Authentication > Users.
3. Run: `update public.profiles set role='admin' where id='YOUR_AUTH_USER_UUID';`
4. Sign out and sign back in.

## Important limitations before real-money launch
This is a connected starter, not a production-ready paid-rewards business. Task submissions are pending review; this starter does not verify ad views, issue reward credits, or execute payouts. Do not promise or pay rewards until an approved advertiser/provider is integrated with secure server-side postback verification, duplicate-event protection, fraud controls, an auditable wallet ledger, and server-side payout processing. The current SQL policies are a starting point and should be security-reviewed before launch. Admin task/withdrawal actions require the admin role and working RLS policies.


## Updated earning limits
- Maximum 10 ad timer starts per user per calendar day (Asia/Karachi midnight reset), enforced by Supabase.
- Minimum withdrawal is USD 10, enforced in both the app and the Supabase withdrawals table.
- Run `supabase/auto_timer_migration.sql` in Supabase SQL Editor after deploying these files.


## SEO and public contact details

The public landing screen includes descriptive page text and the EarnHub support contacts. `index.html` contains the page title, meta description, social sharing metadata, robots directive, and Organization structured data. `public/robots.txt` allows search engines to crawl public pages.

After you purchase and connect your final custom domain, create and submit a sitemap containing that exact domain in Google Search Console. Do not submit a sitemap with a placeholder domain. Search engine indexing and ranking are controlled by Google and are not guaranteed.

Public support details configured for this site:
- Contact: Mirza
- Email: teamcommnet@gmail.com
- WhatsApp: +92 329 7267059
- Support availability: 24/7


## Privacy Policy and Terms
- Public legal pages: `/privacy-policy.html` and `/terms-and-conditions.html`.
- Review and adapt these draft policies for the legal entity, countries served, actual data practices, and advertising campaign rules before launch.

## Email notifications (Resend + Supabase Edge Function)
The app now calls a server-side Supabase Edge Function for:
- Task completion email to the member.
- Withdrawal request confirmation to the member and a notification to `SUPPORT_EMAIL`.
- Withdrawal status update email to the member.

### One-time setup required
1. Create a Resend account at https://resend.com and verify a sending domain you control. Do not use a sender address on a domain you have not verified.
2. In Supabase, deploy `supabase/functions/send-notification/index.ts` as the `send-notification` Edge Function. The function uses the authenticated user's JWT and keeps the Resend key on the server.
3. Set these Edge Function secrets in Supabase:
   - `RESEND_API_KEY` = your Resend API key
   - `FROM_EMAIL` = a sender address on your verified domain, e.g. `EarnHub <notifications@yourdomain.com>`
   - `SUPPORT_EMAIL` = `teamcommnet@gmail.com`
   Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions in the standard hosted environment. Never put the service-role key or Resend API key in the frontend `.env` or GitHub.
4. Deploy the function. Example using Supabase CLI: `supabase functions deploy send-notification`.
5. In Supabase Dashboard → Authentication → SMTP Settings, configure custom SMTP if you want signup confirmation and password-reset emails to use your verified sender. Resend SMTP settings: host `smtp.resend.com`, port `465` (or `587`), username `resend`, password = Resend API key, sender = your verified sender address.
6. In Supabase Dashboard → Authentication → URL Configuration, set the production Site URL and allowed redirect URLs to your deployed EarnHub domain. Test signup confirmation, password reset, task completion, withdrawal submission, and withdrawal status emails.

Email notifications will not send until Resend is configured, the sending domain is verified, and the Edge Function is deployed. Supabase Auth confirmation/reset emails are configured separately through Auth SMTP and email templates.


## Admin users and campaign controls (new)
- Admin dashboard now displays registered-user totals, user name/email, balance, approved task count, registration date, and searchable user rows. It also lists withdrawal requests across all accounts. Passwords are never exposed.
- Deploy the admin-only Edge Function: `supabase functions deploy admin-list-users`. It verifies the caller's JWT and checks the caller's `profiles.role='admin'` before using the server-side service key. Never place the service-role key in the frontend.
- Run `supabase/missing_features_migration.sql` in Supabase SQL Editor after the existing schema and timer migration. It adds campaign start/end scheduling and secure withdrawal reservation/review RPCs. A rejected withdrawal is refunded to the member's balance. Approval only changes status; it does not transfer funds.
- Campaign start/end fields are optional. If set, the database timer-start function rejects tasks outside the campaign window.

## Deployment order for this ZIP
1. Back up your current Supabase database.
2. Run `supabase/schema.sql` only if this is a new project; do not rerun blindly on a live project.
3. Run `supabase/auto_timer_migration.sql` if not already applied.
4. Run `supabase/missing_features_migration.sql`.
5. Deploy `send-notification` and `admin-list-users` Edge Functions.
6. Confirm your own profile has role `admin`, then redeploy the frontend.
7. Test signup, admin users list, campaign windows, a $10+ withdrawal request, rejection/refund, and notification emails.

## Important launch safety note
A countdown timer by itself does not verify that an ad was genuinely viewed or that an advertiser permits incentivized traffic. Do not use this timer-only starter to promise real-money rewards until you have an approved ad provider, server-side provider postback verification, fraud prevention, and reviewed payout/compliance processes. This update adds admin visibility and safer withdrawal balance reservation; it is not a guarantee of production readiness.
