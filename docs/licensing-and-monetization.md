# Licensing and Monetization

## Overview

The app supports **per-company licensing** (and optional **per-project licensing**) for monetization. When `ENFORCE_LICENSING=true`, inviting guests to a company is blocked unless the company has an active subscription with available seats. Optional **login-time enforcement** (`ENFORCE_SUBSCRIPTION_AT_LOGIN=true`) blocks app access when the user’s company has no active subscription.

## Data Model

### CompanySubscription

| Column | Type | Description |
|--------|------|-------------|
| Id | INT | PK |
| CompanyId | INT | FK to Companies |
| PlanCode | NVARCHAR(50) | e.g. `starter`, `team`, `enterprise` |
| SeatLimit | INT NULL | Max guests allowed; **NULL = unlimited** |
| StartsAt | DATETIME2 | Start of subscription period |
| ExpiresAt | DATETIME2 | End (NULL = no expiry) |
| Status | NVARCHAR(50) | `active`, `past_due`, `cancelled` |
| ExternalSubscriptionId | NVARCHAR(256) | e.g. Stripe subscription ID, Azure Marketplace subscription ID |
| CreatedAt | DATETIME2 | |

- **Unlimited seats:** `SeatLimit` NULL means no cap. The API accepts `null` for SeatLimit in POST/PATCH.
- **Current subscription:** When multiple active rows exist, the row with the latest `ExpiresAt` is used (NULL treated as latest).

### ProjectSubscription (optional project-based licensing)

| Column | Type | Description |
|--------|------|-------------|
| ProjectId | INT | FK to Projects |
| PlanCode | NVARCHAR(50) | |
| SeatLimit | INT NULL | NULL = unlimited |
| StartsAt | DATETIME2 | |
| ExpiresAt | DATETIME2 | |
| Status | NVARCHAR(50) | |
| ExternalSubscriptionId | NVARCHAR(256) | |
| CreatedAt | DATETIME2 | |

When **project licensing** is enabled (`ENFORCE_LICENSING` or `ENFORCE_PROJECT_LICENSING=true`), inviting **by project** requires an active project subscription and guest count &lt; SeatLimit (NULL = unlimited). Same rules as company: active, not expired, seat limit.

## Enforcement

### Invite by company

- When `ENFORCE_LICENSING=true`:
  - The company must have at least one row in `CompanySubscription` with `Status = 'active'` and `ExpiresAt > now` (or NULL).
  - Current guest count for that company must be &lt; `SeatLimit` (or no cap if `SeatLimit` is NULL).
- If the company has **no** subscription row, the invite is blocked with: **"No active subscription for this company."**
- If at or above seat limit: blocked with a seat-limit reason.

### Invite by project

- When `ENFORCE_LICENSING=true` or `ENFORCE_PROJECT_LICENSING=true`, the **project’s company** must not be license-exempt, and the project must have an active `ProjectSubscription` with available seats (same rules as company). Otherwise the invite is blocked with 403 and a clear reason.

### Login-time enforcement

- When `ENFORCE_SUBSCRIPTION_AT_LOGIN=true`, after auth the app calls **GET /api/auth/subscription-status**. If the backend returns `allowed: false`, the UI shows a **"Subscription required"** (or "Subscription expired") block screen with message and optional logout. App admins and users in **license-exempt** companies are not blocked.

### Internal / test companies (license-exempt)

- Env **`LICENSE_EXEMPT_COMPANY_IDS`** (comma-separated company IDs, e.g. `1,2,3`) excludes those companies from license checks for both invite and login-time enforcement. App-admin-only concept; for internal/test use. Do not expose this list to non-admins.

## Environment variables

| Variable | Description |
|----------|-------------|
| ENFORCE_LICENSING | `true` to enforce company (and optionally project) subscription on invite. |
| ENFORCE_PROJECT_LICENSING | Optional; `true` to enforce project subscription on invite-by-project (can be used with or without ENFORCE_LICENSING). |
| ENFORCE_SUBSCRIPTION_AT_LOGIN | `true` to block app access when the user’s company has no active subscription (app admins and license-exempt companies are exempt). |
| LICENSE_EXEMPT_COMPANY_IDS | Comma-separated company IDs that skip license checks (internal/test). |
| STRIPE_WEBHOOK_SECRET | Required for Stripe webhook signature verification. |
| STRIPE_SECRET_KEY | Used by Stripe webhook handler (e.g. constructEvent). |
| AZURE_MARKETPLACE_WEBHOOK_SECRET | For Azure Marketplace webhook verification. |

Graph-related vars (no secrets here): Azure AD/Graph must be configured for company provisioning and guest invite (see provisioning section).

## Provisioning (AD group and company admin)

- **When Graph is configured:** On company creation (POST /api/companies), an Azure AD group is created for the company and the **creating user** is set as company admin and group owner. The creating user **must be authenticated** (POST /api/companies returns **401** if not).
- **When Graph is not configured:** Company is still created; provisioning is skipped. The 201 response includes e.g. `provisioning: { skipped: true, reason: 'Graph not configured' }` so the UI can show that the AD group will be created when Graph is configured.
- **When createGroup fails (e.g. timeout):** The company is still created. Provisioning returns e.g. `provisioning: { success: false, error: '...' }`. No duplicate group is created; you can **retry provisioning** via **POST /api/companies/:id/provision** (app admin only). Resolve company name and optional admin OID from DB; idempotent (if group already exists, returns `alreadyExisted`).

## Subscription APIs

- **GET /api/companies/:id/subscription**  
  - **Auth:** Authenticated user; must be **app admin** or **company admin for that company**.  
  - **Response:** `{ subscriptions, active }` where `active` is the current active subscription (or null).  
  - 404 if company not found; 403 if not allowed.

- **POST /api/companies/:id/subscription**  
  - **Auth:** App admin only.  
  - **Body:** PlanCode (required), SeatLimit (int or null for unlimited), StartsAt, ExpiresAt (optional), Status (`active` \| `past_due` \| `cancelled`), ExternalSubscriptionId (optional).  
  - Validation: PlanCode non-empty; SeatLimit null or ≥ 0; Status in allowed set; valid dates; ExpiresAt ≥ StartsAt if both set.  
  - Returns 201 with created subscription.

- **PATCH /api/companies/:id/subscription/:subscriptionId**  
  - **Auth:** App admin only.  
  - **Body:** Partial update of Status, ExpiresAt, SeatLimit (same validation).  
  - Returns 200 with updated subscription; 404 if not found.

Unlimited seats: API accepts `null` for SeatLimit; enforcement treats NULL as no cap.

## Webhooks

- **POST /api/webhooks/stripe**  
  - Raw body required for signature verification (mounted before `express.json()`).  
  - Uses `STRIPE_WEBHOOK_SECRET` and `stripe.webhooks.constructEvent(payload, signature, secret)`; rejects with 401 if invalid.  
  - Handles subscription lifecycle: create/update → upsert `CompanySubscription` (by metadata.company_id and subscription id); delete → set Status = `cancelled`.  
  - Idempotency by ExternalSubscriptionId + CompanyId.

- **POST /api/webhooks/azure-marketplace**  
  - Placeholder for Azure Marketplace subscription lifecycle; verify signature per Azure docs using `AZURE_MARKETPLACE_WEBHOOK_SECRET`.  
  - Map events to create/update/cancel `CompanySubscription` (same shape as APIs).

Document which Stripe/Azure events are handled and how they map to CompanySubscription fields. Never trust payloads without verification; log verification failures.

## UI

- **App admins:** **Subscriptions** (Company Management): list companies with subscription summary (plan, seat limit, expiry, status); actions Edit, Create subscription. Form: PlanCode, SeatLimit (number or Unlimited), StartsAt, ExpiresAt, Status, ExternalSubscriptionId.
- **Company admins:** Same **Subscriptions** tab shows a read-only view of their company’s subscription (plan, seats, status, renewal/expiry). Data from GET /api/companies/:id/subscription (auth ensures company admin only for that company).
- **Subscription required block:** When login-time enforcement denies access (`allowed: false`), a dedicated block screen is shown with message and optional logout (no main app content).

## Health and observability

- **GET /api/health** (no auth) returns `status`, `timestamp`, and non-secret operational flags:
  - **licensingEnforced:** from ENFORCE_LICENSING.
  - **graphConfigured:** whether Graph is configured (e.g. for provisioning).
  - **db:** `ok` or `error` (quick connectivity check).
  - **tables:** presence of key tables (e.g. CompanySubscription, CompanyAdmin) for operational visibility.

Logging: When invite is blocked by license (no subscription or seat limit), log companyId (and projectId if applicable) and reason. When provisioning skips or fails, log companyId and reason. Use structured fields for querying.

## Production checklist

- Set **ENFORCE_LICENSING** (and optionally ENFORCE_PROJECT_LICENSING, ENFORCE_SUBSCRIPTION_AT_LOGIN) as required.
- Set **STRIPE_WEBHOOK_SECRET** and **STRIPE_SECRET_KEY** (and Azure equivalents if using Azure Marketplace).
- Configure webhook URLs in Stripe/Azure (e.g. `https://your-api/api/webhooks/stripe`, `https://your-api/api/webhooks/azure-marketplace`) and subscribe to subscription lifecycle events.
- Use **POST /api/companies/:id/provision** (app admin) to retry provisioning for companies created while Graph was down.
- Monitor **GET /api/health** (and optional monitoring on license-block and provisioning logs).
- Optional: stricter rate limits for POST /api/companies and POST /api/guest-users/invite (e.g. per IP or per user) to reduce abuse and cost.

## Testing and edge cases

Scenarios to verify (manually or in automated tests):

- **Company create with Graph off:** 201 with `provisioning.skipped` or `provisioning.error`; company is created.
- **Company create with user not logged in:** 401 Unauthorized.
- **Invite at exact SeatLimit:** 403 (seat limit reached).
- **Invite one under SeatLimit:** 200/201.
- **ENFORCE_LICENSING false:** Invite allowed without subscription.
- **Subscription expired (ExpiresAt &lt; now):** 403.
- **Subscription Status cancelled:** 403.
- **Multiple active subscriptions:** The one with latest ExpiresAt (or NULL) is used; document which in code/docs.
- **provisionNewCompany idempotency:** Call twice for same company → second returns `alreadyExisted`; no duplicate group.
- **GET subscription as company admin for that company:** 200; as another user: 403. **POST/PATCH** as non–app admin: 403.
- **Webhook idempotency:** Duplicate Stripe/Azure events (e.g. same ExternalSubscriptionId + CompanyId) do not create duplicate rows; update existing.
- **Login block:** When ENFORCE_SUBSCRIPTION_AT_LOGIN=true and company has no active subscription, subscription-status returns `allowed: false` and UI shows block screen (except app admins and license-exempt companies).
- **License-exempt companies:** Invite and login allowed for companies in LICENSE_EXEMPT_COMPANY_IDS even when no subscription or over limit.
