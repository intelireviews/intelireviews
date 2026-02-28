import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ChartComponent, SeriesCollectionDirective, SeriesDirective, Inject, Legend, Category, Tooltip, ColumnSeries, LineSeries } from '@syncfusion/ej2-react-charts';
import { AccumulationChartComponent, AccumulationSeriesCollectionDirective, AccumulationSeriesDirective, Inject as AccInject, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel, PieSeries } from '@syncfusion/ej2-react-charts';
import { GridComponent, ColumnsDirective, ColumnDirective, Inject as GridInject, Filter, Sort, Resize } from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const ECRS_URL = `${API_BASE_URL}/api/ecrs`;
const ECR_STATUS_URL = `${API_BASE_URL}/api/ecr-status`;

const CHANGE_TYPE_OPTIONS = ['Material', 'Tolerance', 'Manufacturing Method', 'Installation Method'];
const REQUESTER_TYPE_OPTIONS = ['Internal', 'Vendor', 'Customer'];
const ECR_STATUS_OPTIONS = ['Draft', 'Pending Response', 'Approved', 'Rejected'];

const CHART_COLOR_PALETTE = ['#1976d2', '#388e3c', '#f57c00', '#7b1fa2', '#c62828', '#00838f', '#558b2f', '#5e35b1'];

function ECRKPIs({ projectId = 1, onOpenEcr }) {
  const [ecrs, setEcrs] = useState([]);
  const [ecrStatuses, setEcrStatuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedTiles, setExpandedTiles] = useState({
    statusOverview: true,
    charts: true,
    volumeTrends: false,
    responsePerformance: true,
    pendingResponse: false,
    asBuiltRequired: false,
    resubmittalRequired: false
  });
  const [volumeChartYear, setVolumeChartYear] = useState(() => new Date().getFullYear());
  const [showOverdueList, setShowOverdueList] = useState(false);

  const toggleTile = (tileName) => {
    setExpandedTiles(prev => ({ ...prev, [tileName]: !prev[tileName] }));
  };

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const headers = await getAuthHeaders();
        const url = projectId ? `${ECRS_URL}?projectId=${projectId}` : ECRS_URL;
        const results = await Promise.all([
          fetch(url, { headers }),
          fetch(ECR_STATUS_URL, { headers })
        ]);
        if (results[0].ok) {
          const data = await results[0].json();
          setEcrs(Array.isArray(data) ? data : []);
        }
        if (results[1].ok) {
          const data = await results[1].json();
          setEcrStatuses(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('ECRKPIs fetch error:', err);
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
        const url = projectId ? `${ECRS_URL}?projectId=${projectId}` : ECRS_URL;
        const res = await fetch(url, { headers });
        if (res.ok) {
          const data = await res.json();
          setEcrs(Array.isArray(data) ? data : []);
        }
      } catch (err) {}
    }, 30000);
    return () => clearInterval(interval);
  }, [projectId]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const filteredEcrs = useMemo(() => ecrs.filter(e => e.ProjectId == null || e.ProjectId === projectId), [ecrs, projectId]);
  const totalEcrs = filteredEcrs.length;

  const statusCardStyle = (label) => {
    const key = (label || '').toLowerCase();
    const styles = {
      draft: { background: '#f5f5f5', border: '#e0e0e0', color: '#616161' },
      'pending response': { background: '#e3f2fd', border: '#bbdefb', color: '#1976d2' },
      approved: { background: '#e8f5e9', border: '#c8e6c9', color: '#388e3c' },
      rejected: { background: '#ffebee', border: '#ffcdd2', color: '#d32f2f' }
    };
    return styles[key] || { background: '#fafafa', border: '#e9ecef', color: '#495057' };
  };

  const statusCountsFromApi = useMemo(() => {
    const counts = {};
    filteredEcrs.forEach(e => {
      const s = (e.Status && e.Status.trim()) || '';
      const key = s.toLowerCase();
      counts[key] = (counts[key] || 0) + 1;
    });
    const statusList = ecrStatuses.length > 0
      ? ecrStatuses.map(s => (s.StatusName && s.StatusName.trim()) || '').filter(Boolean)
      : ECR_STATUS_OPTIONS;
    const unique = [...new Set(statusList)];
    return unique.map(name => {
      const key = name.toLowerCase();
      return { label: name, count: counts[key] || 0 };
    });
  }, [filteredEcrs, ecrStatuses]);

  const changeTypeData = useMemo(() => {
    const counts = {};
    CHANGE_TYPE_OPTIONS.forEach(c => { counts[c] = 0; });
    filteredEcrs.forEach(e => {
      const c = (e.ChangeType && e.ChangeType.trim()) || '';
      if (CHANGE_TYPE_OPTIONS.includes(c)) counts[c]++;
    });
    return CHANGE_TYPE_OPTIONS.map(name => ({
      type: name,
      count: counts[name] || 0,
      color: CHART_COLOR_PALETTE[CHANGE_TYPE_OPTIONS.indexOf(name) % CHART_COLOR_PALETTE.length]
    })).filter(d => d.count > 0);
  }, [filteredEcrs]);

  const requesterTypeData = useMemo(() => {
    const counts = {};
    REQUESTER_TYPE_OPTIONS.forEach(r => { counts[r] = 0; });
    filteredEcrs.forEach(e => {
      const r = (e.RequesterType && e.RequesterType.trim()) || '';
      if (REQUESTER_TYPE_OPTIONS.includes(r)) counts[r]++;
    });
    return REQUESTER_TYPE_OPTIONS.map(name => ({
      type: name,
      count: counts[name] || 0,
      color: CHART_COLOR_PALETTE[REQUESTER_TYPE_OPTIONS.indexOf(name) % CHART_COLOR_PALETTE.length]
    })).filter(d => d.count > 0);
  }, [filteredEcrs]);

  const pendingResponseList = useMemo(() => {
    const list = filteredEcrs.filter(e => (e.Status || '').toLowerCase() === 'pending response');
    return list.map(e => {
      const dueRaw = e.DueDate;
      const due = dueRaw ? new Date(dueRaw) : null;
      if (due) due.setHours(0, 0, 0, 0);
      let daysOverdue = '';
      if (due && due.getTime() < today.getTime()) {
        daysOverdue = String(Math.ceil((today - due) / (1000 * 60 * 60 * 24)));
      }
      return {
        ...e,
        dueFormatted: due ? due.toLocaleDateString() : 'N/A',
        daysOverdue,
        requestDateFormatted: e.RequestDate ? new Date(e.RequestDate).toLocaleDateString() : 'N/A'
      };
    });
  }, [filteredEcrs, today]);

  const agingBuckets = useMemo(() => {
    const b = { '0-2 days': 0, '3-14 days': 0, '15-30 days': 0, '30+ days': 0 };
    pendingResponseList.forEach(e => {
      const days = e.daysOverdue === '' ? 0 : parseInt(e.daysOverdue, 10);
      if (days <= 0) return;
      if (days <= 2) b['0-2 days']++;
      else if (days <= 14) b['3-14 days']++;
      else if (days <= 30) b['15-30 days']++;
      else b['30+ days']++;
    });
    return [
      { range: '0-2 days', count: b['0-2 days'], color: '#4caf50' },
      { range: '3-14 days', count: b['3-14 days'], color: '#8bc34a' },
      { range: '15-30 days', count: b['15-30 days'], color: '#ff9800' },
      { range: '30+ days', count: b['30+ days'], color: '#f44336' }
    ];
  }, [pendingResponseList]);

  const overdueCount = useMemo(() => pendingResponseList.filter(e => e.daysOverdue !== '').length, [pendingResponseList]);

  const overdueOnlyList = useMemo(() => {
    return pendingResponseList
      .filter(e => e.daysOverdue !== '')
      .map(e => {
        const rawTitle = (e.Description || '').replace(/<[^>]*>/g, '').trim();
        const title = rawTitle ? rawTitle.substring(0, 80) : '—';
        return { ...e, title };
      });
  }, [pendingResponseList]);

  const responsePerformanceStats = useMemo(() => {
    const resolved = filteredEcrs.filter(e => {
      const status = (e.Status || '').toLowerCase();
      return (status === 'approved' || status === 'rejected') && e.DueDate && (e.ModifiedDate || e.UpdatedDate);
    });
    if (resolved.length === 0) return { avg: 0, earliest: 0, latest: 0, count: 0, onTimeCount: 0, lateCount: 0 };
    const daysEarlyLate = resolved.map(e => {
      const due = new Date(e.DueDate);
      const resolvedDate = new Date(e.ModifiedDate || e.UpdatedDate || e.DueDate);
      due.setHours(0, 0, 0, 0);
      resolvedDate.setHours(0, 0, 0, 0);
      return Math.round((due.getTime() - resolvedDate.getTime()) / (1000 * 60 * 60 * 24));
    });
    const avg = Math.round(daysEarlyLate.reduce((a, b) => a + b, 0) / daysEarlyLate.length);
    const earliest = Math.max(...daysEarlyLate);
    const latest = Math.min(...daysEarlyLate);
    const onTimeCount = daysEarlyLate.filter(d => d >= 0).length;
    const lateCount = daysEarlyLate.filter(d => d < 0).length;
    return { avg, earliest, latest, count: resolved.length, onTimeCount, lateCount };
  }, [filteredEcrs]);

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyRequestData = useMemo(() => {
    const year = volumeChartYear;
    let cum = 0;
    return monthNames.map((month, i) => {
      const start = new Date(year, i, 1);
      const end = new Date(year, i + 1, 0);
      end.setHours(23, 59, 59, 999);
      const count = filteredEcrs.filter(e => {
        const dte = e.RequestDate ? new Date(e.RequestDate) : null;
        return dte && dte >= start && dte <= end;
      }).length;
      cum += count;
      return { month, count, cumulative: cum };
    });
  }, [filteredEcrs, volumeChartYear]);

  const releaseChartYAxis = useMemo(() => {
    const dataMax = monthlyRequestData.length
      ? Math.max(...monthlyRequestData.flatMap(d => [d.count, d.cumulative]))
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
  }, [monthlyRequestData]);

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

  const formatEcrNumber = (num) => {
    if (num == null) return '—';
    return `ECR ${String(num).padStart(3, '0')}`;
  };

  const exportPendingToExcel = () => {
    const headers = ['ECR Number', 'Change Type', 'Requester Type', 'Requested By', 'Request Date', 'Due Date', 'Days Overdue'];
    const rows = pendingResponseList.map(e => [
      formatEcrNumber(e.EcrNumber),
      e.ChangeType || '',
      e.RequesterType || '',
      e.RequestedByPerson || '',
      e.requestDateFormatted,
      e.dueFormatted,
      e.daysOverdue || ''
    ]);
    const csv = [headers, ...rows].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ECRs_Pending_Response_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyPendingToClipboard = () => {
    const headers = ['ECR Number', 'Change Type', 'Requester Type', 'Requested By', 'Request Date', 'Due Date', 'Days Overdue'];
    const rows = pendingResponseList.map(e => [
      formatEcrNumber(e.EcrNumber),
      e.ChangeType || '',
      e.RequesterType || '',
      e.RequestedByPerson || '',
      e.requestDateFormatted,
      e.dueFormatted,
      e.daysOverdue || ''
    ]);
    const tsv = [headers, ...rows].map(row => row.join('\t')).join('\n');
    navigator.clipboard.writeText(tsv).then(() => alert('Copied to clipboard! You can paste into Excel.')).catch(() => alert('Failed to copy.'));
  };

  const pendingResponseList = useMemo(() => {
    return pendingResponseList.map(e => {
      const rawTitle = (e.Description || '').replace(/<[^>]*>/g, '').trim();
      const title = rawTitle ? rawTitle.substring(0, 80) : '—';
      return {
        ...e,
        title,
        priority: '—',
        isOverdue: e.daysOverdue !== ''
      };
    });
  }, [pendingResponseList]);

  const exportPendingResponseToExcel = () => {
    const headers = ['ECR #', 'Title', 'Priority', 'Status', 'Due Date', 'Days Overdue'];
    const rows = pendingResponseList.map(e => [
      formatEcrNumber(e.EcrNumber),
      e.title || '—',
      e.priority || '—',
      e.Status || 'N/A',
      e.dueFormatted,
      e.daysOverdue ? `${e.daysOverdue} days` : ''
    ]);
    const csv = [headers, ...rows].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ECRs_Pending_Response_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyPendingResponseToClipboard = () => {
    const headers = ['ECR #', 'Title', 'Priority', 'Status', 'Due Date', 'Days Overdue'];
    const rows = pendingResponseList.map(e => [
      formatEcrNumber(e.EcrNumber),
      e.title || '—',
      e.priority || '—',
      e.Status || 'N/A',
      e.dueFormatted,
      e.daysOverdue ? `${e.daysOverdue} days` : ''
    ]);
    const tsv = [headers, ...rows].map(row => row.join('\t')).join('\n');
    navigator.clipboard.writeText(tsv).then(() => alert('Copied to clipboard! You can paste into Excel.')).catch(() => alert('Failed to copy.'));
  };

  const statusChartData = useMemo(() => {
    const statusColorMap = {};
    ecrStatuses.forEach(s => {
      const name = (s.StatusName && s.StatusName.trim()) || '';
      if (name) statusColorMap[name] = s.Color || '#999';
    });
    return statusCountsFromApi.filter(s => s.count > 0).map((s, i) => ({
      status: s.label,
      count: s.count,
      color: statusColorMap[s.label] || CHART_COLOR_PALETTE[i % CHART_COLOR_PALETTE.length]
    }));
  }, [statusCountsFromApi, ecrStatuses]);

  // Documents linked to ECRs with As-built required (dedupe by DocumentId)
  const docsAsBuilt = useMemo(() => {
    const byId = new Map();
    (filteredEcrs || []).forEach(ecr => {
      if (!ecr.AsBuiltRequired || !ecr.Documents) return;
      ecr.Documents.forEach(d => {
        if (d.DocumentId != null && !byId.has(d.DocumentId))
          byId.set(d.DocumentId, { DocumentId: d.DocumentId, GroupNumber: d.GroupNumber || '', DocNumber: d.DocNumber || '', DocType: d.DocType || '', Revision: d.Revision || '', DocTitle: d.DocTitle || '' });
      });
    });
    return Array.from(byId.values());
  }, [filteredEcrs]);

  // Documents linked to ECRs with Resubmittal required (dedupe by DocumentId)
  const docsResubmittal = useMemo(() => {
    const byId = new Map();
    (filteredEcrs || []).forEach(ecr => {
      if (!ecr.ResubmittalRequired || !ecr.Documents) return;
      ecr.Documents.forEach(d => {
        if (d.DocumentId != null && !byId.has(d.DocumentId))
          byId.set(d.DocumentId, { DocumentId: d.DocumentId, GroupNumber: d.GroupNumber || '', DocNumber: d.DocNumber || '', DocType: d.DocType || '', Revision: d.Revision || '', DocTitle: d.DocTitle || '' });
      });
    });
    return Array.from(byId.values());
  }, [filteredEcrs]);

  const LIST_COLUMNS = ['Group', 'Document Number', 'Document Type', 'Revision', 'Document Title'];
  const listToRows = (list) => (list || []).map(d => [d.GroupNumber || '', d.DocNumber || '', d.DocType || '', d.Revision || '', d.DocTitle || '']);

  const copyListToClipboard = (list) => {
    if (!list || list.length === 0) {
      alert('No data to copy.');
      return;
    }
    const tsv = [LIST_COLUMNS, ...listToRows(list)].map(row => row.join('\t')).join('\n');
    navigator.clipboard.writeText(tsv).then(() => alert('Copied to clipboard! You can paste into Excel.')).catch(() => alert('Failed to copy.'));
  };

  const downloadListAsCsv = (list, filename) => {
    if (!list || list.length === 0) {
      alert('No data to export.');
      return;
    }
    const csv = [LIST_COLUMNS, ...listToRows(list)].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `ECR_List_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading ECR KPIs...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="control-pane" style={{ height: '100%', overflow: 'auto' }}>
      <div className="control-section" style={{ padding: '20px', minWidth: '600px' }}>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '6px 12px', backgroundColor: '#f8f9fa', borderBottom: '1px solid #e0e0e0', fontSize: '13px', color: '#555', marginBottom: '15px', borderRadius: '4px', flexWrap: 'wrap' }}>
          <div style={{ fontSize: '12px', color: '#555' }}>
            {totalEcrs} ECR{totalEcrs !== 1 ? 's' : ''}
          </div>
        </div>

        {/* ECR Status Overview */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.statusOverview)} onClick={() => toggleTile('statusOverview')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>ECR Status Overview</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({totalEcrs} Total)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.statusOverview ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.statusOverview && (
            <div style={tileContentStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '15px' }}>
                <div style={{ padding: '15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#333' }}>{totalEcrs}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Total ECRs</div>
                </div>
                {statusCountsFromApi.map(({ label, count }) => {
                  const { background, border, color } = statusCardStyle(label);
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

        {/* All Charts */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.charts)} onClick={() => toggleTile('charts')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Charts</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.charts ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.charts && (
            <div style={tileContentStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '20px' }}>
                {statusChartData.length > 0 && (
                  <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                    <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>By Status</h4>
                    <AccumulationChartComponent
                      id="ecrStatusChart"
                      legendSettings={{ visible: true, position: 'Bottom', textStyle: { color: '#333' } }}
                      tooltip={{ enable: true, format: '${point.x}: ${point.y} ECRs (${point.percentage}%)' }}
                      height="280px"
                      enableSmartLabels={true}
                      pointRender={args => { if (args.fill) args.border = { width: 0 }; }}
                    >
                      <AccInject services={[PieSeries, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel]} />
                      <AccumulationSeriesCollectionDirective>
                        <AccumulationSeriesDirective
                          dataSource={statusChartData}
                          xName="status"
                          yName="count"
                          pointColorMapping="color"
                          innerRadius="0%"
                          dataLabel={{
                            visible: true,
                            position: 'Outside',
                            name: 'status',
                            font: { fontWeight: '400', size: '14px', color: '#333' },
                            connectorStyle: { length: '8px', type: 'Curve' }
                          }}
                        />
                      </AccumulationSeriesCollectionDirective>
                    </AccumulationChartComponent>
                  </div>
                )}
                {changeTypeData.length > 0 && (
                  <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                    <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>By Change Type</h4>
                    <AccumulationChartComponent
                      id="ecrChangeTypeChart"
                      legendSettings={{ visible: true, position: 'Bottom', textStyle: { color: '#333' } }}
                      tooltip={{ enable: true, format: '${point.x}: ${point.y} ECRs (${point.percentage}%)' }}
                      height="280px"
                      enableSmartLabels={true}
                      pointRender={args => { if (args.fill) args.border = { width: 0 }; }}
                    >
                      <AccInject services={[PieSeries, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel]} />
                      <AccumulationSeriesCollectionDirective>
                        <AccumulationSeriesDirective
                          dataSource={changeTypeData}
                          xName="type"
                          yName="count"
                          pointColorMapping="color"
                          innerRadius="0%"
                          dataLabel={{
                            visible: true,
                            position: 'Outside',
                            name: 'type',
                            font: { fontWeight: '400', size: '14px', color: '#333' },
                            connectorStyle: { length: '8px', type: 'Curve' }
                          }}
                        />
                      </AccumulationSeriesCollectionDirective>
                    </AccumulationChartComponent>
                  </div>
                )}
                {requesterTypeData.length > 0 && (
                  <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                    <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>By Requester Type</h4>
                    <AccumulationChartComponent
                      id="ecrRequesterTypeChart"
                      legendSettings={{ visible: true, position: 'Bottom', textStyle: { color: '#333' } }}
                      tooltip={{ enable: true, format: '${point.x}: ${point.y} ECRs (${point.percentage}%)' }}
                      height="280px"
                      enableSmartLabels={true}
                      pointRender={args => { if (args.fill) args.border = { width: 0 }; }}
                    >
                      <AccInject services={[PieSeries, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel]} />
                      <AccumulationSeriesCollectionDirective>
                        <AccumulationSeriesDirective
                          dataSource={requesterTypeData}
                          xName="type"
                          yName="count"
                          pointColorMapping="color"
                          innerRadius="0%"
                          dataLabel={{
                            visible: true,
                            position: 'Outside',
                            name: 'type',
                            font: { fontWeight: '400', size: '14px', color: '#333' },
                            connectorStyle: { length: '8px', type: 'Curve' }
                          }}
                        />
                      </AccumulationSeriesCollectionDirective>
                    </AccumulationChartComponent>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Response Performance */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.responsePerformance)} onClick={() => toggleTile('responsePerformance')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Response Performance</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.responsePerformance ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.responsePerformance && (
            <div style={tileContentStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '20px', marginBottom: '20px' }}>
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Response Performance</h4>
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '20px' }}>
                    <div style={{
                      width: '130px',
                      height: '130px',
                      borderRadius: '50%',
                      background: responsePerformanceStats.avg >= 0 ? 'linear-gradient(135deg, #4caf50, #81c784)' : 'linear-gradient(135deg, #f44336, #ef5350)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      alignItems: 'center',
                      color: '#fff',
                      boxShadow: '0 4px 15px rgba(0,0,0,0.15)'
                    }}>
                      <div style={{ fontSize: '32px', fontWeight: '700' }}>
                        {responsePerformanceStats.avg >= 0 ? '+' : ''}{responsePerformanceStats.avg}
                      </div>
                      <div style={{ fontSize: '13px', opacity: 0.9 }}>days avg</div>
                      <div style={{ fontSize: '13px', opacity: 0.8, marginTop: '2px' }}>
                        {responsePerformanceStats.avg >= 0 ? 'EARLY' : 'LATE'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-around', textAlign: 'center', marginBottom: '15px' }}>
                    <div>
                      <div style={{ fontSize: '18px', fontWeight: '600', color: responsePerformanceStats.earliest >= 0 ? '#4caf50' : '#666' }}>
                        {responsePerformanceStats.earliest >= 0 ? `+${responsePerformanceStats.earliest}` : responsePerformanceStats.earliest}
                      </div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Best (days early)</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '18px', fontWeight: '600', color: '#f44336' }}>
                        {responsePerformanceStats.latest}
                      </div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Worst (days late)</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '20px', padding: '10px', background: '#f0f0f0', borderRadius: '6px' }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '16px', fontWeight: '600', color: '#4caf50' }}>{responsePerformanceStats.onTimeCount}</div>
                      <div style={{ fontSize: '13px', color: '#666' }}>On Time</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '16px', fontWeight: '600', color: '#f44336' }}>{responsePerformanceStats.lateCount}</div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Late</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '16px', fontWeight: '600', color: '#2196f3' }}>{responsePerformanceStats.count}</div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Total</div>
                    </div>
                  </div>
                </div>
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>
                    Open ECR Aging ({pendingResponseList.length} pending)
                  </h4>
                  {pendingResponseList.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {agingBuckets.map(item => {
                        const totalOverdue = overdueCount;
                        const pct = totalOverdue > 0 ? (item.count / totalOverdue) * 100 : 0;
                        return (
                          <div key={item.range}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                              <span style={{ fontSize: '13px', color: '#495057', fontWeight: '500' }}>{item.range}</span>
                              <span style={{ fontSize: '13px', color: '#666' }}>{item.count} ECRs ({pct.toFixed(2)}%)</span>
                            </div>
                            <div style={{ height: '24px', background: '#e9ecef', borderRadius: '4px', overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: item.color, borderRadius: '4px', transition: 'width 0.3s ease', minWidth: item.count > 0 ? '20px' : 0 }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50' }}>
                      <div style={{ fontSize: '40px', marginBottom: '10px' }}>✓</div>
                      <div>No ECRs pending response.</div>
                    </div>
                  )}
                </div>
                <div style={{ padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
                  <h5 style={{ margin: '0 0 10px 0', color: '#495057' }}>On-Time Performance</h5>
                  <div style={{ fontSize: '13px', color: '#666' }}>
                    <div>On Time: {responsePerformanceStats.onTimeCount}</div>
                    <div>Late: {responsePerformanceStats.lateCount}</div>
                    <div style={{ fontWeight: 'bold', color: (responsePerformanceStats.count > 0 && (responsePerformanceStats.onTimeCount / responsePerformanceStats.count) >= 0.8) ? '#4caf50' : responsePerformanceStats.count > 0 ? '#f44336' : '#666' }}>
                      Rate: {responsePerformanceStats.count > 0 ? ((responsePerformanceStats.onTimeCount / responsePerformanceStats.count) * 100).toFixed(1) : 0}%
                    </div>
                  </div>
                </div>
                <div style={{ padding: '15px', background: overdueCount > 0 ? '#fff5f5' : '#f8f9fa', border: `1px solid ${overdueCount > 0 ? '#ffcdd2' : '#e9ecef'}`, borderRadius: '4px' }}>
                  <h5 style={{ margin: '0 0 10px 0', color: '#495057' }}>Overdue Summary</h5>
                  <div style={{ fontSize: '13px', color: '#666' }}>
                    <div>Currently Overdue: <span style={{ fontWeight: '600', color: '#f44336' }}>{overdueCount}</span></div>
                    <div>Previously Late: <span style={{ fontWeight: '600', color: '#ff9800' }}>{responsePerformanceStats.lateCount}</span></div>
                    {overdueCount > 0 && (
                      <div style={{ marginTop: '8px' }}>
                        <button
                          onClick={() => setShowOverdueList(!showOverdueList)}
                          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 10px', fontSize: '12px', background: '#f44336', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: '600', width: '100%', justifyContent: 'center' }}
                        >
                          <span style={{ fontSize: '10px' }}>{showOverdueList ? '▼' : '▶'}</span>
                          <span>{overdueCount} require attention</span>
                        </button>
                      </div>
                    )}
                  </div>
                  {showOverdueList && overdueCount > 0 && (
                    <div style={{ marginTop: '8px', background: '#fff', border: '1px solid #ffcdd2', borderRadius: '4px', maxHeight: '200px', overflowY: 'auto' }}>
                      {overdueOnlyList.map((e, idx) => (
                        <div
                          key={e.Id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 10px',
                            borderBottom: idx < overdueOnlyList.length - 1 ? '1px solid #ffebee' : 'none',
                            fontSize: '11px',
                            gap: '8px'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1, minWidth: 0 }}>
                            <span style={{ fontWeight: '600', color: '#f44336', whiteSpace: 'nowrap' }}>
                              {formatEcrNumber(e.EcrNumber)}
                            </span>
                            <span
                              style={{
                                color: '#666',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                flex: 1
                              }}
                              title={e.title}
                            >
                              {e.title}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}>
                            <span style={{ fontSize: '10px', color: '#f44336', fontWeight: '500' }}>
                              {e.daysOverdue}d late
                            </span>
                            {typeof onOpenEcr === 'function' && (
                              <button
                                onClick={(ev) => { ev.stopPropagation(); onOpenEcr(e.Id); }}
                                title="Open ECR"
                                style={{
                                  background: 'none',
                                  border: '1px solid #ddd',
                                  borderRadius: '3px',
                                  cursor: 'pointer',
                                  padding: '3px 5px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  color: '#666'
                                }}
                              >
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                                  <polyline points="15 3 21 3 21 9" />
                                  <line x1="10" y1="14" x2="21" y2="3" />
                                </svg>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Volume & Trends */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.volumeTrends)} onClick={() => toggleTile('volumeTrends')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Volume &amp; Trends</span>
              <span style={{ fontSize: '12px', color: '#666' }}>(by request date)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.volumeTrends ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.volumeTrends && (
            <div style={tileContentStyle}>
              <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
                  <h4 style={{ margin: 0, fontSize: '14px', color: '#495057' }}>Monthly ECRs Requested &amp; Cumulative</h4>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button type="button" onClick={() => setVolumeChartYear(y => y - 1)} style={{ padding: '4px 10px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}>◀ Prev</button>
                    <span style={{ fontSize: '14px', fontWeight: '600', color: '#333', minWidth: '60px', textAlign: 'center' }}>{volumeChartYear}</span>
                    <button type="button" onClick={() => setVolumeChartYear(y => y + 1)} style={{ padding: '4px 10px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}>Next ▶</button>
                  </div>
                </div>
                <ChartComponent primaryXAxis={{ valueType: 'Category', title: 'Month' }} primaryYAxis={{ minimum: 0, maximum: releaseChartYAxis.maximum, interval: releaseChartYAxis.interval, title: 'Count' }} legendSettings={{ visible: true, position: 'Top' }} tooltip={{ enable: true }} height="320px">
                  <Inject services={[ColumnSeries, LineSeries, Category, Legend, Tooltip]} />
                  <SeriesCollectionDirective>
                    <SeriesDirective dataSource={monthlyRequestData} xName="month" yName="count" type="Column" name="Requested (monthly)" fill="#1976d2" />
                    <SeriesDirective dataSource={monthlyRequestData} xName="month" yName="cumulative" type="Line" name="Cumulative" width={2} fill="#2e7d32" />
                  </SeriesCollectionDirective>
                </ChartComponent>
              </div>
            </div>
          )}
        </div>

        {/* ECRs Pending Response */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.pendingResponse)} onClick={() => toggleTile('pendingResponse')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>ECRs Pending Response</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({pendingResponseList.length} item{pendingResponseList.length !== 1 ? 's' : ''})</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.pendingResponse ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.pendingResponse && (
            <div style={tileContentStyle}>
              {pendingResponseList.length > 0 ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '10px' }}>
                    <button
                      onClick={exportPendingResponseToExcel}
                      title="Download as Excel (CSV)"
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }}
                      onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')}
                      onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                      Excel
                    </button>
                    <button
                      onClick={copyPendingResponseToClipboard}
                      title="Copy to Clipboard (for Excel paste)"
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }}
                      onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')}
                      onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                      Copy
                    </button>
                  </div>
                  <GridComponent
                    dataSource={pendingResponseList}
                    allowFiltering={true}
                    filterSettings={{ type: 'Excel' }}
                    allowSorting={true}
                    allowResizing={true}
                    height="auto"
                  >
                    <ColumnsDirective>
                      <ColumnDirective headerText="" width="40" textAlign="Center" allowFiltering={false} allowSorting={false} template={props => (
                        typeof onOpenEcr === 'function' ? (
                          <button onClick={() => onOpenEcr(props.Id)} title="Open ECR" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666' }}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
                          </button>
                        ) : null
                      )} />
                      <ColumnDirective field="EcrNumber" headerText="ECR #" width="90" template={props => formatEcrNumber(props.EcrNumber)} />
                      <ColumnDirective field="title" headerText="Title" width="250" clipMode="EllipsisWithTooltip" />
                      <ColumnDirective field="priority" headerText="Priority" width="100" />
                      <ColumnDirective field="Status" headerText="Status" width="120" />
                      <ColumnDirective field="dueFormatted" headerText="Due Date" width="110" textAlign="Right" template={props => (
                        <span style={{ color: props.isOverdue ? '#d32f2f' : '#333', fontWeight: props.isOverdue ? '600' : '400' }}>
                          {props.dueFormatted}
                        </span>
                      )} />
                      <ColumnDirective field="daysOverdue" headerText="Days Overdue" width="120" textAlign="Right" template={props => (
                        <span style={{ color: props.daysOverdue ? '#d32f2f' : '#333', fontWeight: props.daysOverdue ? '600' : '400' }}>
                          {props.daysOverdue ? `${props.daysOverdue} days` : ''}
                        </span>
                      )} />
                    </ColumnsDirective>
                    <GridInject services={[Filter, Sort, Resize]} />
                  </GridComponent>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50', fontWeight: '500' }}>
                  No ECRs pending response - all responses complete!
                </div>
              )}
            </div>
          )}
        </div>

        {/* As-built Required */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.asBuiltRequired)} onClick={() => toggleTile('asBuiltRequired')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>As-built Required</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({docsAsBuilt.length} document{docsAsBuilt.length !== 1 ? 's' : ''})</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.asBuiltRequired ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.asBuiltRequired && (
            <div style={tileContentStyle}>
              {docsAsBuilt.length > 0 ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '10px' }}>
                    <button
                      onClick={() => downloadListAsCsv(docsAsBuilt, `ECR_AsBuilt_All_${new Date().toISOString().split('T')[0]}.csv`)}
                      title="Download as Excel (CSV)"
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }}
                      onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')}
                      onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                      Excel
                    </button>
                    <button
                      onClick={() => copyListToClipboard(docsAsBuilt)}
                      title="Copy to Clipboard (for Excel paste)"
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }}
                      onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')}
                      onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                      Copy
                    </button>
                  </div>
                  <GridComponent
                    dataSource={docsAsBuilt}
                    allowFiltering={true}
                    filterSettings={{ type: 'Excel' }}
                    allowSorting={true}
                    allowResizing={true}
                    height="auto"
                  >
                    <ColumnsDirective>
                      <ColumnDirective field="GroupNumber" headerText="Group" width="100" />
                      <ColumnDirective field="DocNumber" headerText="Document Number" width="150" />
                      <ColumnDirective field="DocType" headerText="Document Type" width="130" />
                      <ColumnDirective field="Revision" headerText="Revision" width="90" textAlign="Center" />
                      <ColumnDirective field="DocTitle" headerText="Document Title" width="300" clipMode="EllipsisWithTooltip" />
                    </ColumnsDirective>
                    <GridInject services={[Filter, Sort, Resize]} />
                  </GridComponent>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50', fontWeight: '500' }}>
                  No documents requiring as-built.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Resubmittal Required */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.resubmittalRequired)} onClick={() => toggleTile('resubmittalRequired')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Resubmittal Required</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({docsResubmittal.length} document{docsResubmittal.length !== 1 ? 's' : ''})</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.resubmittalRequired ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.resubmittalRequired && (
            <div style={tileContentStyle}>
              {docsResubmittal.length > 0 ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '10px' }}>
                    <button
                      onClick={() => downloadListAsCsv(docsResubmittal, `ECR_Resubmittal_All_${new Date().toISOString().split('T')[0]}.csv`)}
                      title="Download as Excel (CSV)"
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }}
                      onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')}
                      onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                      Excel
                    </button>
                    <button
                      onClick={() => copyListToClipboard(docsResubmittal)}
                      title="Copy to Clipboard (for Excel paste)"
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }}
                      onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')}
                      onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                      Copy
                    </button>
                  </div>
                  <GridComponent
                    dataSource={docsResubmittal}
                    allowFiltering={true}
                    filterSettings={{ type: 'Excel' }}
                    allowSorting={true}
                    allowResizing={true}
                    height="auto"
                  >
                    <ColumnsDirective>
                      <ColumnDirective field="GroupNumber" headerText="Group" width="100" />
                      <ColumnDirective field="DocNumber" headerText="Document Number" width="150" />
                      <ColumnDirective field="DocType" headerText="Document Type" width="130" />
                      <ColumnDirective field="Revision" headerText="Revision" width="90" textAlign="Center" />
                      <ColumnDirective field="DocTitle" headerText="Document Title" width="300" clipMode="EllipsisWithTooltip" />
                    </ColumnsDirective>
                    <GridInject services={[Filter, Sort, Resize]} />
                  </GridComponent>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50', fontWeight: '500' }}>
                  No documents requiring resubmittal.
                </div>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

export default ECRKPIs;
