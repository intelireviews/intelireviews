/**
 * Webhook handlers for Stripe and Azure Marketplace.
 * Mounted before express.json() so raw body is available for signature verification.
 * Stripe: POST /api/webhooks/stripe
 * Azure Marketplace: POST /api/webhooks/azure-marketplace
 */
const express = require('express');
const router = express.Router({ mergeParams: true });
const { getPool, sql } = require('../db');

const SUBSCRIPTION_STATUSES = ['active', 'past_due', 'cancelled'];

async function upsertCompanySubscription(pool, companyId, payload) {
  const PlanCode = (payload.planCode || payload.plan_code || 'stripe').toString().slice(0, 50);
  const SeatLimit = payload.seatLimit != null ? parseInt(payload.seatLimit, 10) : null;
  const StartsAt = payload.startsAt ? new Date(payload.startsAt) : new Date();
  const ExpiresAt = payload.expiresAt != null && payload.expiresAt !== '' ? new Date(payload.expiresAt) : null;
  const Status = SUBSCRIPTION_STATUSES.includes(payload.status) ? payload.status : 'active';
  const ExternalSubscriptionId = (payload.externalSubscriptionId || payload.subscription_id || '').toString().trim().slice(0, 256) || null;

  if (!companyId) return null;
  const existing = await pool.request()
    .input('companyId', sql.Int, companyId)
    .input('extId', sql.NVarChar(256), ExternalSubscriptionId)
    .query('SELECT Id FROM dbo.CompanySubscription WHERE CompanyId = @companyId AND (ExternalSubscriptionId = @extId OR (ExternalSubscriptionId IS NULL AND @extId IS NULL))');
  if (existing.recordset && existing.recordset.length > 0) {
    await pool.request()
      .input('companyId', sql.Int, companyId)
      .input('subId', sql.Int, existing.recordset[0].Id)
      .input('Status', sql.NVarChar(50), Status)
      .input('ExpiresAt', sql.DateTime2, ExpiresAt)
      .input('SeatLimit', sql.Int, SeatLimit)
      .query(`
        UPDATE dbo.CompanySubscription SET Status = @Status, ExpiresAt = @ExpiresAt, SeatLimit = @SeatLimit
        WHERE CompanyId = @companyId AND Id = @subId
      `);
    return existing.recordset[0].Id;
  }
  const result = await pool.request()
    .input('CompanyId', sql.Int, companyId)
    .input('PlanCode', sql.NVarChar(50), PlanCode)
    .input('SeatLimit', sql.Int, SeatLimit)
    .input('StartsAt', sql.DateTime2, StartsAt)
    .input('ExpiresAt', sql.DateTime2, ExpiresAt)
    .input('Status', sql.NVarChar(50), Status)
    .input('ExternalSubscriptionId', sql.NVarChar(256), ExternalSubscriptionId)
    .query(`
      INSERT INTO dbo.CompanySubscription (CompanyId, PlanCode, SeatLimit, StartsAt, ExpiresAt, Status, ExternalSubscriptionId)
      OUTPUT INSERTED.Id
      VALUES (@CompanyId, @PlanCode, @SeatLimit, @StartsAt, @ExpiresAt, @Status, @ExternalSubscriptionId)
    `);
  return (result.recordset && result.recordset[0] && result.recordset[0].Id) || null;
}

// Stripe webhook: requires raw body. Mount with express.raw({ type: 'application/json' })
function stripeWebhookHandler(req, res) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.warn('Stripe webhook: STRIPE_WEBHOOK_SECRET not set');
    return res.status(503).send('Webhook not configured');
  }
  const sig = req.headers['stripe-signature'];
  if (!sig) {
    console.warn('Stripe webhook: missing stripe-signature header');
    return res.status(401).send('Missing signature');
  }
  let event;
  try {
    const Stripe = require('stripe');
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '');
    event = stripe.webhooks.constructEvent(req.body, sig, secret);
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') {
      console.warn('Stripe webhook: stripe package not installed');
      return res.status(503).send('Webhook not configured');
    }
    console.warn('Stripe webhook signature verification failed:', err.message);
    return res.status(401).send('Invalid signature');
  }

  const handleSubscription = async () => {
    const pool = await getPool();
    const sub = event.data && event.data.object;
    if (!sub) return;
    const companyId = sub.metadata && sub.metadata.company_id ? parseInt(sub.metadata.company_id, 10) : null;
    if (!companyId) {
      console.warn('Stripe webhook: subscription event missing metadata.company_id');
      return;
    }
    const payload = {
      planCode: sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].price ? sub.items.data[0].price.nickname || 'stripe' : 'stripe',
      seatLimit: sub.metadata && sub.metadata.seat_limit != null ? parseInt(sub.metadata.seat_limit, 10) : null,
      startsAt: sub.current_period_start ? new Date(sub.current_period_start * 1000) : new Date(),
      expiresAt: sub.current_period_end ? new Date(sub.current_period_end * 1000) : null,
      status: sub.status === 'active' || sub.status === 'trialing' ? 'active' : sub.status === 'past_due' ? 'past_due' : 'cancelled',
      externalSubscriptionId: sub.id,
    };
    await upsertCompanySubscription(pool, companyId, payload);
  };

  if (event.type === 'customer.subscription.created' || event.type === 'customer.subscription.updated') {
    handleSubscription().catch((e) => console.error('Stripe webhook handleSubscription error:', e));
  } else if (event.type === 'customer.subscription.deleted') {
    const sub = event.data && event.data.object;
    const companyId = sub && sub.metadata && sub.metadata.company_id ? parseInt(sub.metadata.company_id, 10) : null;
    const extId = sub && sub.id;
    if (companyId && extId) {
      getPool().then((pool) =>
        pool.request()
          .input('companyId', sql.Int, companyId)
          .input('extId', sql.NVarChar(256), extId)
          .query(`
            UPDATE dbo.CompanySubscription SET Status = 'cancelled'
            WHERE CompanyId = @companyId AND ExternalSubscriptionId = @extId
          `)
      ).catch((e) => console.error('Stripe webhook cancel error:', e));
    }
  }

  res.status(200).json({ received: true });
}

// Azure Marketplace: placeholder; verify per Azure docs (e.g. token validation)
function azureMarketplaceWebhookHandler(req, res) {
  const secret = process.env.AZURE_MARKETPLACE_WEBHOOK_SECRET;
  if (!secret) {
    console.warn('Azure Marketplace webhook: AZURE_MARKETPLACE_WEBHOOK_SECRET not set');
    return res.status(503).send('Webhook not configured');
  }
  // TODO: validate Azure Marketplace webhook signature per Azure docs
  const body = req.body;
  const companyId = body && body.companyId != null ? parseInt(body.companyId, 10) : (body && body.subscriptionId ? null : null);
  if (companyId && body && (body.action === 'created' || body.action === 'updated')) {
    getPool().then((pool) =>
      upsertCompanySubscription(pool, companyId, {
        planCode: body.planCode || 'azure',
        seatLimit: body.seatLimit,
        startsAt: body.startsAt ? new Date(body.startsAt) : new Date(),
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        status: body.status || 'active',
        externalSubscriptionId: body.subscriptionId || body.externalSubscriptionId,
      })
    ).catch((e) => console.error('Azure webhook error:', e));
  }
  res.status(200).json({ received: true });
}

// Stripe: raw body required for signature verification. Mount this router BEFORE express.json() in index.js.
router.post('/stripe', express.raw({ type: 'application/json' }), stripeWebhookHandler);
router.post('/azure-marketplace', express.json(), azureMarketplaceWebhookHandler);

module.exports = router;
