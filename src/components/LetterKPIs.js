import React, { useState, useEffect, useRef } from 'react';
import { ChartComponent, SeriesCollectionDirective, SeriesDirective, Inject, ColumnSeries, SplineSeries, Category, Legend, Tooltip } from '@syncfusion/ej2-react-charts';
import { GridComponent, ColumnsDirective, ColumnDirective, Inject as GridInject, Filter, Sort, Resize, Group, Toolbar } from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const LETTERS_URL = `${API_BASE_URL}/api/letters`;
const RFIS_URL = `${API_BASE_URL}/api/rfis`;

function LetterKPIs({ projectId = 1 }) {
  const [outgoingLetters, setOutgoingLetters] = useState([]);
  const [incomingLetters, setIncomingLetters] = useState([]);
  const [rfiData, setRfiData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pendingDirection, setPendingDirection] = useState('submitted');
  const [expandedTiles, setExpandedTiles] = useState({
    letterVolume: true,
    responsePerformance: true,
    pendingResponses: false
  });
  const [volumeChartYear, setVolumeChartYear] = useState(() => new Date().getFullYear());
  const [expandedPriorities, setExpandedPriorities] = useState({});
  const pendingGridRef = useRef(null);

  const toggleTile = (tileName) => {
    setExpandedTiles(prev => ({ ...prev, [tileName]: !prev[tileName] }));
  };

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const headers = await getAuthHeaders();
        const [outRes, inRes, rfiRes] = await Promise.all([
          fetch(`${LETTERS_URL}?projectId=${projectId}&type=Outgoing`, { headers }),
          fetch(`${LETTERS_URL}?projectId=${projectId}&type=Incoming`, { headers }),
          fetch(`${RFIS_URL}?projectId=${projectId}`, { headers })
        ]);
        if (outRes.ok) setOutgoingLetters(await outRes.json());
        if (inRes.ok) setIncomingLetters(await inRes.json());
        if (rfiRes.ok) setRfiData(await rfiRes.json());
      } catch (err) {
        console.error('LetterKPIs fetch error:', err);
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
        const [outRes, inRes, rfiRes] = await Promise.all([
          fetch(`${LETTERS_URL}?projectId=${projectId}&type=Outgoing`, { headers }),
          fetch(`${LETTERS_URL}?projectId=${projectId}&type=Incoming`, { headers }),
          fetch(`${RFIS_URL}?projectId=${projectId}`, { headers })
        ]);
        if (outRes.ok) setOutgoingLetters(await outRes.json());
        if (inRes.ok) setIncomingLetters(await inRes.json());
        if (rfiRes.ok) setRfiData(await rfiRes.json());
      } catch (err) { /* silent */ }
    }, 30000);
    return () => clearInterval(interval);
  }, [projectId]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const fmtDate = (d) => {
    if (!d) return '—';
    const dt = new Date(d);
    return dt.toLocaleDateString();
  };

  const allLetters = [...outgoingLetters, ...incomingLetters];

  // For each outgoing letter with a DueDate, find if there's a linked incoming response
  // A response is an incoming letter whose LinkedLetterId points to the outgoing letter
  const incomingByLinkedId = {};
  incomingLetters.forEach(l => {
    if (l.LinkedLetterId) {
      if (!incomingByLinkedId[l.LinkedLetterId]) incomingByLinkedId[l.LinkedLetterId] = [];
      incomingByLinkedId[l.LinkedLetterId].push(l);
    }
  });

  // Also check outgoing letters that respond to incoming
  const outgoingByLinkedId = {};
  outgoingLetters.forEach(l => {
    if (l.LinkedLetterId) {
      if (!outgoingByLinkedId[l.LinkedLetterId]) outgoingByLinkedId[l.LinkedLetterId] = [];
      outgoingByLinkedId[l.LinkedLetterId].push(l);
    }
  });

  // Letters that expect a response: outgoing letters with a DueDate
  const lettersSentWithDue = outgoingLetters.filter(l => l.DueDate);

  // For each sent letter, compute response info
  const sentLetterAnalysis = lettersSentWithDue.map(letter => {
    const dueDate = new Date(letter.DueDate);
    dueDate.setHours(0, 0, 0, 0);
    const responses = incomingByLinkedId[letter.Id] || [];
    const hasResponse = responses.length > 0;
    const earliestResponse = hasResponse
      ? responses.reduce((earliest, r) => {
          const d = new Date(r.LetterDate || r.CreatedDate);
          return d < earliest ? d : earliest;
        }, new Date(responses[0].LetterDate || responses[0].CreatedDate))
      : null;
    
    let daysLate = null;
    let isOverdue = false;
    let responseTimeDays = null;

    if (hasResponse && earliestResponse) {
      const resp = new Date(earliestResponse);
      resp.setHours(0, 0, 0, 0);
      daysLate = Math.round((resp.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
      const sentDate = letter.LetterDate ? new Date(letter.LetterDate) : new Date(letter.CreatedDate);
      sentDate.setHours(0, 0, 0, 0);
      responseTimeDays = Math.round((resp.getTime() - sentDate.getTime()) / (1000 * 60 * 60 * 24));
    } else {
      isOverdue = dueDate.getTime() < today.getTime();
      if (isOverdue) {
        daysLate = Math.ceil((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
      }
    }

    const company = letter.RecipientCompany || '—';

    return {
      ...letter,
      dueDate,
      hasResponse,
      earliestResponseDate: earliestResponse,
      daysLate,
      isOverdue,
      isPending: !hasResponse,
      responseTimeDays,
      company
    };
  });

  // Also incoming letters that expect a response (we sent back)
  const incomingWithDue = incomingLetters.filter(l => l.DueDate);
  const incomingLetterAnalysis = incomingWithDue.map(letter => {
    const dueDate = new Date(letter.DueDate);
    dueDate.setHours(0, 0, 0, 0);
    const responses = outgoingByLinkedId[letter.Id] || [];
    const hasResponse = responses.length > 0;
    const earliestResponse = hasResponse
      ? responses.reduce((earliest, r) => {
          const d = new Date(r.LetterDate || r.CreatedDate);
          return d < earliest ? d : earliest;
        }, new Date(responses[0].LetterDate || responses[0].CreatedDate))
      : null;
    
    let daysLate = null;
    let isOverdue = false;
    let responseTimeDays = null;

    if (hasResponse && earliestResponse) {
      const resp = new Date(earliestResponse);
      resp.setHours(0, 0, 0, 0);
      daysLate = Math.round((resp.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
      const sentDate = letter.LetterDate ? new Date(letter.LetterDate) : new Date(letter.CreatedDate);
      sentDate.setHours(0, 0, 0, 0);
      responseTimeDays = Math.round((resp.getTime() - sentDate.getTime()) / (1000 * 60 * 60 * 24));
    } else {
      isOverdue = dueDate.getTime() < today.getTime();
      if (isOverdue) {
        daysLate = Math.ceil((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
      }
    }

    const company = letter.SenderCompany || '—';

    return {
      ...letter,
      dueDate,
      hasResponse,
      earliestResponseDate: earliestResponse,
      daysLate,
      isOverdue,
      isPending: !hasResponse,
      responseTimeDays,
      company
    };
  });

  // Direction-filtered analysis based on toggle
  const directionAnalysis = pendingDirection === 'submitted' ? sentLetterAnalysis : incomingLetterAnalysis;

  const filteredAnalysis = directionAnalysis;

  // Response performance stats (letters that have received a response)
  const responded = filteredAnalysis.filter(a => a.hasResponse && a.daysLate !== null);
  const getResponsePerformanceStats = () => {
    if (responded.length === 0) return { avg: 0, best: 0, worst: 0, count: 0, onTimeCount: 0, lateCount: 0 };
    const daysEarlyLate = responded.map(a => -a.daysLate); // positive = early
    const avg = Math.round(daysEarlyLate.reduce((s, d) => s + d, 0) / daysEarlyLate.length);
    const best = Math.max(...daysEarlyLate);
    const worst = Math.min(...daysEarlyLate);
    const onTimeCount = daysEarlyLate.filter(d => d >= 0).length;
    const lateCount = daysEarlyLate.filter(d => d < 0).length;
    return { avg, best, worst, count: responded.length, onTimeCount, lateCount };
  };
  const responsePerformance = getResponsePerformanceStats();

  // Average response time (days from send to response)
  const respondedWithTime = filteredAnalysis.filter(a => a.hasResponse && a.responseTimeDays !== null);
  const avgResponseTime = respondedWithTime.length > 0
    ? Math.round(respondedWithTime.reduce((s, a) => s + a.responseTimeDays, 0) / respondedWithTime.length)
    : 0;
  const fastestResponse = respondedWithTime.length > 0
    ? Math.min(...respondedWithTime.map(a => a.responseTimeDays))
    : 0;
  const slowestResponse = respondedWithTime.length > 0
    ? Math.max(...respondedWithTime.map(a => a.responseTimeDays))
    : 0;

  // Pending responses (letters waiting for a reply)
  const pendingResponses = filteredAnalysis.filter(a => a.isPending);
  const overduePending = pendingResponses.filter(a => a.isOverdue);

  const pendingGridData = pendingResponses.map(item => ({
    ...item,
    directionLabel: item.LetterType === 'Outgoing' ? 'Sent' : 'Received',
    sentDateFormatted: fmtDate(item.LetterDate),
    dueDateFormatted: fmtDate(item.DueDate),
    daysLateFormatted: item.isOverdue && item.daysLate ? `${item.daysLate} days` : ''
  }));

  // Aging buckets for pending responses
  const getAgingData = () => {
    const aging = {
      '0-7 days': { count: 0, color: '#4caf50' },
      '8-14 days': { count: 0, color: '#8bc34a' },
      '15-30 days': { count: 0, color: '#ff9800' },
      '30+ days': { count: 0, color: '#f44336' }
    };
    pendingResponses.forEach(item => {
      const sentDate = item.LetterDate ? new Date(item.LetterDate) : new Date(item.CreatedDate);
      const days = Math.ceil((today - sentDate) / (1000 * 60 * 60 * 24));
      if (days <= 7) aging['0-7 days'].count++;
      else if (days <= 14) aging['8-14 days'].count++;
      else if (days <= 30) aging['15-30 days'].count++;
      else aging['30+ days'].count++;
    });
    return Object.entries(aging).map(([range, data]) => ({ range, count: data.count, color: data.color }));
  };
  const agingData = getAgingData();
  const totalPendingAging = agingData.reduce((s, i) => s + i.count, 0);

  // Summary counts
  const totalSent = outgoingLetters.length;
  const totalReceived = incomingLetters.length;
  const totalWithDue = filteredAnalysis.length;
  const totalResponded = responded.length;
  const totalPending = pendingResponses.length;
  const totalOverdue = overduePending.length;

  // On-time response rate %
  const onTimeRate = responsePerformance.count > 0
    ? Math.round((responsePerformance.onTimeCount / responsePerformance.count) * 100)
    : null;
  const onTimeRateColor = onTimeRate === null ? '#999' : onTimeRate >= 80 ? '#4caf50' : onTimeRate >= 50 ? '#ff9800' : '#f44336';

  // Priority breakdown for pending responses
  const priorityOrder = ['Urgent', 'High', 'Normal', 'Low'];
  const priorityColors = { Urgent: '#f44336', High: '#ff9800', Normal: '#2196f3', Low: '#9e9e9e' };
  const pendingByPriorityMap = {};
  pendingResponses.forEach(item => {
    const p = (item.Priority || 'Normal').trim() || 'Normal';
    if (!pendingByPriorityMap[p]) pendingByPriorityMap[p] = [];
    pendingByPriorityMap[p].push(item);
  });
  const pendingByPriorityData = priorityOrder
    .filter(p => pendingByPriorityMap[p]?.length > 0)
    .map(p => ({ priority: p, count: pendingByPriorityMap[p].length, items: pendingByPriorityMap[p] }));

  // Monthly letter volume chart data
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyVolumeData = (() => {
    const year = volumeChartYear;
    let cumOut = 0;
    let cumIn = 0;
    return monthNames.map((month, i) => {
      const start = new Date(year, i, 1);
      const end = new Date(year, i + 1, 0);
      end.setHours(23, 59, 59, 999);
      const outCount = outgoingLetters.filter(l => {
        const d = l.LetterDate ? new Date(l.LetterDate) : new Date(l.CreatedDate);
        return d >= start && d <= end;
      }).length;
      const inCount = incomingLetters.filter(l => {
        const d = l.LetterDate ? new Date(l.LetterDate) : new Date(l.CreatedDate);
        return d >= start && d <= end;
      }).length;
      cumOut += outCount;
      cumIn += inCount;
      return { month, outCount, inCount, cumOut, cumIn };
    });
  })();

  // Export/copy for pending responses
  const exportPendingToExcel = () => {
    const headers = ['Letter #', 'Subject', 'Company', 'Priority', 'Direction', 'Sent/Received Date', 'Response Due', 'Days Late'];
    const rows = pendingResponses.map(i => [
      i.LetterNumber || '',
      (i.Subject || '').substring(0, 80),
      i.company || '',
      i.Priority || 'Normal',
      i.LetterType === 'Outgoing' ? 'Sent' : 'Received',
      fmtDate(i.LetterDate),
      fmtDate(i.DueDate),
      i.isOverdue && i.daysLate ? `${i.daysLate} days` : ''
    ]);
    const csv = [headers, ...rows].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Letters_Pending_Response_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyPendingToClipboard = () => {
    const headers = ['Letter #', 'Subject', 'Company', 'Priority', 'Direction', 'Sent/Received Date', 'Response Due', 'Days Late'];
    const rows = pendingResponses.map(i => [
      i.LetterNumber || '',
      (i.Subject || '').substring(0, 80),
      i.company || '',
      i.Priority || 'Normal',
      i.LetterType === 'Outgoing' ? 'Sent' : 'Received',
      fmtDate(i.LetterDate),
      fmtDate(i.DueDate),
      i.isOverdue && i.daysLate ? `${i.daysLate} days` : ''
    ]);
    const tsv = [headers, ...rows].map(row => row.join('\t')).join('\n');
    navigator.clipboard.writeText(tsv).then(() => alert('Copied to clipboard! You can paste into Excel.')).catch(() => alert('Failed to copy.'));
  };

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

  if (loading) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading Letter KPIs...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="control-pane" style={{ height: '100%', overflow: 'auto' }}>
      <div className="control-section" style={{ padding: '20px', minWidth: '600px' }}>

        {/* Filter bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '6px 12px', backgroundColor: '#f8f9fa', borderBottom: '1px solid #e0e0e0', fontSize: '13px', color: '#555', marginBottom: '15px', borderRadius: '4px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }} title="Show KPIs for letters you submitted or letters you received">
            <span style={{ fontSize: '12px', color: '#666', fontWeight: '500', marginRight: '2px' }}>Direction:</span>
            <div style={{ display: 'inline-flex', border: '1px solid #ccc', borderRadius: '6px', overflow: 'hidden', backgroundColor: '#eee' }}>
              <button
                type="button"
                onClick={() => setPendingDirection('submitted')}
                style={{
                  padding: '6px 14px',
                  fontSize: '13px',
                  fontWeight: pendingDirection === 'submitted' ? '600' : '400',
                  border: 'none',
                  cursor: 'pointer',
                  backgroundColor: pendingDirection === 'submitted' ? '#1976d2' : 'transparent',
                  color: pendingDirection === 'submitted' ? '#fff' : '#555',
                  transition: 'background-color 0.2s, color 0.2s'
                }}
              >
                Submitted
              </button>
              <button
                type="button"
                onClick={() => setPendingDirection('received')}
                style={{
                  padding: '6px 14px',
                  fontSize: '13px',
                  fontWeight: pendingDirection === 'received' ? '600' : '400',
                  border: 'none',
                  cursor: 'pointer',
                  backgroundColor: pendingDirection === 'received' ? '#2e7d32' : 'transparent',
                  color: pendingDirection === 'received' ? '#fff' : '#555',
                  transition: 'background-color 0.2s, color 0.2s'
                }}
              >
                Received
              </button>
            </div>
            <span style={{ fontSize: '12px', color: pendingDirection === 'submitted' ? '#1976d2' : '#2e7d32', fontWeight: '600', marginLeft: '6px' }}>
              {pendingDirection === 'submitted' ? 'Awaiting customer response' : 'Awaiting our response'}
            </span>
          </div>
          <div style={{ fontSize: '12px', color: '#888' }}>
            {totalSent} Submitted | {totalReceived} Received
          </div>
        </div>

        {/* Response Performance & Aging */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.responsePerformance)} onClick={() => toggleTile('responsePerformance')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Letter Response Analysis</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({totalOverdue} Overdue | {totalPending} Pending)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.responsePerformance ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.responsePerformance && (
            <div style={tileContentStyle}>
              {/* Summary cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px', marginBottom: '25px' }}>
                <div style={{ padding: '12px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: '#333' }}>{totalWithDue}</div>
                  <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>{pendingDirection === 'submitted' ? 'Submitted' : 'Received'}</div>
                </div>
                <div style={{ padding: '12px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: '#4caf50' }}>{totalResponded}</div>
                  <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>Responded</div>
                </div>
                <div style={{ padding: '12px', background: totalPending > 0 ? '#fff8e1' : '#f8f9fa', borderRadius: '6px', border: `1px solid ${totalPending > 0 ? '#fff9c4' : '#e9ecef'}`, textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: totalPending > 0 ? '#ff9800' : '#333' }}>{totalPending}</div>
                  <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>Pending Response</div>
                </div>
                <div style={{ padding: '12px', background: totalOverdue > 0 ? '#fff5f5' : '#f8f9fa', borderRadius: '6px', border: `1px solid ${totalOverdue > 0 ? '#ffcdd2' : '#e9ecef'}`, textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: totalOverdue > 0 ? '#f44336' : '#333' }}>{totalOverdue}</div>
                  <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>Overdue</div>
                </div>
                <div style={{ padding: '12px', borderRadius: '6px', border: `1px solid ${onTimeRate !== null && onTimeRate >= 80 ? '#c8e6c9' : onTimeRate !== null && onTimeRate >= 50 ? '#fff9c4' : '#e9ecef'}`, textAlign: 'center', background: onTimeRate !== null && onTimeRate >= 80 ? '#e8f5e9' : onTimeRate !== null && onTimeRate >= 50 ? '#fffde7' : '#f8f9fa', position: 'relative' }}>
                  <div style={{ width: '56px', height: '56px', borderRadius: '50%', border: `4px solid ${onTimeRateColor}`, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', margin: '0 auto 4px' }}>
                    <div style={{ fontSize: '18px', fontWeight: '700', color: onTimeRateColor, lineHeight: 1 }}>{onTimeRate !== null ? `${onTimeRate}%` : '—'}</div>
                  </div>
                  <div style={{ fontSize: '12px', color: '#666' }}>On-Time Rate</div>
                </div>
              </div>

              {/* Three-column: Response Performance | Avg Response Time | Pending Aging */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '20px' }}>
                {/* Response Performance (days early/late vs due date) */}
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Response Performance</h4>
                  <div style={{ fontSize: '13px', color: '#888', textAlign: 'center', marginBottom: '8px' }}>
                    {pendingDirection === 'submitted' ? 'Customer response: due vs actual' : 'Our response: due vs actual'}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '15px' }}>
                    <div style={{ width: '120px', height: '120px', borderRadius: '50%', background: responsePerformance.avg >= 0 ? 'linear-gradient(135deg, #4caf50, #81c784)' : 'linear-gradient(135deg, #f44336, #ef5350)', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: '#fff', boxShadow: '0 4px 15px rgba(0,0,0,0.15)' }}>
                      <div style={{ fontSize: '28px', fontWeight: '700' }}>{responsePerformance.count > 0 ? (responsePerformance.avg >= 0 ? '+' : '') + responsePerformance.avg : '—'}</div>
                      <div style={{ fontSize: '13px', opacity: 0.9 }}>{responsePerformance.count > 0 ? 'days avg' : 'no data'}</div>
                      {responsePerformance.count > 0 && <div style={{ fontSize: '13px', opacity: 0.8 }}>{responsePerformance.avg >= 0 ? 'EARLY' : 'LATE'}</div>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-around', textAlign: 'center' }}>
                    <div>
                      <div style={{ fontSize: '16px', fontWeight: '600', color: responsePerformance.best >= 0 ? '#4caf50' : '#666' }}>
                        {responsePerformance.count > 0 ? (responsePerformance.best >= 0 ? `+${responsePerformance.best}` : responsePerformance.best) : '—'}
                      </div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Best (days early)</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '16px', fontWeight: '600', color: '#f44336' }}>
                        {responsePerformance.count > 0 ? responsePerformance.worst : '—'}
                      </div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Worst (days late)</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '15px', padding: '10px', background: '#f0f0f0', borderRadius: '6px', marginTop: '10px' }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '14px', fontWeight: '600', color: '#4caf50' }}>{responsePerformance.onTimeCount}</div>
                      <div style={{ fontSize: '13px', color: '#666' }}>On Time</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '14px', fontWeight: '600', color: '#f44336' }}>{responsePerformance.lateCount}</div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Late</div>
                    </div>
                  </div>
                </div>

                {/* Average Response Time */}
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Average Response Time</h4>
                  <div style={{ fontSize: '13px', color: '#888', textAlign: 'center', marginBottom: '8px' }}>
                    {pendingDirection === 'submitted' ? 'Days from sent to customer response' : 'Days from received to our response'}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '15px' }}>
                    <div style={{ width: '120px', height: '120px', borderRadius: '50%', background: 'linear-gradient(135deg, #1976d2, #42a5f5)', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: '#fff', boxShadow: '0 4px 15px rgba(0,0,0,0.15)' }}>
                      <div style={{ fontSize: '28px', fontWeight: '700' }}>{respondedWithTime.length > 0 ? avgResponseTime : '—'}</div>
                      <div style={{ fontSize: '13px', opacity: 0.9 }}>{respondedWithTime.length > 0 ? 'days avg' : 'no data'}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-around', textAlign: 'center' }}>
                    <div>
                      <div style={{ fontSize: '16px', fontWeight: '600', color: '#4caf50' }}>
                        {respondedWithTime.length > 0 ? fastestResponse : '—'}
                      </div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Fastest (days)</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '16px', fontWeight: '600', color: '#f44336' }}>
                        {respondedWithTime.length > 0 ? slowestResponse : '—'}
                      </div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Slowest (days)</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '15px', padding: '10px', background: '#f0f0f0', borderRadius: '6px', marginTop: '10px' }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '14px', fontWeight: '600', color: '#1976d2' }}>{respondedWithTime.length}</div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Responses</div>
                    </div>
                  </div>
                </div>

                {/* Pending Response Aging */}
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Pending Response Aging ({totalPendingAging} pending)</h4>
                  {totalPendingAging > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {agingData.map(item => {
                        const pct = totalPendingAging > 0 ? (item.count / totalPendingAging) * 100 : 0;
                        return (
                          <div key={item.range}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                              <span style={{ fontSize: '13px', color: '#495057', fontWeight: '500' }}>{item.range}</span>
                              <span style={{ fontSize: '13px', color: '#666' }}>{item.count} ({pct.toFixed(0)}%)</span>
                            </div>
                            <div style={{ height: '24px', background: '#e9ecef', borderRadius: '4px', overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: item.color, borderRadius: '4px', transition: 'width 0.3s ease', minWidth: item.count > 0 ? '20px' : '0' }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50' }}>
                      <div style={{ fontSize: '40px', marginBottom: '10px' }}>&#10003;</div>
                      <div>No pending letter responses</div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Letter Volume & Trends */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.letterVolume)} onClick={() => toggleTile('letterVolume')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Letter Volume & Trends</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({totalSent} Sent | {totalReceived} Received)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.letterVolume ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.letterVolume && (
            <div style={tileContentStyle}>
              <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
                  <h4 style={{ margin: 0, fontSize: '14px', color: '#495057' }}>Monthly Letters & Cumulative Progress</h4>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button type="button" onClick={() => setVolumeChartYear(y => y - 1)} style={{ padding: '4px 10px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}>&#9664; Prev</button>
                    <span style={{ fontSize: '14px', fontWeight: '600', color: '#333', minWidth: '60px', textAlign: 'center' }}>{volumeChartYear}</span>
                    <button type="button" onClick={() => setVolumeChartYear(y => y + 1)} style={{ padding: '4px 10px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}>Next &#9654;</button>
                  </div>
                </div>
                <ChartComponent id="letterVolumeChart" primaryXAxis={{ valueType: 'Category', title: 'Month' }} primaryYAxis={{ minimum: 0, interval: 1, title: 'Count' }} legendSettings={{ visible: true, position: 'Top' }} tooltip={{ enable: true }} height="320px">
                  <Inject services={[ColumnSeries, SplineSeries, Category, Legend, Tooltip]} />
                  <SeriesCollectionDirective>
                    <SeriesDirective dataSource={monthlyVolumeData} xName="month" yName="outCount" type="Column" name="Sent (monthly)" fill="#1976d2" />
                    <SeriesDirective dataSource={monthlyVolumeData} xName="month" yName="inCount" type="Column" name="Received (monthly)" fill="#ff9800" />
                    <SeriesDirective dataSource={monthlyVolumeData} xName="month" yName="cumOut" type="Spline" splineType="Monotonic" name="Cumulative sent" width={2} marker={{ visible: true, width: 6, height: 6 }} fill="#2e7d32" />
                    <SeriesDirective dataSource={monthlyVolumeData} xName="month" yName="cumIn" type="Spline" splineType="Monotonic" name="Cumulative received" width={2} marker={{ visible: true, width: 6, height: 6 }} fill="#7b1fa2" />
                  </SeriesCollectionDirective>
                </ChartComponent>
              </div>
            </div>
          )}
        </div>

        {/* Pending Responses Dropdown List */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.pendingResponses)} onClick={() => toggleTile('pendingResponses')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Pending Responses</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({pendingResponses.length} letters awaiting response)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.pendingResponses ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.pendingResponses && (
            <div style={tileContentStyle}>
              {pendingResponses.length > 0 ? (
                <>
                  {/* Priority breakdown cards */}
                  {pendingByPriorityData.length > 0 && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '15px', marginBottom: '20px' }}>
                      {pendingByPriorityData.map(item => {
                        const isExpanded = expandedPriorities[item.priority];
                        const overdueInPriority = item.items.filter(i => i.isOverdue).length;
                        return (
                          <div key={item.priority} style={{ padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                              <span style={{ fontSize: '13px', fontWeight: '600', color: '#333' }}>{item.priority}</span>
                              <span style={{ fontSize: '20px', fontWeight: '700', color: priorityColors[item.priority] || '#666' }}>{item.count}</span>
                            </div>
                            <div style={{ height: '6px', background: '#e9ecef', borderRadius: '3px', overflow: 'hidden', marginBottom: '8px' }}>
                              <div style={{ width: `${pendingResponses.length > 0 ? (item.count / pendingResponses.length) * 100 : 0}%`, height: '100%', background: priorityColors[item.priority] || '#666', borderRadius: '3px' }} />
                            </div>
                            {overdueInPriority > 0 && (
                              <div style={{ fontSize: '11px', color: '#f44336', fontWeight: '600', marginBottom: '6px' }}>{overdueInPriority} overdue</div>
                            )}
                            <button onClick={() => setExpandedPriorities(prev => ({ ...prev, [item.priority]: !prev[item.priority] }))} style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', fontSize: '11px', color: '#666', width: '100%', justifyContent: 'flex-start' }}>
                              <span style={{ fontSize: '10px' }}>{isExpanded ? '▼' : '▶'}</span>
                              <span>Show letters ({item.count})</span>
                            </button>
                            {isExpanded && (
                              <div style={{ marginTop: '6px', padding: '8px', background: '#fff', border: '1px solid #e0e0e0', borderRadius: '4px', maxHeight: '120px', overflowY: 'auto' }}>
                                {item.items.map(sub => (
                                  <div key={sub.Id} style={{ padding: '4px 6px', fontSize: '11px', borderBottom: '1px solid #f0f0f0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <button onClick={() => window.open(`${window.location.origin}${window.location.pathname}?letterId=${sub.Id}`, '_blank')} title="Open letter" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: '#666', flexShrink: 0 }}>
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M19 19H5V5h7V3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z" /></svg>
                                    </button>
                                    <span style={{ fontWeight: '600', color: priorityColors[item.priority], flexShrink: 0 }}>{sub.LetterNumber}</span>
                                    <span style={{ color: '#999', fontSize: '10px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={sub.Subject}>{sub.Subject || '—'}</span>
                                    {sub.isOverdue && <span style={{ fontSize: '10px', color: '#f44336', fontWeight: '600', flexShrink: 0 }}>{sub.daysLate}d late</span>}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {/* Export/Copy buttons */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '10px' }}>
                    <button onClick={exportPendingToExcel} title="Download as CSV" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }} onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')} onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg> Excel
                    </button>
                    <button onClick={copyPendingToClipboard} title="Copy for Excel" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }} onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')} onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg> Copy
                    </button>
                  </div>
                  <GridComponent
                    ref={pendingGridRef}
                    dataSource={pendingGridData}
                    allowFiltering={true}
                    filterSettings={{ type: 'Excel' }}
                    allowSorting={true}
                    allowResizing={true}
                    allowGrouping={true}
                    groupSettings={{ showDropArea: true, showGroupedColumn: true }}
                    toolbar={[
                      { text: 'Expand All', tooltipText: 'Expand All Groups', id: 'expandAll', prefixIcon: 'e-expand' },
                      { text: 'Collapse All', tooltipText: 'Collapse All Groups', id: 'collapseAll', prefixIcon: 'e-collapse-2' }
                    ]}
                    toolbarClick={(args) => {
                      if (args.item.id === 'expandAll' && pendingGridRef.current?.groupModule) {
                        pendingGridRef.current.groupModule.expandAll();
                      } else if (args.item.id === 'collapseAll' && pendingGridRef.current?.groupModule) {
                        pendingGridRef.current.groupModule.collapseAll();
                      }
                    }}
                    height="auto"
                  >
                    <ColumnsDirective>
                      <ColumnDirective headerText="" width="40" textAlign="Center" allowFiltering={false} allowSorting={false} allowGrouping={false} template={props => (
                        <button onClick={() => window.open(`${window.location.origin}${window.location.pathname}?letterId=${props.Id}`, '_blank')} title="Open letter" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666' }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
                        </button>
                      )} />
                      <ColumnDirective field="company" headerText="Company" width="160" allowGrouping={true} />
                      <ColumnDirective field="LetterNumber" headerText="Letter #" width="110" allowGrouping={false} />
                      <ColumnDirective field="Subject" headerText="Subject" width="250" clipMode="EllipsisWithTooltip" allowGrouping={false} />
                      <ColumnDirective field="Priority" headerText="Priority" width="90" allowGrouping={true} />
                      <ColumnDirective field="directionLabel" headerText="Direction" width="100" allowGrouping={true} />
                      <ColumnDirective field="sentDateFormatted" headerText="Sent Date" width="120" textAlign="Right" allowGrouping={false} />
                      <ColumnDirective field="dueDateFormatted" headerText="Response Due" width="120" textAlign="Right" allowGrouping={false} template={props => (
                        <span style={{ color: props.isOverdue ? '#d32f2f' : '#333', fontWeight: props.isOverdue ? '600' : '400' }}>{props.dueDateFormatted}</span>
                      )} />
                      <ColumnDirective field="daysLateFormatted" headerText="Days Late" width="100" textAlign="Right" allowGrouping={false} template={props => (
                        <span style={{ color: props.isOverdue ? '#d32f2f' : '#888', fontWeight: props.isOverdue ? '600' : '400' }}>{props.daysLateFormatted || ''}</span>
                      )} />
                    </ColumnsDirective>
                    <GridInject services={[Filter, Sort, Resize, Group, Toolbar]} />
                  </GridComponent>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50', fontWeight: '500' }}>
                  <div style={{ fontSize: '40px', marginBottom: '10px' }}>&#10003;</div>
                  No letters pending response
                </div>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

export default LetterKPIs;
