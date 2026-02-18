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
