import React, { useState, useEffect, useCallback } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import './SystemMonitor.css';

const AUTO_REFRESH_INTERVAL = 60000;

function SystemMonitor() {
  const [health, setHealth] = useState(null);
  const [monitorData, setMonitorData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [expandedSections, setExpandedSections] = useState({
    overview: true,
    apiHealth: true,
    monitors: true,
    betterstack: true,
  });

  const toggleSection = (section) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const fetchHealth = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/health`);
      if (res.ok) return await res.json();
      return { status: 'error', db: 'unknown' };
    } catch {
      return { status: 'unreachable', db: 'unknown' };
    }
  }, []);

  const fetchMonitorData = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_BASE_URL}/api/monitoring/status`, { headers });
      if (res.ok) return await res.json();
      return null;
    } catch {
      return null;
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, m] = await Promise.all([fetchHealth(), fetchMonitorData()]);
      setHealth(h);
      setMonitorData(m);
      setLastRefresh(new Date());
    } catch (err) {
      setError('Failed to fetch monitoring data.');
    } finally {
      setLoading(false);
    }
  }, [fetchHealth, fetchMonitorData]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(refresh, AUTO_REFRESH_INTERVAL);
    return () => clearInterval(id);
  }, [autoRefresh, refresh]);

  const getStatusColor = (status) => {
    if (!status) return '#6c757d';
    const s = status.toLowerCase();
    if (s === 'ok' || s === 'up' || s === 'active' || s === 'operational') return '#28a745';
    if (s === 'degraded' || s === 'slow' || s === 'timeout' || s === 'warning') return '#ffc107';
    return '#dc3545';
  };

  const getStatusLabel = (status) => {
    if (!status) return 'Unknown';
    const s = status.toLowerCase();
    if (s === 'ok' || s === 'up' || s === 'active' || s === 'operational') return 'Operational';
    if (s === 'degraded' || s === 'slow' || s === 'timeout') return 'Degraded';
    if (s === 'unreachable') return 'Unreachable';
    return status.charAt(0).toUpperCase() + status.slice(1);
  };

  const overallStatus = health
    ? health.status === 'ok' && health.db === 'ok'
      ? 'operational'
      : health.status === 'unreachable'
        ? 'down'
        : 'degraded'
    : 'unknown';

  const overallLabel = {
    operational: 'All Systems Operational',
    degraded: 'Partial System Degradation',
    down: 'System Unreachable',
    unknown: 'Checking Status...',
  }[overallStatus];

  const overallColor = {
    operational: '#28a745',
    degraded: '#ffc107',
    down: '#dc3545',
    unknown: '#6c757d',
  }[overallStatus];

  const uptimePercent = monitorData?.uptime ?? null;
  const responseTime = monitorData?.avgResponseTime ?? null;
  const monitors = monitorData?.monitors ?? [];

  return (
    <div className="sysmon">
      {/* Overall Status Banner */}
      <div className="sysmon-banner" style={{ borderLeftColor: overallColor }}>
        <div className="sysmon-banner-dot" style={{ background: overallColor }} />
        <div className="sysmon-banner-text">
          <span className="sysmon-banner-label">{overallLabel}</span>
          {lastRefresh && (
            <span className="sysmon-banner-time">
              Last checked: {lastRefresh.toLocaleTimeString()}
            </span>
          )}
        </div>
        <div className="sysmon-banner-actions">
          <label className="sysmon-auto-refresh">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            Auto-refresh
          </label>
          <button className="sysmon-refresh-btn" onClick={refresh} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh Now'}
          </button>
        </div>
      </div>

      {error && <div className="sysmon-error">{error}</div>}

      {/* Summary Cards */}
      <div className="sysmon-cards">
        <div className="sysmon-card">
          <div className="sysmon-card-icon" style={{ background: getStatusColor(health?.status) }}>
            <span className="e-icons e-check" style={{ color: '#fff', fontSize: '18px' }} />
          </div>
          <div className="sysmon-card-body">
            <span className="sysmon-card-title">API Server</span>
            <span className="sysmon-card-value" style={{ color: getStatusColor(health?.status) }}>
              {getStatusLabel(health?.status)}
            </span>
          </div>
        </div>
        <div className="sysmon-card">
          <div className="sysmon-card-icon" style={{ background: getStatusColor(health?.db) }}>
            <span className="e-icons e-table" style={{ color: '#fff', fontSize: '18px' }} />
          </div>
          <div className="sysmon-card-body">
            <span className="sysmon-card-title">Database</span>
            <span className="sysmon-card-value" style={{ color: getStatusColor(health?.db) }}>
              {getStatusLabel(health?.db)}
            </span>
          </div>
        </div>
        <div className="sysmon-card">
          <div className="sysmon-card-icon" style={{ background: '#667eea' }}>
            <span className="e-icons e-clock" style={{ color: '#fff', fontSize: '18px' }} />
          </div>
          <div className="sysmon-card-body">
            <span className="sysmon-card-title">Uptime</span>
            <span className="sysmon-card-value">
              {uptimePercent != null ? `${uptimePercent}%` : 'N/A'}
            </span>
          </div>
        </div>
        <div className="sysmon-card">
          <div className="sysmon-card-icon" style={{ background: '#667eea' }}>
            <span className="e-icons e-play" style={{ color: '#fff', fontSize: '18px' }} />
          </div>
          <div className="sysmon-card-body">
            <span className="sysmon-card-title">Avg Response</span>
            <span className="sysmon-card-value">
              {responseTime != null ? `${responseTime}ms` : 'N/A'}
            </span>
          </div>
        </div>
      </div>

      {/* API Health Details */}
      <div className="sysmon-section">
        <button className="sysmon-section-header" onClick={() => toggleSection('apiHealth')}>
          <span className={`e-icons ${expandedSections.apiHealth ? 'e-chevron-down' : 'e-chevron-right'} sysmon-section-arrow`} />
          <span className="sysmon-section-title">API Health Details</span>
        </button>
        {expandedSections.apiHealth && (
          <div className="sysmon-section-body">
            {health ? (
              <div className="sysmon-health-grid">
                <HealthRow label="API Status" value={health.status} />
                <HealthRow label="Database" value={health.db} />
                <HealthRow label="Licensing Enforced" value={health.licensingEnforced ? 'Yes' : 'No'} neutral />
                <HealthRow label="Graph Configured" value={health.graphConfigured ? 'Yes' : 'No'} neutral />
                {health.timestamp && (
                  <HealthRow label="Server Time" value={new Date(health.timestamp).toLocaleString()} neutral />
                )}
                {health.tables && health.tables.length > 0 && (
                  <HealthRow label="Key Tables" value={health.tables.join(', ')} neutral />
                )}
              </div>
            ) : (
              <p className="sysmon-muted">Health data not available.</p>
            )}
          </div>
        )}
      </div>

      {/* Better Stack Monitors */}
      {monitors.length > 0 && (
        <div className="sysmon-section">
          <button className="sysmon-section-header" onClick={() => toggleSection('monitors')}>
            <span className={`e-icons ${expandedSections.monitors ? 'e-chevron-down' : 'e-chevron-right'} sysmon-section-arrow`} />
            <span className="sysmon-section-title">Uptime Monitors</span>
            <span className="sysmon-section-badge">{monitors.length}</span>
          </button>
          {expandedSections.monitors && (
            <div className="sysmon-section-body">
              <div className="sysmon-monitors-list">
                {monitors.map((m, i) => (
                  <div key={m.id || i} className="sysmon-monitor-row">
                    <div className="sysmon-monitor-dot" style={{ background: getStatusColor(m.status) }} />
                    <div className="sysmon-monitor-info">
                      <span className="sysmon-monitor-name">{m.name || m.url}</span>
                      {m.url && <span className="sysmon-monitor-url">{m.url}</span>}
                    </div>
                    <div className="sysmon-monitor-stats">
                      {m.uptime != null && (
                        <span className="sysmon-monitor-uptime">{m.uptime}%</span>
                      )}
                      {m.responseTime != null && (
                        <span className="sysmon-monitor-rt">{m.responseTime}ms</span>
                      )}
                    </div>
                    <span
                      className="sysmon-monitor-status"
                      style={{ color: getStatusColor(m.status) }}
                    >
                      {getStatusLabel(m.status)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Better Stack Status Page Embed */}
      <div className="sysmon-section">
        <button className="sysmon-section-header" onClick={() => toggleSection('betterstack')}>
          <span className={`e-icons ${expandedSections.betterstack ? 'e-chevron-down' : 'e-chevron-right'} sysmon-section-arrow`} />
          <span className="sysmon-section-title">Better Stack Status Page</span>
        </button>
        {expandedSections.betterstack && (
          <div className="sysmon-section-body">
            <div className="sysmon-betterstack-info">
              <p>
                External uptime monitoring is powered by{' '}
                <a href="https://betterstack.com" target="_blank" rel="noopener noreferrer">
                  Better Stack
                </a>
                . Configure your monitors in the Better Stack dashboard and add your status page
                URL and API token to the server environment variables.
              </p>
              <div className="sysmon-env-hint">
                <strong>Required environment variables:</strong>
                <code>BETTERSTACK_API_TOKEN</code> &mdash; Your Better Stack API token
                <br />
                <code>BETTERSTACK_STATUS_PAGE_URL</code> &mdash; Your public status page URL
                (e.g. <em>https://status.yourdomain.com</em>)
              </div>
              {monitorData?.statusPageUrl ? (
                <a
                  href={monitorData.statusPageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sysmon-statuspage-link"
                >
                  View Full Status Page &rarr;
                </a>
              ) : (
                <p className="sysmon-muted">
                  No status page URL configured. Set <code>BETTERSTACK_STATUS_PAGE_URL</code> in
                  your server environment.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function HealthRow({ label, value, neutral }) {
  const color = neutral
    ? '#333'
    : value === 'ok' || value === 'true' || value === 'Yes'
      ? '#28a745'
      : value === 'timeout' || value === 'degraded'
        ? '#ffc107'
        : value === 'error' || value === 'unreachable'
          ? '#dc3545'
          : '#333';

  return (
    <div className="sysmon-health-row">
      <span className="sysmon-health-label">{label}</span>
      <span className="sysmon-health-value" style={{ color }}>
        {value ?? 'N/A'}
      </span>
    </div>
  );
}

export default SystemMonitor;
