# Azure SQL Database Endpoint for MCP

Reference for the InteliPlanning Azure SQL Database connection used by the app and MCP tools.

## Endpoint (exists)

| Property | Value |
|----------|-------|
| **Server** | `inteliplanning.database.windows.net` |
| **Database** | `InteliPlanning` |
| **Full endpoint** | `inteliplanning.database.windows.net` |

## Usage

### App / server

Configured in `server/.env.azure`:

```
DB_AZURE_SERVER=inteliplanning.database.windows.net
DB_AZURE_NAME=InteliPlanning
```

See `LOCAL_DEVELOPMENT.md` for full setup.

### MSSQL MCP (Cursor)

For Cursor’s MSSQL MCP tools (`execute-readonly-sql`, `get-create-table-sql-script`), use:

- **Server**: `inteliplanning.database.windows.net`
- **Database**: `InteliPlanning`
- **Authentication**: SQL auth (user/password) or Azure AD, depending on MCP config

Connection string format (SQL auth):

```
Server=inteliplanning.database.windows.net;Database=InteliPlanning;User Id=<user>;Password=<password>;Encrypt=true;
```

Configure in **Cursor Settings → MCP** (or `~/.cursor/mcp.json`) with the MSSQL server connection details.

### Azure Portal

- **SQL servers** → `inteliplanning` → **Overview** → **Server name** = `inteliplanning.database.windows.net`

---

## Remote MCP Server (HTTP endpoint)

A **Remote MCP Server** (HTTPS URL) is not deployed for this project. The project uses:

- A local stdio MCP server (`mcp.json` → `azure-app`)
- MSSQL MCP tools that connect directly to the database using the endpoint above

To deploy a remote Azure MCP Server (e.g. on Azure Container Apps), see [Deploy remote Azure MCP Server](https://learn.microsoft.com/en-us/azure/developer/azure-mcp-server/how-to/deploy-remote-mcp-server-microsoft-foundry). That would provide a `CONTAINER_APP_URL` as the Remote MCP Server endpoint.

---

## Microsoft Foundry: "Connect the Azure SQL MCP Server tool"

The **Remote MCP Server endpoint** field expects a **full HTTPS URL** (e.g. `https://your-app.azurecontainerapps.io/mcp`), not the Azure SQL hostname.

| What you entered | Why it fails |
|------------------|--------------|
| `inteliplanning.database.windows.net` | Hostname only — missing `https://` and not an MCP server |

**You do not have a Remote MCP Server deployed.** The database hostname is used *inside* the MCP server to connect to SQL; it is not the endpoint URL.

### How to fix it

1. **Deploy a SQL MCP Server** that connects to your existing database:
   - Use [Data API Builder SQL MCP Server](https://learn.microsoft.com/azure/data-api-builder/mcp/quickstart-azure-container-apps) on Azure Container Apps
   - Configure it with connection string: `Server=tcp:inteliplanning.database.windows.net,1433;Database=InteliPlanning;...`
   - After deployment, get the MCP URL: `https://<container-app-fqdn>/mcp`

2. **Enter that HTTPS URL** in the "Remote MCP Server endpoint" field in Foundry.

3. **Authentication** — Use Key-based or Microsoft Entra as required by your deployment.

---

## Troubleshooting: "Invalid URL format"

`inteliplanning.database.windows.net` is a **hostname**, not a URL.

| Context | Use this | Do not use |
|---------|----------|------------|
| **Foundry Remote MCP Server endpoint** | `https://your-mcp-app.azurecontainerapps.io/mcp` (deploy first) | `inteliplanning.database.windows.net` |
| **MSSQL MCP** (Cursor host) | `inteliplanning.database.windows.net` | `https://...` |
| **Connection string** | `Server=inteliplanning.database.windows.net;Database=InteliPlanning;...` | A URL |
