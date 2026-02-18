# Local Development & Database Setup

## Database: Local vs Azure

The app can use either **local SQL Server** or **Azure SQL** for development.

### Local Development (default)

- **DB**: Local SQL Server on `RECALCATTI` (or your machine name)
- **Config**: `server/.env` with `DB_SERVER`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- **SSL**: `trustServerCertificate: true` for self-signed certs

### Use Azure SQL Locally

To develop against the same database as production:

1. Create `server/.env.azure` with Azure SQL credentials (copy from `.env.azure.example`)
2. Set `DB_TARGET=azure` before starting:
   ```powershell
   $env:DB_TARGET="azure"; node server/index.js
   ```
3. Or in `server/.env` temporarily override:
   ```
   DB_SERVER=inteliplanning.database.windows.net
   DB_USER=CloudSA2f2aa80a
   DB_PASSWORD=<your-azure-password>
   DB_NAME=InteliPlanning
   ```
   (Remove or comment when switching back to local)

---

## Migrate Local Data to Azure SQL

1. **Ensure Azure SQL schema exists**  
   Deploy and start the app once so `ensureMigrations` creates tables.

2. **Create `server/.env.azure`**:
   ```
   DB_AZURE_SERVER=inteliplanning.database.windows.net
   DB_AZURE_USER=CloudSA2f2aa80a
   DB_AZURE_PASSWORD=<from Azure Portal>
   DB_AZURE_NAME=InteliPlanning
   ```

3. **Run migration**:
   ```bash
   node scripts/migrate-db-to-azure.js
   ```

4. **Restart the deployed app** so it uses the new data.

---

## Blob Storage

- **Both local and production** use the **same Azure Blob Storage** account (`inteliplanning`).
- Config: `AZURE_STORAGE_ACCOUNT_NAME`, `AZURE_STORAGE_ACCOUNT_KEY`, `AZURE_STORAGE_CONTAINER_NAME` in `server/.env` (local) or App Service settings (production).
- **Folder structure**: `companies/{companyId}/projects/{projectId}/rfis`, `.../documents`, etc.
- **URLs** in the database point to blob paths; no blob migration needed when migrating DB—blobs stay in place.

### Blob Usage (from codebase)

| Use Case | Path Pattern | Stored In |
|----------|--------------|-----------|
| RFI PDFs | `companies/{id}/projects/{id}/rfis/` | RFIs.PdfUrl |
| Submittal PDFs | `companies/{id}/projects/{id}/submittals/` | SubmittalItems (PDF fields) |
| Document links | `companies/{id}/projects/{id}/documents/` | Documents.ReleaseDocLink |
| Contract sections | `companies/{id}/projects/{id}/contracts/` | ContractSections.PdfUrl |
| Attachments | Per submittal/RFI | SubmittalAttachments, RFIAttachments |

---

## Quick Start (Local)

Development can use **Azure SQL** and **Azure Blob** (same as production): set `DB_TARGET=azure` in `server/.env`, create `server/.env.azure` with `DB_AZURE_SERVER` and `DB_AZURE_NAME`, run `az login`, then use `npm run dev:server` for the API so `NODE_ENV=development` is set correctly.

```bash
# Terminal 1: API (uses Azure SQL + Blob when DB_TARGET=azure and az login)
cd e:\Inteliplanning
npm run dev:server

# Terminal 2: React
npm start
```

- React: http://localhost:3000  
- API: http://localhost:5000  
- DB: Azure SQL when `DB_TARGET=azure` (and `server/.env.azure`); otherwise local SQL from `server/.env`
