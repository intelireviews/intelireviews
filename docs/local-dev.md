# Running locally

Run the backend and frontend on your machine against Azure SQL so you can develop and see data.

## Backend

1. **server/.env**  
   Set `DB_TARGET=azure` (and keep other existing vars as needed).

2. **server/.env.azure**  
   Create it from `server/.env.azure.example` and set:
   - `DB_AZURE_SERVER=<your-server>.database.windows.net`
   - `DB_AZURE_NAME=<your-database-name>`

3. **Azure CLI**  
   Run `az login` so the backend can use DefaultAzureCredential to get a token for Azure SQL.

4. **Azure SQL firewall**  
   In the Azure portal, open your SQL server → Networking (or Firewall) and add your current client IP (or allow Azure services if applicable).

5. **Azure SQL Serverless**  
   The database uses the Serverless tier with auto-pause (e.g. 60 minutes). The first request after the DB has been paused may take 1–2 minutes while it resumes; the backend retries the connection automatically.

## Start order

1. Start the API server (port 5000):
   ```bash
   node server/index.js
   ```
2. Start the React dev server (port 3000):
   ```bash
   npm start
   ```
3. Open **http://localhost:3000** in your browser.

The React dev server proxies `/api/*` to `http://localhost:5000`, so the app talks to your local backend, which connects to Azure SQL.

## ECR workflow manual testing

After changing ECR workflow code, **restart the backend** so PATCH routes are loaded. Then:

1. **Prereq:** Backend restarted; app open in browser; a project and at least one document exist.
2. **Draft → Pending Response:** Open an ECR in Draft. Click **Submit for Approval** in the footer. Expect: success message, status becomes Pending Response, Approve/Reject buttons appear in footer.
3. **Pending Response → Approve:** Open the same (or another) ECR in Pending Response. Click **Approve**. Expect: success message, status becomes Approved, footer no longer shows Approve/Reject.
4. **Pending Response → Reject:** Open another ECR in Pending Response (create one and submit if needed). Click **Reject**. Expect: success message, status becomes Rejected.
5. **Save / Save & Close:** In Draft, change fields and click Save (or Save & Close). Expect: data persisted, no workflow change.
6. **Error case:** With backend stopped (or an old backend without PATCH routes), click Request. Expect: friendly error message instead of raw HTML.

**Automated workflow test:** From repo root with backend running: `node server/scripts/test-ecr-api.js`
