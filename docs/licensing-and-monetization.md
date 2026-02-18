# Licensing and Monetization

## Overview

The app is set up to support **per-company licensing** for monetization: when `ENFORCE_LICENSING=true`, inviting guests to a company is blocked unless the company has an active subscription with available seats.

## Data Model

### CompanySubscription

| Column | Type | Description |
|--------|------|-------------|
| Id | INT | PK |
| CompanyId | INT | FK to Companies |
| PlanCode | NVARCHAR(50) | e.g. `starter`, `team`, `enterprise` |
| SeatLimit | INT | Max guests (or users) allowed for this company |
| StartsAt | DATETIME2 | Start of subscription period |
| ExpiresAt | DATETIME2 | End (NULL = no expiry) |
| Status | NVARCHAR(50) | `active`, `past_due`, `cancelled` |
| ExternalSubscriptionId | NVARCHAR(256) | e.g. Stripe subscription ID, Azure Marketplace subscription ID |
| CreatedAt | DATETIME2 | |

- **Enforcement:** When inviting a guest **by company**, the backend checks:
  - There is at least one row in `CompanySubscription` for that company with `Status = 'active'` and `ExpiresAt > GETUTCDATE()` (or NULL).
  - Current guest count for that company (`GuestCompany`) is less than `SeatLimit` of that subscription.

- **To enable enforcement:** Set `ENFORCE_LICENSING=true` in server `.env` / App Service.

- **Without enforcement:** Leave `ENFORCE_LICENSING` unset or `false`; invites are not blocked by subscription.

## Flow: New Company Registration

1. **POST /api/companies** creates the company.
2. **Auto-provisioning** (same request):
   - An Azure AD group is created for the company (`InteliPlanning-Company-{id}`).
   - The **creating user** (`req.user.oid`) is set as **company admin** in `CompanyAdmin` and as **owner** of the AD group.
3. Company admins can then:
   - Invite guests for that company (User Control, invite by company).
   - Add/remove members from that company’s AD group.

So: **new company → AD group created + creator assigned as company admin**. No separate “assign admin” step for the initial registration.

## Monetization Options

1. **Seat-based (current)**  
   - One row per company in `CompanySubscription` with `PlanCode` and `SeatLimit`.  
   - Sync from Stripe/Azure Marketplace: when a customer subscribes, insert or update `CompanySubscription` (e.g. via webhook or admin UI).

2. **Plans / tiers**  
   - Use `PlanCode` (e.g. `starter` = 5 seats, `team` = 25, `enterprise` = unlimited).  
   - You can add a lookup table or config for `PlanCode` → `SeatLimit` and set `SeatLimit` when creating the subscription row.

3. **Billing integration**  
   - Store `ExternalSubscriptionId` (Stripe `sub_xxx`, Azure subscription ID, etc.).  
   - Webhook handlers: on payment success renew or create `CompanySubscription`; on cancel set `Status = 'cancelled'`.

4. **Optional: project-based licensing**  
   - Same idea with a `ProjectSubscription` table and enforcement when inviting **by project**, if you want to monetize per project instead of or in addition to per company.

## Enforcement Points (current)

| Action | Check |
|--------|--------|
| Invite guest **by company** | If `ENFORCE_LICENSING=true`: active subscription + guest count &lt; SeatLimit. |
| Invite guest **by project** | No license check yet (can be added similarly). |
| Login / app access | No license check (can be added: e.g. block or limit if company subscription expired). |

## APIs to Add (when you implement billing)

- **GET /api/companies/:id/subscription** – return active subscription for a company (for UI or billing).
- **POST /api/companies/:id/subscription** – create or update subscription (app admin or Stripe webhook).
- **PATCH /api/companies/:id/subscription** – update status/expiry (e.g. on renewal or cancel).

Tables and the invite enforcement are in place; wire these APIs and your payment provider when you are ready to monetize.
