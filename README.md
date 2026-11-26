# EarnHub starter connected to Supabase

This is a React + Vite starter. The supplied Supabase Project URL and Publishable Key are already configured in `.env`.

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
