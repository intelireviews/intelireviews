/**
 * Azure Marketplace landing page and activation routes.
 *
 * GET  /marketplace/signup   - Landing page: resolve token, return subscription info
 * POST /marketplace/activate - Provision company + subscription, activate with Microsoft
 */
const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');
const fulfillment = require('../services/marketplaceFulfillment');
const graph = require('../graph');

const COMPANY_GROUP_PREFIX = 'InteliPlanning-Company-';

router.get('/signup', async (req, res) => {
  try {
    const token = req.query.token;
    if (!token) {
      return res.status(400).json({ error: 'Missing marketplace token parameter' });
    }
    if (!fulfillment.isConfigured()) {
      return res.status(503).json({ error: 'Marketplace fulfillment not configured' });
    }

    const decodedToken = decodeURIComponent(token);
    const resolved = await fulfillment.resolveSubscription(decodedToken);

    res.json({
      subscriptionId: resolved.id,
      subscriptionName: resolved.subscriptionName || resolved.name,
      offerId: resolved.offerId,
      planId: resolved.planId,
      quantity: resolved.quantity,
      beneficiary: resolved.beneficiary,
      purchaser: resolved.purchaser,
    });
  } catch (err) {
    console.error('GET /marketplace/signup error:', err);
    res.status(500).json({ error: 'Failed to resolve marketplace subscription' });
  }
});

router.post('/activate', async (req, res) => {
  try {
    if (!fulfillment.isConfigured()) {
      return res.status(503).json({ error: 'Marketplace fulfillment not configured' });
    }

    const {
      subscriptionId,
      planId,
      quantity,
      companyName,
      companyCode,
      beneficiaryTenantId,
      purchaserTenantId,
      purchaserOid,
      purchaserEmail,
    } = req.body;

    if (!subscriptionId || !planId || !companyName) {
      return res.status(400).json({ error: 'subscriptionId, planId, and companyName are required' });
    }

    // Verify subscription with Microsoft before provisioning anything
    let msSubscription;
    try {
      msSubscription = await fulfillment.getSubscription(subscriptionId);
    } catch (verifyErr) {
      console.error('Marketplace subscription verification failed:', verifyErr.message);
      return res.status(403).json({ error: 'Unable to verify subscription with Microsoft' });
    }
    if (!msSubscription || !msSubscription.id) {
      return res.status(403).json({ error: 'Subscription not found with Microsoft' });
    }
    if (msSubscription.planId !== planId) {
      return res.status(403).json({ error: 'Plan mismatch' });
    }
    if (beneficiaryTenantId && msSubscription.beneficiary?.tenantId !== beneficiaryTenantId) {
      return res.status(403).json({ error: 'Tenant mismatch' });
    }

    const pool = await getPool();

    // Find or create company by tenant ID
    let companyId = null;
    if (beneficiaryTenantId) {
      const existing = await pool.request()
        .input('tid', sql.NVarChar(100), beneficiaryTenantId)
        .query('SELECT Id FROM dbo.Companies WHERE AzureTenantId = @tid');
      if (existing.recordset.length > 0) {
        companyId = existing.recordset[0].Id;
      }
    }

    if (!companyId) {
      const result = await pool.request()
        .input('name', sql.NVarChar(200), companyName)
        .input('code', sql.NVarChar(50), companyCode || null)
        .input('tenantId', sql.NVarChar(100), beneficiaryTenantId || null)
        .input('offerId', sql.NVarChar(256), req.body.offerId || null)
        .query(`
          INSERT INTO dbo.Companies (CompanyName, CompanyCode, AzureTenantId, MarketplaceOfferId, IsActive, CreatedBy, ModifiedBy)
          OUTPUT INSERTED.Id
          VALUES (@name, @code, @tenantId, @offerId, 1, 'marketplace', 'marketplace')
        `);
      companyId = result.recordset[0].Id;
    }

    // Create subscription
    const seatLimit = quantity != null ? parseInt(quantity, 10) : null;
    await pool.request()
      .input('companyId', sql.Int, companyId)
      .input('planCode', sql.NVarChar(50), planId)
      .input('seatLimit', sql.Int, seatLimit)
      .input('status', sql.NVarChar(50), 'active')
      .input('extId', sql.NVarChar(256), subscriptionId)
      .input('mktSubId', sql.NVarChar(256), subscriptionId)
      .input('mktPlanId', sql.NVarChar(100), planId)
      .input('purchaserTid', sql.NVarChar(100), purchaserTenantId || null)
      .input('purchaserOid', sql.NVarChar(100), purchaserOid || null)
      .input('beneficiaryTid', sql.NVarChar(100), beneficiaryTenantId || null)
      .query(`
        INSERT INTO dbo.CompanySubscription
          (CompanyId, PlanCode, SeatLimit, StartsAt, Status, ExternalSubscriptionId,
           AzureMarketplaceSubId, AzureMarketplacePlanId, PurchaserTenantId, PurchaserOid, BeneficiaryTenantId)
        VALUES
          (@companyId, @planCode, @seatLimit, GETUTCDATE(), @status, @extId,
           @mktSubId, @mktPlanId, @purchaserTid, @purchaserOid, @beneficiaryTid)
      `);

    // Create purchaser as account_admin member
    if (purchaserOid) {
      const email = purchaserEmail || `${purchaserOid}@marketplace`;
      await pool.request()
        .input('oid', sql.NVarChar(100), purchaserOid)
        .input('email', sql.NVarChar(256), email)
        .input('companyId', sql.Int, companyId)
        .query(`
          MERGE dbo.Members AS t
          USING (SELECT @oid AS AzureAdOid) AS s ON t.AzureAdOid = s.AzureAdOid
          WHEN NOT MATCHED THEN
            INSERT (AzureAdOid, Email, DisplayName, CompanyId, AccountRole, MemberType, Status)
            VALUES (@oid, @email, @email, @companyId, 'account_admin', 'internal', 'active')
          WHEN MATCHED THEN
            UPDATE SET CompanyId = COALESCE(t.CompanyId, @companyId),
                       AccountRole = 'account_admin';
        `);
    }

    // Provision Azure AD group
    let provisioning = { skipped: true };
    if (graph.isGraphConfigured()) {
      try {
        const displayName = `${COMPANY_GROUP_PREFIX}${companyId}`;
        const ownerOid = purchaserOid || graph.getGroupOwnerOid();
        const group = await graph.createGroup(displayName, `Company: ${companyName}`, ownerOid);

        await pool.request()
          .input('companyId', sql.Int, companyId)
          .input('groupId', sql.NVarChar(100), group.id)
          .query(`
            MERGE dbo.CompanyAzureAdGroup AS t
            USING (SELECT @companyId AS CompanyId) AS s ON t.CompanyId = s.CompanyId
            WHEN NOT MATCHED THEN
              INSERT (CompanyId, AzureAdGroupId, CreatedBy) VALUES (@companyId, @groupId, 'marketplace');
          `);
        provisioning = { success: true, groupId: group.id };
      } catch (e) {
        console.error('Marketplace provisioning group failed:', e.message);
        provisioning = { success: false, error: e.message };
      }
    }

    // Activate with Microsoft
    try {
      await fulfillment.activateSubscription(subscriptionId, planId, quantity);
    } catch (e) {
      console.error('Marketplace activation call failed:', e.message);
      return res.status(502).json({
        error: 'Company created but marketplace activation failed',
        companyId,
      });
    }

    // Log event
    await pool.request()
      .input('subId', sql.NVarChar(256), subscriptionId)
      .input('eventType', sql.NVarChar(100), 'Activated')
      .input('payload', sql.NVarChar(sql.MAX), JSON.stringify(req.body))
      .query(`
        INSERT INTO dbo.MarketplaceEvents (SubscriptionId, EventType, Payload, Success)
        VALUES (@subId, @eventType, @payload, 1)
      `);

    res.status(201).json({
      companyId,
      subscriptionId,
      planId,
      quantity: seatLimit,
      provisioning,
      message: 'Subscription activated successfully',
    });
  } catch (err) {
    console.error('POST /marketplace/activate error:', err);
    res.status(500).json({ error: 'Activation failed' });
  }
});

module.exports = router;
