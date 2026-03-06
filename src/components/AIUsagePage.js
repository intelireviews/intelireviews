import React, { useState, useEffect, useCallback } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

/**
 * AI Usage & Billing – token usage and estimated cost from AI chat (Foundry/OpenAI).
 * Data is scoped to the current company; optional project and date range filters.
 * Azure: For official billing use Cost Management in Azure portal (24–48h delay).
 */
function AIUsagePage({ selectedProject }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [projectFilter, setProjectFilter] = useState(selectedProject ?? '');
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));

  const fetchUsage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      if (projectFilter) params.set('projectId', projectFilter);
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_BASE_URL}/api/ai-usage?${params}`, { headers });
      if (!res.ok) throw new Error('Failed to load usage');
      const json = await res.json();
      setData(json);
    } catch (err) {
      setError(err.message || 'Failed to load AI usage data');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [from, to, projectFilter]);

  useEffect(() => {
    fetchUsage();
  }, [fetchUsage]);

  useEffect(() => {
    setProjectFilter(selectedProject ?? '');
  }, [selectedProject]);

  if (loading && !data) {
    return (
      <div className="content-panel" style={{ padding: '2rem' }}>
        <p>Loading AI usage…</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="content-panel" style={{ padding: '2rem', color: '#c00' }}>
        <p>{error}</p>
      </div>
    );
  }

  const summary = data?.summary || {};
  const byProject = data?.byProject || [];
  const byModel = data?.byModel || [];

  return (
    <div className="content-panel" style={{ padding: '1.5rem' }}>
      <div style={{ marginBottom: '1.5rem', display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
        <label>
          From
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            style={{ marginLeft: '0.5rem', padding: '0.25rem 0.5rem' }}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            style={{ marginLeft: '0.5rem', padding: '0.25rem 0.5rem' }}
          />
        </label>
        <label>
          Project (optional)
          <input
            type="number"
            placeholder="All projects"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value || '')}
            style={{ marginLeft: '0.5rem', width: '100px', padding: '0.25rem 0.5rem' }}
          />
        </label>
        <button type="button" onClick={fetchUsage} disabled={loading} style={{ padding: '0.35rem 0.75rem' }}>
          Refresh
        </button>
      </div>

      {data?.message && (
        <p style={{ color: '#666', marginBottom: '1rem' }}>{data.message}</p>
      )}

      <section style={{ marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>Summary</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '1rem' }}>
          <div style={{ padding: '0.75rem', background: '#f5f5f5', borderRadius: 4 }}>
            <div style={{ fontSize: '0.85rem', color: '#666' }}>Input tokens</div>
            <div style={{ fontWeight: 600 }}>{(summary.totalInputTokens ?? 0).toLocaleString()}</div>
          </div>
          <div style={{ padding: '0.75rem', background: '#f5f5f5', borderRadius: 4 }}>
            <div style={{ fontSize: '0.85rem', color: '#666' }}>Output tokens</div>
            <div style={{ fontWeight: 600 }}>{(summary.totalOutputTokens ?? 0).toLocaleString()}</div>
          </div>
          <div style={{ padding: '0.75rem', background: '#f5f5f5', borderRadius: 4 }}>
            <div style={{ fontSize: '0.85rem', color: '#666' }}>Total tokens</div>
            <div style={{ fontWeight: 600 }}>{(summary.totalTokens ?? 0).toLocaleString()}</div>
          </div>
          <div style={{ padding: '0.75rem', background: '#e8f4fd', borderRadius: 4 }}>
            <div style={{ fontSize: '0.85rem', color: '#666' }}>Est. cost (USD)</div>
            <div style={{ fontWeight: 600 }}>${(summary.estimatedCostUsd ?? 0).toFixed(4)}</div>
          </div>
        </div>
      </section>

      {byProject.length > 0 && (
        <section style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>By project</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #ddd', textAlign: 'left' }}>
                <th style={{ padding: '0.5rem' }}>Project ID</th>
                <th style={{ padding: '0.5rem' }}>Input</th>
                <th style={{ padding: '0.5rem' }}>Output</th>
                <th style={{ padding: '0.5rem' }}>Total tokens</th>
              </tr>
            </thead>
            <tbody>
              {byProject.map((row) => (
                <tr key={row.projectId} style={{ borderBottom: '1px solid #eee' }}>
                  <td style={{ padding: '0.5rem' }}>{row.projectId}</td>
                  <td style={{ padding: '0.5rem' }}>{row.inputTokens?.toLocaleString()}</td>
                  <td style={{ padding: '0.5rem' }}>{row.outputTokens?.toLocaleString()}</td>
                  <td style={{ padding: '0.5rem' }}>{row.totalTokens?.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {byModel.length > 0 && (
        <section style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>By model</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #ddd', textAlign: 'left' }}>
                <th style={{ padding: '0.5rem' }}>Model</th>
                <th style={{ padding: '0.5rem' }}>Input</th>
                <th style={{ padding: '0.5rem' }}>Output</th>
                <th style={{ padding: '0.5rem' }}>Total tokens</th>
                <th style={{ padding: '0.5rem' }}>Est. cost (USD)</th>
              </tr>
            </thead>
            <tbody>
              {byModel.map((row) => (
                <tr key={row.model} style={{ borderBottom: '1px solid #eee' }}>
                  <td style={{ padding: '0.5rem' }}>{row.model}</td>
                  <td style={{ padding: '0.5rem' }}>{row.inputTokens?.toLocaleString()}</td>
                  <td style={{ padding: '0.5rem' }}>{row.outputTokens?.toLocaleString()}</td>
                  <td style={{ padding: '0.5rem' }}>{row.totalTokens?.toLocaleString()}</td>
                  <td style={{ padding: '0.5rem' }}>${(row.estimatedCostUsd ?? 0).toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p style={{ fontSize: '0.85rem', color: '#666', marginTop: '1.5rem' }}>
        Estimated cost is based on published Azure OpenAI per-1K-token rates. For official billing, use{' '}
        <strong>Azure portal → Cost Management → Cost analysis</strong> (scope to your resource group; data may be 24–48h delayed).
      </p>
    </div>
  );
}

export default AIUsagePage;
