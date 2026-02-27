/**
 * Azure AD Directory Sync Service.
 * Runs periodic delta queries to keep Members table in sync with Entra ID.
 *
 * - Delta sync for users: detect removed/added/changed users per company tenant
 * - Delta sync for groups: detect membership changes in company AD groups
 * - SyncState table tracks delta links per entity
 */
const { getPool, sql } = require('../db');
let graph;
try { graph = require('../graph'); } catch (_) { graph = null; }

const SYNC_INTERVAL_MS = parseInt(process.env.DIRECTORY_SYNC_INTERVAL_MS, 10) || 900000; // 15 min default
let syncTimer = null;

async function getDeltaLink(pool, entityType, entityId) {
  const r = await pool.request()
    .input('type', sql.NVarChar(50), entityType)
    .input('id', sql.NVarChar(100), entityId)
    .query('SELECT DeltaLink FROM dbo.SyncState WHERE EntityType = @type AND EntityId = @id');
  return r.recordset.length > 0 ? r.recordset[0].DeltaLink : null;
}

async function saveDeltaLink(pool, entityType, entityId, deltaLink) {
  await pool.request()
    .input('type', sql.NVarChar(50), entityType)
    .input('id', sql.NVarChar(100), entityId)
    .input('link', sql.NVarChar(2000), deltaLink)
    .query(`
      MERGE dbo.SyncState AS t
      USING (SELECT @type AS EntityType, @id AS EntityId) AS s
        ON t.EntityType = s.EntityType AND t.EntityId = s.EntityId
      WHEN MATCHED THEN UPDATE SET DeltaLink = @link, LastSyncAt = GETUTCDATE()
      WHEN NOT MATCHED THEN INSERT (EntityType, EntityId, DeltaLink, LastSyncAt) VALUES (@type, @id, @link, GETUTCDATE());
    `);
}

async function graphDeltaRequest(url) {
  if (!graph || !graph.isGraphConfigured()) return null;
  const graphModule = require('../graph');
  const token = await getGraphToken();
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Graph delta: ${res.status} ${text}`);
  }
  return res.json();
}

async function getGraphToken() {
  const tenantId = process.env.AZURE_AD_TENANT_ID;
  const clientId = process.env.AZURE_AD_CLIENT_ID;
  const clientSecret = process.env.AZURE_AD_CLIENT_SECRET;
  if (!tenantId || !clientId || !clientSecret) return null;

  const tokenUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials',
  });
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) throw new Error('Graph token failed');
  const data = await res.json();
  return data.access_token;
}

async function syncCompanyUsers(pool, company) {
  const entityType = 'company_users';
  const entityId = String(company.Id);
  const existingDelta = await getDeltaLink(pool, entityType, entityId);

  const initialUrl = `https://graph.microsoft.com/v1.0/users/delta?$select=id,displayName,mail,userPrincipalName,accountEnabled`;
  const url = existingDelta || initialUrl;

  try {
    let nextLink = url;
    let deltaLink = null;

    while (nextLink) {
      const data = await graphDeltaRequest(nextLink);
      if (!data) return;

      const users = data.value || [];
      for (const u of users) {
        if (u['@removed']) {
          await pool.request()
            .input('oid', sql.NVarChar(100), u.id)
            .query("UPDATE dbo.Members SET Status = 'inactive', ModifiedAt = GETUTCDATE() WHERE AzureAdOid = @oid AND CompanyId = " + company.Id);
          continue;
        }

        const email = u.mail || u.userPrincipalName || '';
        if (!email) continue;

        await pool.request()
          .input('oid', sql.NVarChar(100), u.id)
          .input('email', sql.NVarChar(256), email)
          .input('displayName', sql.NVarChar(256), u.displayName || email)
          .input('companyId', sql.Int, company.Id)
          .input('status', sql.NVarChar(20), u.accountEnabled === false ? 'inactive' : 'active')
          .query(`
            MERGE dbo.Members AS t
            USING (SELECT @oid AS AzureAdOid) AS s ON t.AzureAdOid = s.AzureAdOid
            WHEN MATCHED THEN
              UPDATE SET DisplayName = @displayName, Email = @email, Status = @status, ModifiedAt = GETUTCDATE()
            WHEN NOT MATCHED THEN
              INSERT (AzureAdOid, Email, DisplayName, CompanyId, MemberType, Status)
              VALUES (@oid, @email, @displayName, @companyId, 'internal', @status);
          `);
      }

      nextLink = data['@odata.nextLink'] || null;
      deltaLink = data['@odata.deltaLink'] || deltaLink;
    }

    if (deltaLink) {
      await saveDeltaLink(pool, entityType, entityId, deltaLink);
    }
  } catch (err) {
    console.error(`Directory sync failed for company ${company.Id}:`, err.message);
  }
}

async function syncCompanyGroup(pool, company) {
  const groupResult = await pool.request()
    .input('companyId', sql.Int, company.Id)
    .query('SELECT AzureAdGroupId FROM dbo.CompanyAzureAdGroup WHERE CompanyId = @companyId');
  if (groupResult.recordset.length === 0) return;

  const groupId = groupResult.recordset[0].AzureAdGroupId;
  const entityType = 'company_group';
  const entityId = groupId;
  const existingDelta = await getDeltaLink(pool, entityType, entityId);

  const initialUrl = `https://graph.microsoft.com/v1.0/groups/${groupId}/members/delta?$select=id,displayName,mail,userPrincipalName`;
  const url = existingDelta || initialUrl;

  try {
    let nextLink = url;
    let deltaLink = null;

    while (nextLink) {
      const data = await graphDeltaRequest(nextLink);
      if (!data) return;

      const members = data.value || [];
      for (const m of members) {
        if (m['@removed']) {
          await pool.request()
            .input('oid', sql.NVarChar(100), m.id)
            .input('companyId', sql.Int, company.Id)
            .query("UPDATE dbo.Members SET Status = 'inactive', ModifiedAt = GETUTCDATE() WHERE AzureAdOid = @oid AND CompanyId = @companyId");
          continue;
        }

        const email = m.mail || m.userPrincipalName || '';
        if (!email || !m.id) continue;

        await pool.request()
          .input('oid', sql.NVarChar(100), m.id)
          .input('email', sql.NVarChar(256), email)
          .input('displayName', sql.NVarChar(256), m.displayName || email)
          .input('companyId', sql.Int, company.Id)
          .query(`
            MERGE dbo.Members AS t
            USING (SELECT @oid AS AzureAdOid) AS s ON t.AzureAdOid = s.AzureAdOid
            WHEN MATCHED AND t.Status = 'inactive' THEN
              UPDATE SET Status = 'active', CompanyId = COALESCE(t.CompanyId, @companyId), ModifiedAt = GETUTCDATE()
            WHEN NOT MATCHED THEN
              INSERT (AzureAdOid, Email, DisplayName, CompanyId, MemberType, Status)
              VALUES (@oid, @email, @displayName, @companyId, 'internal', 'active');
          `);
      }

      nextLink = data['@odata.nextLink'] || null;
      deltaLink = data['@odata.deltaLink'] || deltaLink;
    }

    if (deltaLink) {
      await saveDeltaLink(pool, entityType, entityId, deltaLink);
    }
  } catch (err) {
    console.error(`Group sync failed for company ${company.Id} group ${groupId}:`, err.message);
  }
}

async function runSync() {
  if (!graph || !graph.isGraphConfigured()) return;

  try {
    const pool = await getPool();
    const companies = await pool.request()
      .query('SELECT Id, CompanyName, AzureTenantId FROM dbo.Companies WHERE AzureTenantId IS NOT NULL AND IsActive = 1');

    for (const company of companies.recordset) {
      await syncCompanyUsers(pool, company);
      await syncCompanyGroup(pool, company);
    }
  } catch (err) {
    console.error('Directory sync cycle error:', err.message);
  }
}

function startSync() {
  if (!graph || !graph.isGraphConfigured()) {
    console.log('[DirectorySync] Graph not configured, sync disabled');
    return;
  }
  console.log(`[DirectorySync] Starting periodic sync every ${SYNC_INTERVAL_MS / 1000}s`);
  const safeRun = () => runSync().catch(err => console.error('[DirectorySync] Cycle error:', err.message));
  syncTimer = setInterval(safeRun, SYNC_INTERVAL_MS);
  setTimeout(safeRun, 10000);
}

function stopSync() {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
}

module.exports = { startSync, stopSync, runSync };
