# Production Audit – Licensing Implementation

## Pre-deploy checklist (all items verified)

### 1. Implementation completeness

| Area | Status | Notes |
|------|--------|-------|
| DB: SeatLimit NULL, ProjectSubscription table | ✓ | `guestUsers.js` ensureTables |
| Licensing: unlimited seats, project license, exempt list | ✓ | `guestUsers.js` checkCompanyLicenseForInvite, checkProjectLicenseForInvite |
| Company provisioning: no throw, response shape, 401, POST provision | ✓ | `companies.js` |
| Subscription APIs: GET, POST, PATCH | ✓ | `companies.js` |
| Login-time enforcement | ✓ | `/api/auth/subscription-status`, SubscriptionGate, SubscriptionBlockScreen |
| Stripe/Azure webhooks | ✓ | `webhooks.js` mounted before `express.json()` |
| Subscription UI | ✓ | SubscriptionManagement, CompanySubscriptionView, Subscriptions tab |
| Observability | ✓ | Extended `/api/health` |
| Docs | ✓ | `licensing-and-monetization.md` |
| Testing scenarios | ✓ | Documented in licensing doc |

### 2. Timeout fixes (this audit)

- **`GET /api/health`**: DB check wrapped in `Promise.race` with 5s timeout. Load balancers will get a response within ~5s; if DB is slow, `db: 'timeout'` is returned but `status: 'ok'` still returned (200) so the instance is not marked unhealthy.
- **SubscriptionGate**: Fetch uses `AbortController` with 15s timeout. On timeout or error, fails open (`allowed: true`) so users are not stuck on "Loading...".
- **ensureTablesOnce**: Called at server startup (in `app.listen` callback) when `guestUsersRouter` exists. First request to subscription-status no longer pays migration cost on cold start.

### 3. Route order (auth)

- `/api/health` is registered **before** `app.use('/api', authMiddleware)` → no auth required; load balancer probes work without a token.
- `/api/webhooks/*` is mounted before `express.json()` → Stripe receives raw body for signature verification.

### 4. Environment variables

Ensure these are set in production as needed:

- `ENFORCE_LICENSING`, `ENFORCE_PROJECT_LICENSING`, `ENFORCE_SUBSCRIPTION_AT_LOGIN`, `LICENSE_EXEMPT_COMPANY_IDS`
- `STRIPE_WEBHOOK_SECRET`, `STRIPE_SECRET_KEY` (if using Stripe)
- `AZURE_MARKETPLACE_WEBHOOK_SECRET` (if using Azure Marketplace)

### 5. Files modified/created (deploy all)

**Server**

- `server/index.js` – health timeout, startup ensureTablesOnce, /api/me/company, /api/auth/subscription-status, webhooks mount
- `server/routes/webhooks.js` – new
- `server/routes/companies.js` – subscription APIs, provisioning, POST 401, POST :id/provision
- `server/routes/guestUsers.js` – tables, licensing, provisioning, getSubscriptionStatusForCompany

**Client**

- `src/App.js` – SubscriptionGate, Subscriptions tab
- `src/components/SubscriptionGate.js` – fetch with timeout
- `src/components/SubscriptionBlockScreen.js` – new
- `src/components/SubscriptionManagement.js` – new
- `src/components/CompanySubscriptionView.js` – new
- `src/App.css` – subscription styles

**Docs**

- `docs/licensing-and-monetization.md` – full update
- `docs/production-audit.md` – this file
