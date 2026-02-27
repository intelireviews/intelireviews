/**
 * Azure Marketplace webhook handler.
 * Validates JWT, processes subscription lifecycle events, logs to MarketplaceEvents.
 *
 * POST /api/webhooks/azure-marketplace
 */
const express = require('express');
const router = express.Router({ mergeParams: true });
const { getPool, sql } = require('../db');
const fulfillment = require('../services/marketplaceFulfillment');

const MARKETPLACE_RESOURCE = '20e940b3-4c77-4b0b-9a53-9e16a1b010a7';

async function validateMarketplaceJwt(req) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { valid: false, reason: 'Missing or invalid Authorization header' };
  }

  const token = authHeader.slice(7);
  try {
    const jwt = require('jsonwebtoken');
    const jwksClient = require('jwks-rsa');

    const tenantId = process.env.AZURE_MARKETPLACE_TENANT_ID || process.env.AZURE_AD_TENANT_ID;
    const client = jwksClient({
      jwksUri: `https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`,
      cache: true,
      rateLimit: true,
    });

    const decoded = jwt.decode(token, { complete: true });
    if (!decoded || !decoded.header || !decoded.header.kid) {
      return { valid: false, reason: 'Cannot decode JWT header' };
    }

    const key = await client.getSigningKey(decoded.header.kid);
    const signingKey = key.getPublicKey();

    jwt.verify(token, signingKey, {
      audience: MARKETPLACE_RESOURCE,
      issuer: `https://sts.windows.net/${tenantId}/`,
    });

    return { valid: true };
  } catch (err) {
    console.warn('Marketplace JWT validation failed:', err.message);
    return { valid: false, reason: err.message };
  }
}

async function logEvent(pool, subscriptionId, eventType, payload, success, errorMessage) {
  await pool.request()
    .input('subId', sql.NVarChar(256), subscriptionId || 'unknown')
    .input('eventType', sql.NVarChar(100), eventType)
    .input('payload', sql.NVarChar(sql.MAX), typeof payload === 'string' ? payload : JSON.stringify(payload))
    .input('success', sql.Bit, success ? 1 : 0)
    .input('errorMsg', sql.NVarChar(sql.MAX), errorMessage || null)
    .query(`
      INSERT INTO dbo.MarketplaceEvents (SubscriptionId, EventType, Payload, Success, ErrorMessage)
      VALUES (@subId, @eventType, @payload, @success, @errorMsg)
    `);
}

async function findSubscription(pool, marketplaceSubId) {
  const r = await pool.request()
    .input('extId', sql.NVarChar(256), marketplaceSubId)
    .query(`
      SELECT Id, CompanyId, PlanCode, SeatLimit, Status, ExpiresAt
      FROM dbo.CompanySubscription
      WHERE ExternalSubscriptionId = @extId OR AzureMarketplaceSubId = @extId
    `);
  return r.recordset.length > 0 ? r.recordset[0] : null;
}

router.post('/azure-marketplace', express.json(), async (req, res) => {
  const body = req.body || {};
  const action = body.action;
  const subscriptionId = body.subscriptionId;

  try {
    const validation = await validateMarketplaceJwt(req);
    if (!validation.valid) {
      console.warn('Marketplace webhook: JWT validation failed:', validation.reason);
      await getPool().then((pool) =>
        logEvent(pool, subscriptionId, action || 'unknown', body, false, `JWT validation failed: ${validation.reason}`)
      ).catch(() => {});
      return res.status(401).json({ error: 'Invalid token' });
    }

    const pool = await getPool();

    if (!subscriptionId) {
      await logEvent(pool, null, action || 'unknown', body, false, 'Missing subscriptionId');
      return res.status(200).json({ received: true });
    }

    const sub = await findSubscription(pool, subscriptionId);
    if (!sub) {
      console.warn(`Marketplace webhook: subscription ${subscriptionId} not found in DB`);
      await logEvent(pool, subscriptionId, action, body, false, 'Subscription not found in DB');
      return res.status(200).json({ received: true });
    }

    const operationId = body.operationId || body.id;

    switch (action) {
      case 'ChangePlan': {
        const newPlan = body.planId;
        if (newPlan) {
          await pool.request()
            .input('id', sql.Int, sub.Id)
            .input('plan', sql.NVarChar(50), newPlan)
            .input('mktPlan', sql.NVarChar(100), newPlan)
            .query('UPDATE dbo.CompanySubscription SET PlanCode = @plan, AzureMarketplacePlanId = @mktPlan WHERE Id = @id');
        }
        if (operationId) {
          try { await fulfillment.updateOperation(subscriptionId, operationId, 'Success'); } catch (e) {
            console.error('Failed to acknowledge ChangePlan operation:', e.message);
          }
        }
        await logEvent(pool, subscriptionId, 'ChangePlan', body, true, null);
        break;
      }

      case 'ChangeQuantity': {
        const newQty = body.quantity != null ? parseInt(body.quantity, 10) : null;
        await pool.request()
          .input('id', sql.Int, sub.Id)
          .input('seats', sql.Int, newQty)
          .query('UPDATE dbo.CompanySubscription SET SeatLimit = @seats WHERE Id = @id');
        if (operationId) {
          try { await fulfillment.updateOperation(subscriptionId, operationId, 'Success'); } catch (e) {
            console.error('Failed to acknowledge ChangeQuantity operation:', e.message);
          }
        }
        await logEvent(pool, subscriptionId, 'ChangeQuantity', body, true, null);
        break;
      }

      case 'Suspend': {
        await pool.request()
          .input('id', sql.Int, sub.Id)
          .query("UPDATE dbo.CompanySubscription SET Status = 'suspended' WHERE Id = @id");
        await logEvent(pool, subscriptionId, 'Suspend', body, true, null);
        break;
      }

      case 'Reinstate': {
        await pool.request()
          .input('id', sql.Int, sub.Id)
          .query("UPDATE dbo.CompanySubscription SET Status = 'active' WHERE Id = @id");
        await logEvent(pool, subscriptionId, 'Reinstate', body, true, null);
        break;
      }

      case 'Unsubscribe': {
        await pool.request()
          .input('id', sql.Int, sub.Id)
          .query("UPDATE dbo.CompanySubscription SET Status = 'cancelled' WHERE Id = @id");
        await logEvent(pool, subscriptionId, 'Unsubscribe', body, true, null);
        break;
      }

      case 'Renew': {
        const renewMonths = 12;
        await pool.request()
          .input('id', sql.Int, sub.Id)
          .input('months', sql.Int, renewMonths)
          .query(`
            UPDATE dbo.CompanySubscription
            SET ExpiresAt = DATEADD(MONTH, @months, COALESCE(ExpiresAt, GETUTCDATE())),
                Status = 'active'
            WHERE Id = @id
          `);
        await logEvent(pool, subscriptionId, 'Renew', body, true, null);
        break;
      }

      default: {
        console.warn(`Marketplace webhook: unknown action "${action}"`);
        await logEvent(pool, subscriptionId, action || 'unknown', body, true, 'Unrecognized action');
        break;
      }
    }

    res.status(200).json({ received: true });
  } catch (err) {
    console.error('Marketplace webhook error:', err);
    try {
      const pool = await getPool();
      await logEvent(pool, subscriptionId, action || 'error', body, false, err.message);
    } catch (_) { /* best effort logging */ }
    res.status(200).json({ received: true });
  }
});

module.exports = router;
