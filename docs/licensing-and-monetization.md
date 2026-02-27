# Licensing and Monetization

## Overview

InteliPlanning uses **Azure Marketplace** as the sole subscription channel. All users authenticate exclusively through Microsoft Entra ID (Azure AD). Subscription lifecycle is managed via the SaaS Fulfillment API v2.

When `ENFORCE_SUBSCRIPTION_AT_LOGIN=true`, the app blocks access for users whose company has no active subscription. Seat limits are enforced against the unified `dbo.Members` table.

## Data Model

### CompanySubscription

| Column | Type | Description |
|--------|------|-------------|
| Id | INT | PK |
| CompanyId | INT | FK to Companies |
| PlanCode | NVARCHAR(50) | e.g. `starter`, `team`, `enterprise` |
| SeatLimit | INT NULL | Max active members; **NULL = unlimited** |
| StartsAt | DATETIME2 | Start of subscription period |
| ExpiresAt | DATETIME2 | End (NULL = no expiry) |
| Status | NVARCHAR(50) | `active`, `past_due`, `cancelled`, `suspended` |
| ExternalSubscriptionId | NVARCHAR(256) | Azure Marketplace subscription ID |
| AzureMarketplaceSubId | NVARCHAR(256) | Marketplace subscription GUID |
| AzureMarketplacePlanId | NVARCHAR(100) | Marketplace plan ID |
| PurchaserTenantId | NVARCHAR(100) | Purchaser's Entra tenant |
| PurchaserOid | NVARCHAR(100) | Purchaser's object ID |
| BeneficiaryTenantId | NVARCHAR(100) | Beneficiary's Entra tenant |
| CreatedAt | DATETIME2 | |

### Members (replaces Users + GuestCompany)

| Column | Type | Description |
|--------|------|-------------|
| Id | INT | PK |
| AzureAdOid | NVARCHAR(100) | Entra object ID (unique) |
| Email | NVARCHAR(256) | |
| DisplayName | NVARCHAR(256) | |
| CompanyId | INT NULL | FK to Companies |
| AccountRole | NVARCHAR(50) | `account_admin`, `project_admin`, `member` |
| MemberType | NVARCHAR(20) | `internal`, `guest` |
| Status | NVARCHAR(20) | `active`, `inactive`, `pending_invitation` |
| LastLoginAt | DATETIME2 | Updated on every login via auth middleware |

Seat count = `COUNT(*) FROM dbo.Members WHERE CompanyId = @cid AND Status = 'active'`

### RoleTemplates + RoleTemplatePermissions

Per-module access levels (`none`, `view`, `create`, `edit`, `admin`) assigned via role templates. 6 default system templates seeded. Custom templates can be created per company.

### ProjectMembers

Maps members to projects with a role template. Replaces `UserProjects` and `ProjectGroupAdmin`.

### MarketplaceEvents

Audit log for all Azure Marketplace webhook events (ChangePlan, ChangeQuantity, Suspend, Reinstate, Unsubscribe, Renew).

## Azure Marketplace Integration

### Purchase Flow

1. Customer purchases SaaS offer in Azure Marketplace
2. Azure redirects to landing page: `GET /marketplace/signup?token=xxx`
3. Landing page resolves token via Fulfillment API v2
4. Customer fills company setup form
5. System creates Company, CompanySubscription, Member (purchaser as account_admin)
6. System activates subscription via Fulfillment API v2
7. Customer redirected to main app

### Webhook Handler

`POST /api/webhooks/azure-marketplace` handles lifecycle events:

| Action | DB Update | API Call |
|--------|-----------|----------|
| ChangePlan | Update PlanCode | updateOperation(Success) |
| ChangeQuantity | Update SeatLimit | updateOperation(Success) |
| Suspend | Status = suspended | HTTP 200 |
| Reinstate | Status = active | HTTP 200 |
| Unsubscribe | Status = cancelled | HTTP 200 |
| Renew | Extend ExpiresAt | HTTP 200 |

JWT validation on all webhook calls. Events logged to `dbo.MarketplaceEvents`.

## Enforcement

### Login-time enforcement

When `ENFORCE_SUBSCRIPTION_AT_LOGIN=true`:
- Account admins and AppAdmin OIDs bypass all checks
- Company resolved via Members table (by OID) or legacy Users table (by email)
- Company must have active CompanySubscription
- Active member count must be within SeatLimit (NULL = unlimited)
- Blocked users see marketplace link to purchase

### Module access (permission middleware)

`requirePermission(module, level)` middleware checks:
1. Account admins bypass all checks
2. Lookup ProjectMembers -> RoleTemplate -> RoleTemplatePermissions for the module
3. Compare access level hierarchy: `none < view < create < edit < admin`

### Seat limit on member add

When adding a member via POST /api/members, the system checks active member count against company's SeatLimit.

## Environment Variables

| Variable | Description |
|----------|-------------|
| ENFORCE_LICENSING | `true` to enforce company subscription on invite |
| ENFORCE_SUBSCRIPTION_AT_LOGIN | `true` to block app access when company has no active subscription |
| LICENSE_EXEMPT_COMPANY_IDS | Comma-separated company IDs that skip license checks |
| AZURE_MARKETPLACE_TENANT_ID | Marketplace app registration tenant |
| AZURE_MARKETPLACE_CLIENT_ID | Marketplace app registration client ID |
| AZURE_MARKETPLACE_CLIENT_SECRET | Marketplace app registration secret |
| MARKETPLACE_LANDING_PAGE_URL | Landing page URL for Partner Center |
| MARKETPLACE_OFFER_ID | Marketplace offer identifier |
| DIRECTORY_SYNC_INTERVAL_MS | Directory sync interval (default 900000 = 15 min) |
| AZURE_AD_TENANT_ID | App Entra tenant ID |
| AZURE_AD_CLIENT_ID | App registration client ID |
| AZURE_AD_CLIENT_SECRET | App registration secret (for Graph) |
| AZURE_AD_GROUP_OWNER_OID | Default group owner OID |

## Partner Center Configuration

- **Landing page URL:** `https://inteliplanning.azurewebsites.net/marketplace/signup`
- **Webhook URL:** `https://inteliplanning.azurewebsites.net/api/webhooks/azure-marketplace`
- **Plans:** `starter`, `team`, `enterprise`

## API Endpoints

### Members API

| Method | Route | Purpose |
|--------|-------|---------|
| GET | /api/members | List members (scoped by company for non-admins) |
| GET | /api/members/me | Current user + permissions |
| POST | /api/members | Create/invite member |
| PUT | /api/members/:id | Update member |
| DELETE | /api/members/:id | Deactivate member |
| POST | /api/members/bulk-invite | Bulk invite to project |

### Role Templates API

| Method | Route | Purpose |
|--------|-------|---------|
| GET | /api/role-templates | List templates |
| POST | /api/role-templates | Create custom template |
| PUT | /api/role-templates/:id/permissions | Update permission matrix |

### Subscription APIs

- **GET /api/companies/:id/subscription** - Get company subscription
- **POST /api/companies/:id/subscription** - Create subscription (admin)
- **PATCH /api/companies/:id/subscription/:id** - Update subscription (admin)

### Marketplace APIs

- **GET /marketplace/signup?token=xxx** - Landing page token resolution
- **POST /marketplace/activate** - Provision and activate subscription
- **POST /api/webhooks/azure-marketplace** - Webhook handler

## Directory Sync

Periodic sync (every 15 min by default) using Graph delta queries:
- For each company with `AzureTenantId`: sync user changes
- For each company AD group: sync membership changes
- Auto-creates Members for new directory users
- Deactivates Members for removed users
- SyncState table tracks delta links per entity

Auto-association on login: if authenticated user has no Member record, one is created automatically based on `tid` claim mapping to company.

## Production Checklist

- Set `ENFORCE_SUBSCRIPTION_AT_LOGIN=true`
- Configure Azure Marketplace app registration (tenant, client, secret)
- Set landing page and webhook URLs in Partner Center
- Run `database/unified_members_schema.sql` to create new tables
- Run `node server/scripts/seed-role-templates.js` to seed default roles
- Run `node server/scripts/migrate-to-unified-members.js` to migrate existing data
- Monitor `GET /api/health` and MarketplaceEvents table
