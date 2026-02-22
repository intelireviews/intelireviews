import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ChartComponent, SeriesCollectionDirective, SeriesDirective, Inject, Legend, Category, Tooltip, ColumnSeries, LineSeries, AxesDirective, AxisDirective } from '@syncfusion/ej2-react-charts';
import { GridComponent, ColumnsDirective, ColumnDirective, Inject as GridInject, Filter, Sort, Resize } from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const DOCUMENTS_URL = `${API_BASE_URL}/api/documents`;
const DOCUMENT_STATUS_URL = `${API_BASE_URL}/api/document-status`;

// Phase columns use Project Phase from revision metadata (same values as Create Revision dropdown)
const PHASE_COLUMNS = [
  { key: 'total', label: 'Total' },
  { key: 'In Design', label: 'In Design' },
  { key: 'In Construction', label: 'In Construction' },
  { key: 'In Installation', label: 'In Installation' },
  { key: 'Installed', label: 'Installed' }
];

// Fixed Pareto categories: always show all options (count 0 when none). Unspecified excluded.
const PARETO_PROJECT_PHASES = ['In Design', 'In Construction', 'In Installation', 'Installed'];
const PARETO_EFFECT_OPTIONS = ['Scrap and Replace', 'Modify', 'Use As-Is'];
const PARETO_REVISION_CAUSES = ['Internal', 'Customer', 'Vendor'];

// Render matrix cell: count only for "total" column; optionally count (pct%) for phase columns (pct = % of row total, 1 decimal)
function matrixCell(value, colKey, rowTotal, showPct = true) {
  const n = value ?? 0;
  if (colKey === 'total') return String(n);
  if (!showPct || rowTotal == null || rowTotal <= 0) return `${n}`;
  const pct = ((n / rowTotal) * 100).toFixed(1);
  return `${n} (${pct}%)`;
}

function DocumentRevisionKPIs({ projectId = 1 }) {
  const [documents, setDocuments] = useState([]);
  const [documentStatuses, setDocumentStatuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedTiles, setExpandedTiles] = useState({
    statusOverview: true,
    revisionMatrix: true,
    paretoCharts: true,
    inRevision: false,
    releaseTrends: false
  });
  const [volumeChartYear, setVolumeChartYear] = useState(() => new Date().getFullYear());
  const inRevisionGridRef = useRef(null);

  const toggleTile = (tileName) => {
    setExpandedTiles(prev => ({ ...prev, [tileName]: !prev[tileName] }));
  };

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const headers = await getAuthHeaders();
        const [docsRes, statusRes] = await Promise.all([
          fetch(projectId ? `${DOCUMENTS_URL}?projectId=${projectId}` : DOCUMENTS_URL, { headers }),
          fetch(DOCUMENT_STATUS_URL, { headers })
        ]);
        if (docsRes.ok) {
          const data = await docsRes.json();
          setDocuments(Array.isArray(data) ? data : []);
        }
        if (statusRes.ok) {
          const data = await statusRes.json();
          setDocumentStatuses(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('DocumentRevisionKPIs fetch error:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [projectId]);

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const headers = await getAuthHeaders();
        const url = projectId ? `${DOCUMENTS_URL}?projectId=${projectId}` : DOCUMENTS_URL;
        const res = await fetch(url, { headers });
        if (res.ok) {
          const data = await res.json();
          setDocuments(Array.isArray(data) ? data : []);
        }
      } catch (err) {}
    }, 30000);
    return () => clearInterval(interval);
  }, [projectId]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const filteredDocs = useMemo(() => documents.filter(d => d.ProjectId == null || d.ProjectId === projectId), [documents, projectId]);

  // ---- Document family: group by (ProjectId, DocNumber, DocTypeId, GroupId) ----
  const familyKey = (d) => `${d.ProjectId}|${d.DocNumber}|${d.DocTypeId || ''}|${d.GroupId ?? ''}`;
  const familiesMap = useMemo(() => {
    const map = new Map();
    filteredDocs.forEach(d => {
      const key = familyKey(d);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(d);
    });
    map.forEach(list => {
      list.sort((a, b) => (a.RevInternal || '').localeCompare(b.RevInternal || '', undefined, { numeric: true }));
    });
    return map;
  }, [filteredDocs]);

  const revisionCountByFamily = useMemo(() => {
    const countByKey = new Map();
    familiesMap.forEach((list, key) => {
      const revCount = Math.max(0, list.length - 1);
      countByKey.set(key, revCount);
    });
    return countByKey;
  }, [familiesMap]);

  // Released document families count (unique documents with at least one released version) — for Revisions by Phase card
  const releasedFamiliesCount = useMemo(() => {
    let count = 0;
    familiesMap.forEach((list) => {
      if (list.some(d => (d.DocumentStatus || '').toLowerCase() === 'released')) count++;
    });
    return count;
  }, [familiesMap]);

  // Total document families (all statuses) — for Documents & Revisions Summary "Total Documents"
  const totalFamiliesCount = useMemo(() => familiesMap.size, [familiesMap]);

  // All revision rows (any status) — for Documents & Revisions Summary "Total Revision Count"
  const allRevisionDocsCount = useMemo(() => filteredDocs.filter(d => d.OriginalDocumentId != null || (d.RevInternal || '').toUpperCase() !== 'A').length, [filteredDocs]);

  // Project Phase from revision metadata (same field as Create Revision dropdown)
  const phaseForDocument = (d) => (d.ProjectPhase && d.ProjectPhase.trim()) || 'Unspecified';

  // ---- Matrix: Total Released Documents, Total Revisions, 1/2/3/>4 Revisions per Project Phase ----
  const releasedDocs = useMemo(() => filteredDocs.filter(d => (d.DocumentStatus || '').toLowerCase() === 'released'), [filteredDocs]);
  const revisionDocs = useMemo(() => releasedDocs.filter(d => d.OriginalDocumentId != null || (d.RevInternal || '').toUpperCase() !== 'A'), [releasedDocs]);

  const matrixData = useMemo(() => {
    const phases = ['total', 'In Design', 'In Construction', 'In Installation', 'Installed'];
    const knownPhaseKeys = ['In Design', 'In Construction', 'In Installation', 'Installed'];
    const totalReleasedByPhase = {};
    const totalRevisionsByPhase = {};
    const rev1ByPhase = {};
    const rev2ByPhase = {};
    const rev3ByPhase = {};
    const rev4ByPhase = {};
    const rev4PlusByPhase = {};
    phases.forEach(p => {
      totalReleasedByPhase[p] = 0;
      totalRevisionsByPhase[p] = 0;
      rev1ByPhase[p] = 0;
      rev2ByPhase[p] = 0;
      rev3ByPhase[p] = 0;
      rev4ByPhase[p] = 0;
      rev4PlusByPhase[p] = 0;
    });

    releasedDocs.forEach(d => {
      const phase = phaseForDocument(d);
      const phaseKey = knownPhaseKeys.includes(phase) ? phase : null;
      totalReleasedByPhase.total++;
      if (phaseKey) totalReleasedByPhase[phaseKey]++;
    });

    revisionDocs.forEach(d => {
      const phase = phaseForDocument(d);
      const phaseKey = knownPhaseKeys.includes(phase) ? phase : null;
      totalRevisionsByPhase.total++;
      if (phaseKey) totalRevisionsByPhase[phaseKey]++;
    });

    familiesMap.forEach((list, key) => {
      const revCount = revisionCountByFamily.get(key) ?? 0;
      const latest = list[list.length - 1];
      const phase = phaseForDocument(latest);
      const phaseKey = knownPhaseKeys.includes(phase) ? phase : null;
      if (revCount === 1) {
        rev1ByPhase.total++;
        if (phaseKey) rev1ByPhase[phaseKey]++;
      } else if (revCount === 2) {
        rev2ByPhase.total++;
        if (phaseKey) rev2ByPhase[phaseKey]++;
      } else if (revCount === 3) {
        rev3ByPhase.total++;
        if (phaseKey) rev3ByPhase[phaseKey]++;
      } else if (revCount === 4) {
        rev4ByPhase.total++;
        if (phaseKey) rev4ByPhase[phaseKey]++;
      } else if (revCount > 4) {
        rev4PlusByPhase.total++;
        if (phaseKey) rev4PlusByPhase[phaseKey]++;
      }
    });

    // Total documents in this matrix = sum of documents in each revision bucket (so first row matches breakdown)
    const totalDocumentsByPhase = {};
    phases.forEach(p => {
      totalDocumentsByPhase[p] = rev1ByPhase[p] + rev2ByPhase[p] + rev3ByPhase[p] + rev4ByPhase[p] + rev4PlusByPhase[p];
    });

    return {
      totalReleasedByPhase,
      totalRevisionsByPhase,
      totalDocumentsByPhase,
      rev1ByPhase,
      rev2ByPhase,
      rev3ByPhase,
      rev4ByPhase,
      rev4PlusByPhase
    };
  }, [releasedDocs, revisionDocs, familiesMap, revisionCountByFamily]);

  const totalDocuments = filteredDocs.length;
  // Avoid green/yellow on this page: substitute with indigo or orange
  // Same card styles as Submittal KPIs: background, border, number color per status
  const statusCardStyle = (label, count) => {
    const key = (label || '').toLowerCase();
    // Total Documents keeps its own gray in JSX. Status cards: distinct colors so no 3 cards share the same look.
    const styles = {
      'in progress': { background: '#e3f2fd', border: '#bbdefb', color: '#2196f3' },
      'in revision': { background: '#fff5f5', border: '#ffcdd2', color: count > 0 ? '#f44336' : '#333' },
      'released': { background: '#f1f8e9', border: '#dcedc8', color: '#4caf50' },
      'obsolete': { background: '#ede7f6', border: '#d1c4e9', color: '#512da8' },
      'cancelled': { background: '#fff8e1', border: '#ffecb3', color: '#f57c00' }
    };
    return styles[key] || { background: '#f3e5f5', border: '#e1bee7', color: '#9c27b0' };
  };
  // Status counts from API document status names (no hardcoded status list)
  const statusCountsFromApi = useMemo(() => {
    const counts = {};
    filteredDocs.forEach(d => {
      const s = (d.DocumentStatus && d.DocumentStatus.trim()) || '';
      const key = s.toLowerCase();
      counts[key] = (counts[key] || 0) + 1;
    });
    return (documentStatuses || []).map(s => {
      const name = (s.StatusName && s.StatusName.trim()) || '';
      const key = name.toLowerCase();
      return { label: name, count: counts[key] || 0 };
    }).filter(s => s.label);
  }, [filteredDocs, documentStatuses]);
  const inRevisionCount = filteredDocs.filter(d => (d.DocumentStatus || '').toLowerCase() === 'in revision').length;
  const releasedCount = filteredDocs.filter(d => (d.DocumentStatus || '').toLowerCase() === 'released').length;

  // ---- In Revision list and aging ----
  const inRevisionList = useMemo(() => {
    const list = filteredDocs.filter(d => (d.DocumentStatus || '').toLowerCase() === 'in revision');
    return list.map(d => {
      const refDate = d.ModifiedDate || d.CreatedDate;
      const ref = refDate ? new Date(refDate) : null;
      const daysInRevision = ref ? Math.ceil((today - ref) / (1000 * 60 * 60 * 24)) : 0;
      return {
        ...d,
        daysInRevision: ref ? daysInRevision : '',
        refDateFormatted: ref ? ref.toLocaleDateString() : 'N/A'
      };
    });
  }, [filteredDocs, today]);

  const agingBuckets = useMemo(() => {
    const b = { '0-7 days': 0, '8-14 days': 0, '15-30 days': 0, '30+ days': 0 };
    inRevisionList.forEach(d => {
      const days = d.daysInRevision;
      if (days === '') return;
      if (days <= 7) b['0-7 days']++;
      else if (days <= 14) b['8-14 days']++;
      else if (days <= 30) b['15-30 days']++;
      else b['30+ days']++;
    });
    return [
      { range: '0-7 days', count: b['0-7 days'], color: '#2196f3' },
      { range: '8-14 days', count: b['8-14 days'], color: '#64b5f6' },
      { range: '15-30 days', count: b['15-30 days'], color: '#e65100' },
      { range: '30+ days', count: b['30+ days'], color: '#f44336' }
    ];
  }, [inRevisionList]);

  // ---- All revision documents (Rev B, C, … any status) for Pareto breakdowns ----
  const allRevisionDocs = useMemo(() => filteredDocs.filter(d => d.OriginalDocumentId != null || (d.RevInternal || '').toUpperCase() !== 'A'), [filteredDocs]);

  // ---- Pareto: Project Phase — fixed categories, Unspecified excluded, always show all options (0 when none) ----
  const projectPhaseParetoData = useMemo(() => {
    const counts = {};
    PARETO_PROJECT_PHASES.forEach(p => { counts[p] = 0; });
    allRevisionDocs.forEach(d => {
      const p = (d.ProjectPhase && d.ProjectPhase.trim()) || '';
      if (PARETO_PROJECT_PHASES.includes(p)) counts[p] = (counts[p] || 0) + 1;
    });
    const total = PARETO_PROJECT_PHASES.reduce((s, p) => s + (counts[p] || 0), 0);
    const entries = PARETO_PROJECT_PHASES.map(name => ({ name, count: counts[name] || 0 })).sort((a, b) => b.count - a.count);
    let cum = 0;
    return entries.map(({ name, count }) => {
      cum += count;
      const pctOfTotal = total > 0 ? Math.round((count / total) * 1000) / 10 : 0;
      return { name, count, cumulativePct: total > 0 ? Math.round((cum / total) * 100) : 0, pctOfTotal };
    });
  }, [allRevisionDocs]);

  // ---- Pareto: Effect Analysis — fixed options, always show all (0 when none) ----
  const effectAnalysisParetoData = useMemo(() => {
    const counts = {};
    PARETO_EFFECT_OPTIONS.forEach(o => { counts[o] = 0; });
    const effectFields = ['ItemsUnderConstruction', 'ItemsManufactured', 'ItemsDelivered'];
    const normalize = (v) => (v === 'Use As Is' ? 'Use As-Is' : v);
    allRevisionDocs.forEach(d => {
      effectFields.forEach(f => {
        const v = normalize((d[f] && d[f].trim()) || '');
        if (PARETO_EFFECT_OPTIONS.includes(v)) counts[v] = (counts[v] || 0) + 1;
      });
    });
    const total = PARETO_EFFECT_OPTIONS.reduce((s, o) => s + (counts[o] || 0), 0);
    const entries = PARETO_EFFECT_OPTIONS.map(name => ({ name, count: counts[name] || 0 })).sort((a, b) => b.count - a.count);
    let cum = 0;
    return entries.map(({ name, count }) => {
      cum += count;
      const pctOfTotal = total > 0 ? Math.round((count / total) * 1000) / 10 : 0;
      return { name, count, cumulativePct: total > 0 ? Math.round((cum / total) * 100) : 0, pctOfTotal };
    });
  }, [allRevisionDocs]);

  // ---- Pareto: Revision Cause — fixed causes, Unspecified excluded, always show all options (0 when none) ----
  const revisionCauseParetoData = useMemo(() => {
    const counts = {};
    PARETO_REVISION_CAUSES.forEach(c => { counts[c] = 0; });
    allRevisionDocs.forEach(d => {
      const c = (d.RevisionCause && d.RevisionCause.trim()) || '';
      if (PARETO_REVISION_CAUSES.includes(c)) counts[c] = (counts[c] || 0) + 1;
    });
    const total = PARETO_REVISION_CAUSES.reduce((s, c) => s + (counts[c] || 0), 0);
    const entries = PARETO_REVISION_CAUSES.map(name => ({ name, count: counts[name] || 0 })).sort((a, b) => b.count - a.count);
    let cum = 0;
    return entries.map(({ name, count }) => {
      cum += count;
      const pctOfTotal = total > 0 ? Math.round((count / total) * 1000) / 10 : 0;
      return { name, count, cumulativePct: total > 0 ? Math.round((cum / total) * 100) : 0, pctOfTotal };
    });
  }, [allRevisionDocs]);

  // ---- Monthly release volume: count by DateReleased only (not by document status) ----
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyReleaseData = useMemo(() => {
    const year = volumeChartYear;
    let cum = 0;
    return monthNames.map((month, i) => {
      const start = new Date(year, i, 1);
      const end = new Date(year, i + 1, 0);
      end.setHours(23, 59, 59, 999);
      const count = filteredDocs.filter(d => {
        const dte = d.DateReleased ? new Date(d.DateReleased) : null;
        return dte && dte >= start && dte <= end;
      }).length;
      cum += count;
      return { month, count, cumulative: cum };
    });
  }, [filteredDocs, volumeChartYear]);

  // Y-axis scale for Monthly Releases chart: always show 5 numbers (0 + 4 steps), adjusted to data
  const releaseChartYAxis = useMemo(() => {
    const dataMax = monthlyReleaseData.length
      ? Math.max(...monthlyReleaseData.flatMap(d => [d.count, d.cumulative]))
      : 0;
    if (dataMax <= 0) return { maximum: 5, interval: 1 };
    const pad = Math.max(1, Math.ceil(dataMax * 0.1));
    const range = dataMax + pad;
    const rawInterval = range / 4;
    const magnitude = rawInterval <= 0 ? 1 : Math.pow(10, Math.floor(Math.log10(rawInterval)));
    const norm = magnitude > 0 ? rawInterval / magnitude : rawInterval;
    const steps = [1, 2, 2.5, 5, 10];
    const step = steps.find(s => s >= norm) || 10;
    const interval = Math.max(1, magnitude * step);
    const maximum = interval * 4;
    return { maximum, interval };
  }, [monthlyReleaseData]);

  const tileHeaderStyle = (isExpanded) => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 15px',
    background: isExpanded ? '#f0f0f0' : '#fff',
    border: '1px solid #ddd',
    borderRadius: isExpanded ? '4px 4px 0 0' : '4px',
    cursor: 'pointer',
    transition: 'background 0.2s',
    userSelect: 'none'
  });

  const tileContentStyle = {
    padding: '15px',
    background: '#fff',
    border: '1px solid #ddd',
    borderTop: 'none',
    overflowX: 'auto',
    borderRadius: '0 0 4px 4px'
  };

  const exportInRevisionToExcel = () => {
    const headers = ['Doc Number', 'Rev', 'Doc Title', 'Document Type', 'Group', 'Date Revised', 'Days in Revision'];
    const rows = inRevisionList.map(d => [
      d.DocNumber || '',
      d.RevInternal || '',
      (d.DocTitle || '').substring(0, 80),
      d.DocTypeDescription || d.DocTypeId || '',
      d.GroupNumber || d.GroupId || '',
      d.refDateFormatted,
      d.daysInRevision !== '' ? String(d.daysInRevision) : ''
    ]);
    const csv = [headers, ...rows].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Documents_In_Revision_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyInRevisionToClipboard = () => {
    const headers = ['Doc Number', 'Rev', 'Doc Title', 'Document Type', 'Group', 'Date Revised', 'Days in Revision'];
    const rows = inRevisionList.map(d => [
      d.DocNumber || '',
      d.RevInternal || '',
      (d.DocTitle || '').substring(0, 80),
      d.DocTypeDescription || d.DocTypeId || '',
      d.GroupNumber || d.GroupId || '',
      d.refDateFormatted,
      d.daysInRevision !== '' ? String(d.daysInRevision) : ''
    ]);
    const tsv = [headers, ...rows].map(row => row.join('\t')).join('\n');
    navigator.clipboard.writeText(tsv).then(() => alert('Copied to clipboard! You can paste into Excel.')).catch(() => alert('Failed to copy.'));
  };

  const openDocumentUrl = (id) => `${window.location.origin}${window.location.pathname}?docId=${id}`;

  const paretoTooltipRender = (args) => {
    const p = args.point || {};
    const name = p.x ?? p.name ?? '';
    const value = p.y ?? p.count ?? 0;
    const series = args.series || {};
    const seriesName = series.name || '';
    const dataSource = series.dataSource || [];
    const item = dataSource.find((d) => (d.name || '') === name);
    const pctOfTotal = item && item.pctOfTotal != null ? item.pctOfTotal : '';
    if (seriesName === 'Count') {
      args.text = pctOfTotal !== '' ? `${name}: ${value} (${pctOfTotal}% of total)` : `${name}: ${value}`;
    } else if (seriesName === 'Cumulative %') {
      args.text = `${name}: ${value}% (cumulative)`;
    }
  };

  if (loading) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading Document Revision KPIs...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="control-pane" style={{ height: '100%', overflow: 'auto' }}>
      <div className="control-section" style={{ padding: '20px', minWidth: '600px' }}>

        {/* Filter bar - same style as other KPIs */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '6px 12px', backgroundColor: '#f8f9fa', borderBottom: '1px solid #e0e0e0', fontSize: '13px', color: '#555', marginBottom: '15px', borderRadius: '4px', flexWrap: 'wrap' }}>
          <div style={{ fontSize: '12px', color: '#888' }}>
            {familiesMap.size} unique document{familiesMap.size !== 1 ? 's' : ''}
          </div>
          <div style={{ fontSize: '12px', color: '#555' }}>
            Total of {totalDocuments} including revisions
          </div>
        </div>

        {/* Status Overview */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.statusOverview)} onClick={() => toggleTile('statusOverview')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Document Status Overview</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({totalDocuments} Total)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.statusOverview ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.statusOverview && (
            <div style={tileContentStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '15px', marginBottom: '25px' }}>
                <div style={{ padding: '15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#333' }}>{familiesMap.size}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Unique Documents</div>
                </div>
                <div style={{ padding: '15px', background: '#e3f2fd', borderRadius: '6px', border: '1px solid #90caf9', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#1565c0' }}>{totalDocuments}</div>
                  <div style={{ fontSize: '13px', color: '#0d47a1', marginTop: '4px' }}>Total (including revisions)</div>
                </div>
                {statusCountsFromApi.map(({ label, count }) => {
                  const { background, border, color } = statusCardStyle(label, count);
                  return (
                    <div key={label} style={{ padding: '15px', background, borderRadius: '6px', border: `1px solid ${border}`, textAlign: 'center' }}>
                      <div style={{ fontSize: '28px', fontWeight: '700', color }}>{count}</div>
                      <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>{label}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Revisions Overview: full revision matrix + Revisions by Project Phase */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.revisionMatrix)} onClick={() => toggleTile('revisionMatrix')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Revisions Overview</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.revisionMatrix ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.revisionMatrix && (
            <div style={tileContentStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px', alignItems: 'stretch' }}>
                {/* Left card: total documents + total revisions + counts by revision bucket */}
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa', display: 'flex', flexDirection: 'column', minHeight: 0, overflowX: 'auto' }}>
                  <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Documents &amp; Revisions Summary</h4>
                  <table style={{ width: '100%', minWidth: '240px', borderCollapse: 'collapse', fontSize: '13px', border: '1px solid #e0e0e0', borderRadius: '6px', overflow: 'hidden' }}>
                    <thead>
                      <tr>
                        <th style={{ padding: '8px 10px', textAlign: 'left', background: '#f8f9fa', fontWeight: '700', fontSize: '13px', color: '#495057', borderBottom: '1px solid #dee2e6' }}>Category</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center', background: '#f8f9fa', fontWeight: '700', fontSize: '13px', color: '#495057', borderBottom: '1px solid #dee2e6' }}>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { label: 'Total Documents', value: totalFamiliesCount },
                        { label: 'Total Revision Count', value: allRevisionDocsCount },
                        { label: '1 Revision', value: matrixData.rev1ByPhase.total },
                        { label: '2 Revisions', value: matrixData.rev2ByPhase.total },
                        { label: '3 Revisions', value: matrixData.rev3ByPhase.total },
                        { label: '4 Revisions', value: matrixData.rev4ByPhase.total },
                        { label: '> 4 Revisions', value: matrixData.rev4PlusByPhase.total }
                      ].map((row, rowIndex) => {
                        const isEven = rowIndex % 2 === 0;
                        const rowBg = isEven ? '#fafafa' : '#fff';
                        return (
                          <tr key={row.label} style={{ background: rowBg }}>
                            <td style={{ padding: '8px 10px', borderBottom: '1px solid #eee', fontSize: '13px', fontWeight: '500', color: '#495057' }}>{row.label}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'center', borderBottom: '1px solid #eee', fontSize: '13px', color: '#495057' }}>{row.value ?? 0}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {/* Right card: Documents by revision count (e.g. "X documents had more than 2 revisions") */}
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                  <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Documents by Revision Count</h4>
                  {(() => {
                    const buckets = [
                      { label: '1 revision', count: matrixData.rev1ByPhase.total },
                      { label: '2 revisions', count: matrixData.rev2ByPhase.total },
                      { label: '3 revisions', count: matrixData.rev3ByPhase.total },
                      { label: '4 revisions', count: matrixData.rev4ByPhase.total },
                      { label: '> 4 revisions', count: matrixData.rev4PlusByPhase.total }
                    ];
                    const maxCount = Math.max(1, ...buckets.map(b => b.count));
                    const hasAny = buckets.some(b => b.count > 0);
                    return hasAny ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                        {buckets.map(({ label, count }) => {
                          const pct = maxCount > 0 ? Math.round((count / maxCount) * 100) : 0;
                          return (
                            <div key={label}>
                              <div style={{ fontSize: '13px', fontWeight: '600', color: '#333', marginBottom: '6px' }}>
                                {count} document{count !== 1 ? 's' : ''} had {label}
                              </div>
                              <div style={{ height: '20px', background: '#e9ecef', borderRadius: '4px', overflow: 'hidden', display: 'flex', alignItems: 'center', position: 'relative' }}>
                                <div style={{ width: `${pct}%`, height: '100%', background: '#1976d2', transition: 'width 0.3s ease', minWidth: count > 0 ? '2px' : 0 }} />
                                {count > 0 && pct > 20 && (
                                  <span style={{ position: 'absolute', left: `${pct / 2}%`, transform: 'translateX(-50%)', fontSize: '11px', fontWeight: '600', color: '#fff', textShadow: '0 1px 1px rgba(0,0,0,0.3)' }}>{count}</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div style={{ textAlign: 'center', padding: '24px', color: '#999' }}>No documents with revisions yet</div>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Pareto charts */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.paretoCharts)} onClick={() => toggleTile('paretoCharts')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Revision Analysis (Pareto)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.paretoCharts ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.paretoCharts && (
            <div style={tileContentStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
                {projectPhaseParetoData.length > 0 && (
                  <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                    <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Project Phase (Pareto)</h4>
                    <ChartComponent primaryXAxis={{ valueType: 'Category', labelIntersectAction: 'Rotate45' }} primaryYAxis={{ minimum: 0, title: 'Count' }} chartArea={{ border: { width: 0 } }} legendSettings={{ visible: true, position: 'Bottom' }} tooltip={{ enable: true }} tooltipRender={paretoTooltipRender} height="280px">
                      <AxesDirective>
                        <AxisDirective name="cumulativePct" opposedPosition={true} minimum={0} maximum={100} interval={20} title="Cumulative %" labelFormat="{value}%" majorGridLines={{ width: 0 }} stripLines={[{ start: 80, end: 80, color: 'rgba(198,40,40,0.3)', isSegmented: true, segmentStart: 0, segmentEnd: 1 }]} />
                      </AxesDirective>
                      <Inject services={[ColumnSeries, LineSeries, Category, Legend, Tooltip]} />
                      <SeriesCollectionDirective>
                        <SeriesDirective dataSource={projectPhaseParetoData} xName="name" yName="count" type="Column" name="Count" fill="#1976d2" />
                        <SeriesDirective dataSource={projectPhaseParetoData} xName="name" yName="cumulativePct" type="Line" yAxisName="cumulativePct" name="Cumulative %" width={2} fill="#c62828" marker={{ visible: true, width: 8, height: 8 }} />
                      </SeriesCollectionDirective>
                    </ChartComponent>
                  </div>
                )}
                {effectAnalysisParetoData.length > 0 && (
                  <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                    <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Effect Analysis (Pareto)</h4>
                    <ChartComponent primaryXAxis={{ valueType: 'Category', labelIntersectAction: 'Rotate45' }} primaryYAxis={{ minimum: 0, title: 'Count' }} chartArea={{ border: { width: 0 } }} legendSettings={{ visible: true, position: 'Bottom' }} tooltip={{ enable: true }} tooltipRender={paretoTooltipRender} height="280px">
                      <AxesDirective>
                        <AxisDirective name="cumulativePct" opposedPosition={true} minimum={0} maximum={100} interval={20} title="Cumulative %" labelFormat="{value}%" majorGridLines={{ width: 0 }} stripLines={[{ start: 80, end: 80, color: 'rgba(198,40,40,0.3)', isSegmented: true, segmentStart: 0, segmentEnd: 1 }]} />
                      </AxesDirective>
                      <Inject services={[ColumnSeries, LineSeries, Category, Legend, Tooltip]} />
                      <SeriesCollectionDirective>
                        <SeriesDirective dataSource={effectAnalysisParetoData} xName="name" yName="count" type="Column" name="Count" fill="#1976d2" />
                        <SeriesDirective dataSource={effectAnalysisParetoData} xName="name" yName="cumulativePct" type="Line" yAxisName="cumulativePct" name="Cumulative %" width={2} fill="#c62828" marker={{ visible: true, width: 8, height: 8 }} />
                      </SeriesCollectionDirective>
                    </ChartComponent>
                  </div>
                )}
                {revisionCauseParetoData.length > 0 && (
                  <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                    <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Revision Cause (Pareto)</h4>
                    <ChartComponent primaryXAxis={{ valueType: 'Category', labelIntersectAction: 'Rotate45' }} primaryYAxis={{ minimum: 0, title: 'Count' }} chartArea={{ border: { width: 0 } }} legendSettings={{ visible: true, position: 'Bottom' }} tooltip={{ enable: true }} tooltipRender={paretoTooltipRender} height="280px">
                      <AxesDirective>
                        <AxisDirective name="cumulativePct" opposedPosition={true} minimum={0} maximum={100} interval={20} title="Cumulative %" labelFormat="{value}%" majorGridLines={{ width: 0 }} stripLines={[{ start: 80, end: 80, color: 'rgba(198,40,40,0.3)', isSegmented: true, segmentStart: 0, segmentEnd: 1 }]} />
                      </AxesDirective>
                      <Inject services={[ColumnSeries, LineSeries, Category, Legend, Tooltip]} />
                      <SeriesCollectionDirective>
                        <SeriesDirective dataSource={revisionCauseParetoData} xName="name" yName="count" type="Column" name="Count" fill="#1976d2" />
                        <SeriesDirective dataSource={revisionCauseParetoData} xName="name" yName="cumulativePct" type="Line" yAxisName="cumulativePct" name="Cumulative %" width={2} fill="#c62828" marker={{ visible: true, width: 8, height: 8 }} />
                      </SeriesCollectionDirective>
                    </ChartComponent>
                  </div>
                )}
                {projectPhaseParetoData.length === 0 && effectAnalysisParetoData.length === 0 && revisionCauseParetoData.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '30px', color: '#999' }}>No released revisions yet. Pareto charts (Project Phase, Effect Analysis, Revision Cause) will appear when revision data is available.</div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* In Revision list */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.inRevision)} onClick={() => toggleTile('inRevision')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Documents In Revision</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({inRevisionList.length} documents)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.inRevision ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.inRevision && (
            <div style={tileContentStyle}>
              {inRevisionList.length > 0 ? (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px', marginBottom: '20px' }}>
                    {agingBuckets.map(b => (
                      <div key={b.range} style={{ padding: '12px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '6px' }}>
                        <div style={{ fontSize: '20px', fontWeight: '700', color: b.color }}>{b.count}</div>
                        <div style={{ fontSize: '12px', color: '#666' }}>{b.range}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '10px' }}>
                    <button onClick={exportInRevisionToExcel} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }} onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')} onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg> Excel
                    </button>
                    <button onClick={copyInRevisionToClipboard} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }} onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')} onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg> Copy
                    </button>
                  </div>
                  <GridComponent ref={inRevisionGridRef} dataSource={inRevisionList} allowFiltering allowSorting allowResizing filterSettings={{ type: 'Excel' }} height="auto">
                    <ColumnsDirective>
                      <ColumnDirective headerText="" width="40" template={props => (
                        <button onClick={() => window.open(openDocumentUrl(props.Id), '_blank')} title="Open document" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: '#666' }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
                        </button>
                      )} />
                      <ColumnDirective field="DocNumber" headerText="Doc Number" width="110" />
                      <ColumnDirective field="RevInternal" headerText="Rev" width="60" />
                      <ColumnDirective field="DocTitle" headerText="Doc Title" width="250" clipMode="EllipsisWithTooltip" />
                      <ColumnDirective field="DocTypeDescription" headerText="Document Type" width="120" />
                      <ColumnDirective field="GroupNumber" headerText="Group" width="100" />
                      <ColumnDirective field="refDateFormatted" headerText="Date Revised" width="110" />
                      <ColumnDirective field="daysInRevision" headerText="Days in Revision" width="110" />
                    </ColumnsDirective>
                    <GridInject services={[Filter, Sort, Resize]} />
                  </GridComponent>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px', color: '#2196f3', fontWeight: '500' }}>No documents currently in revision.</div>
              )}
            </div>
          )}
        </div>

        {/* Release volume trends */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.releaseTrends)} onClick={() => toggleTile('releaseTrends')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Release Volume &amp; Trends</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({releasedCount} Released)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.releaseTrends ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.releaseTrends && (
            <div style={tileContentStyle}>
              <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
                  <h4 style={{ margin: 0, fontSize: '14px', color: '#495057' }}>Monthly Releases &amp; Cumulative</h4>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button type="button" onClick={() => setVolumeChartYear(y => y - 1)} style={{ padding: '4px 10px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}>◀ Prev</button>
                    <span style={{ fontSize: '14px', fontWeight: '600', color: '#333', minWidth: '60px', textAlign: 'center' }}>{volumeChartYear}</span>
                    <button type="button" onClick={() => setVolumeChartYear(y => y + 1)} style={{ padding: '4px 10px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}>Next ▶</button>
                  </div>
                </div>
                <ChartComponent id="releaseVolumeChart" primaryXAxis={{ valueType: 'Category', title: 'Month' }} primaryYAxis={{ minimum: 0, maximum: releaseChartYAxis.maximum, interval: releaseChartYAxis.interval, title: 'Count' }} legendSettings={{ visible: true, position: 'Top' }} tooltip={{ enable: true }} height="320px">
                  <Inject services={[ColumnSeries, LineSeries, Category, Legend, Tooltip]} />
                  <SeriesCollectionDirective>
                    <SeriesDirective dataSource={monthlyReleaseData} xName="month" yName="count" type="Column" name="Released (monthly)" fill="#1976d2" />
                    <SeriesDirective dataSource={monthlyReleaseData} xName="month" yName="cumulative" type="Line" name="Cumulative released" width={2} fill="#2e7d32" />
                  </SeriesCollectionDirective>
                </ChartComponent>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

export default DocumentRevisionKPIs;
