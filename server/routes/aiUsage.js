/**
 * AI usage / token billing API.
 * Returns aggregated token usage from AIUsageLog for the current company (and optional project/date range).
 * Used by the "AI usage" page under Monitoring.
 */
const express = require('express');
const router = express.Router();
const { getPool, sql } = require('../db');

// Approximate cost per 1K tokens (USD) for common models – update from Azure pricing as needed
const ESTIMATED_COST_PER_1K = {
  'gpt-4o': { input: 0.0025, output: 0.01 },
  'gpt-4o-mini': { input: 0.00015, output: 0.0006 },
  'gpt-4-turbo': { input: 0.01, output: 0.03 },
  'gpt-35-turbo': { input: 0.0005, output: 0.0015 },
  default: { input: 0.001, output: 0.002 },
};

function estimateCost(model, inputTokens, outputTokens) {
  const rates = ESTIMATED_COST_PER_1K[model] || ESTIMATED_COST_PER_1K.default;
  return (inputTokens / 1000) * rates.input + (outputTokens / 1000) * rates.output;
}

/**
 * GET /api/ai-usage
 * Query: projectId (optional), from (YYYY-MM-DD), to (YYYY-MM-DD)
 * Returns: { summary: { totalInputTokens, totalOutputTokens, totalTokens, estimatedCostUsd }, byProject, byModel }
 */
router.get('/', async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const companyId = req.companyId;
    if (companyId == null) {
      return res.status(403).json({ error: 'Company context required' });
    }

    const projectId = req.query.projectId ? parseInt(req.query.projectId, 10) : null;
    const from = req.query.from || null; // YYYY-MM-DD
    const to = req.query.to || null;

    const pool = await getPool();

    const tableExists = await pool.request().query(
      "SELECT OBJECT_ID('dbo.AIUsageLog', 'U') AS tid"
    );
    if (tableExists.recordset[0].tid == null) {
      return res.json({
        summary: { totalInputTokens: 0, totalOutputTokens: 0, totalTokens: 0, estimatedCostUsd: 0 },
        byProject: [],
        byModel: [],
        message: 'AI usage table not yet created. Usage will appear after the AI chat is in use.',
      });
    }

    let whereClause = 'WHERE CompanyId = @companyId';
    if (projectId != null && !isNaN(projectId)) whereClause += ' AND ProjectId = @projectId';
    if (from) whereClause += ' AND CAST(CreatedAt AS DATE) >= @from';
    if (to) whereClause += ' AND CAST(CreatedAt AS DATE) <= @to';

    const makeRequest = () => {
      let r = pool.request().input('companyId', sql.Int, companyId);
      if (projectId != null && !isNaN(projectId)) r = r.input('projectId', sql.Int, projectId);
      if (from) r = r.input('from', sql.Date, from);
      if (to) r = r.input('to', sql.Date, to);
      return r;
    };

    const aggregates = await makeRequest().query(`
      SELECT
        ISNULL(SUM(InputTokens), 0) AS TotalInputTokens,
        ISNULL(SUM(OutputTokens), 0) AS TotalOutputTokens,
        ISNULL(SUM(TotalTokens), 0) AS TotalTokens
      FROM dbo.AIUsageLog
      ${whereClause}
    `);

    const byProject = await makeRequest().query(`
      SELECT
        ProjectId,
        ISNULL(SUM(InputTokens), 0) AS InputTokens,
        ISNULL(SUM(OutputTokens), 0) AS OutputTokens,
        ISNULL(SUM(TotalTokens), 0) AS TotalTokens
      FROM dbo.AIUsageLog
      ${whereClause}
      GROUP BY ProjectId
      ORDER BY TotalTokens DESC
    `);

    const byModel = await makeRequest().query(`
      SELECT
        Model,
        ISNULL(SUM(InputTokens), 0) AS InputTokens,
        ISNULL(SUM(OutputTokens), 0) AS OutputTokens,
        ISNULL(SUM(TotalTokens), 0) AS TotalTokens
      FROM dbo.AIUsageLog
      ${whereClause}
      GROUP BY Model
      ORDER BY TotalTokens DESC
    `);

    const row = aggregates.recordset[0];
    const totalInput = row.TotalInputTokens || 0;
    const totalOutput = row.TotalOutputTokens || 0;
    const totalTokens = row.TotalTokens || 0;

    let estimatedCostUsd = 0;
    for (const m of byModel.recordset || []) {
      estimatedCostUsd += estimateCost(m.Model, m.InputTokens, m.OutputTokens);
    }

    res.json({
      summary: {
        totalInputTokens: totalInput,
        totalOutputTokens: totalOutput,
        totalTokens: totalTokens,
        estimatedCostUsd: Math.round(estimatedCostUsd * 10000) / 10000,
      },
      byProject: (byProject.recordset || []).map((r) => ({
        projectId: r.ProjectId,
        inputTokens: r.InputTokens,
        outputTokens: r.OutputTokens,
        totalTokens: r.TotalTokens,
      })),
      byModel: (byModel.recordset || []).map((r) => ({
        model: r.Model,
        inputTokens: r.InputTokens,
        outputTokens: r.OutputTokens,
        totalTokens: r.TotalTokens,
        estimatedCostUsd: Math.round(estimateCost(r.Model, r.InputTokens, r.OutputTokens) * 10000) / 10000,
      })),
    });
  } catch (err) {
    console.error('[aiUsage] GET / error:', err);
    res.status(500).json({ error: 'Failed to load AI usage data' });
  }
});

module.exports = router;
