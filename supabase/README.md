# Supabase CMS setup

Apply the migrations in order:

1. `migrations/001_janta_admin.sql`
2. `migrations/002_content_management.sql`
3. `migrations/003_seed_legacy_reviews.sql`
4. `migrations/004_cms_realtime.sql`
5. `migrations/005_page_content_and_leads.sql`
6. `migrations/006_public_active_reviews.sql`
7. `migrations/007_razorpay_payments.sql`

The schema includes CMS tables and admin policies for hero banners, services and service options, reviews, and media. The migrations also seed the existing site testimonials as active, featured review records. Migration 004 adds a public revision marker that broadcasts CMS changes even when an edited row becomes hidden by its public RLS policy. Migration 005 adds secure contact-lead storage and broadcasts lead and page-content changes through that marker. `contact_leads` has RLS enabled and grants no direct anonymous or authenticated-client table access; website submissions and admin CRUD go through validated server routes. The admin page editor initializes Process, About, and Contact entries in `site_content` with the current website copy on first load.

Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`), and the server-only `SUPABASE_SERVICE_ROLE_KEY`. Image uploads require `NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT`, `NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY`, and the server-only `IMAGEKIT_PRIVATE_KEY`.

All active reviews are publicly visible; featured reviews are ordered first on the public site.

Banner, reviewer, and managed page images are uploaded to ImageKit. Their URLs and ImageKit file IDs are saved with the CMS records. Open public pages refresh from Supabase Realtime when hero banner, service, subservice, review, page-content, or contact-lead records change. Website enquiries are persisted in `contact_leads` before the visitor is redirected to WhatsApp.

## Razorpay payments

Apply migration 007 before enabling payments. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in the server environment, along with the Supabase settings above. Use separate Razorpay test and live credentials. Never expose secrets to the browser.

In Razorpay Dashboard, create a webhook for the public HTTPS URL `/api/payments/razorpay/webhook`, choose the `payment.captured` event, and set the same unique webhook secret in the server environment. Enable automatic capture in Razorpay. Restart or redeploy after changing environment variables.

Guests and signed-in customers can apply, then pay on the application confirmation screen. Signed-in customers can also retry from Payment History. Amounts come from the server-side service catalog. Prices must be at least INR 1. Payment confirmation is checked against Razorpay and recorded in Supabase and local SQLite. The server must run as a single instance with persistent storage: payments are disabled on Vercel and AWS Lambda because their local SQLite storage is not durable.

Test with Razorpay test-mode keys and test payment details. Check successful, failed, cancelled and retried payments; check the amount, payment status in Razorpay, the application in the portal and the webhook delivery log. Never use live credentials to test. If order creation is interrupted before the gateway order ID is saved, the order may remain in `creating` and must be reconciled with Razorpay by an administrator; do not delete the row or retry until its payment state has been checked. Existing historical orders marked paid by the old application require manual reconciliation with real payment records.

New databases no longer create demo customers, staff accounts, paid orders or demo documents. Configure `ADMIN_EMAIL` and a new strong `ADMIN_PASSWORD` for initial owner access. Existing customer and staff records are preserved, but the previously hardcoded default passwords are no longer accepted and existing sessions must sign in again. The owner can reset a customer still using the legacy default from Admin > Customers > Reset legacy password, after verifying their identity; securely share the new password with them. Existing staff using a blocked default require a newly provisioned staff account. Do not treat old demo or historical PAID entries as verified payments without reconciliation.
