import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ChartComponent, SeriesCollectionDirective, SeriesDirective, Inject, Legend, Category, Tooltip, SplineSeries, ColumnSeries } from '@syncfusion/ej2-react-charts';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const PROJECT_KPIS_URL = `${API_BASE_URL}/api/project-kpis`;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function KPIs({ projectId }) {
  const now = new Date();
  const [chartYear, setChartYear] = useState(now.getFullYear());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [useBaselineHours, setUseBaselineHours] = useState(false);
  const [useBaselineSchedule, setUseBaselineSchedule] = useState(false);
  const [reportStartDate, setReportStartDate] = useState('');
  const [expandedTiles, setExpandedTiles] = useState({
    kpiDashboard: true,
    cpiCurve: true,
    spiCurve: true
  });

  const toggleTile = (tileName) => {
    setExpandedTiles(prev => ({ ...prev, [tileName]: !prev[tileName] }));
  };

  const fromMonth = `${chartYear}-01`;
  const toMonth = `${chartYear}-12`;

  const buildUrl = useCallback(() => {
    const params = new URLSearchParams({
      projectId,
      fromMonth,
      toMonth,
      useBaselineHours: String(useBaselineHours),
      useBaselineSchedule: String(useBaselineSchedule)
    });
    if (reportStartDate) params.set('reportStartDate', reportStartDate);
    return `${PROJECT_KPIS_URL}?${params.toString()}`;
  }, [projectId, fromMonth, toMonth, useBaselineHours, useBaselineSchedule, reportStartDate]);

  const fetchData = useCallback(async () => {
    if (!projectId) { setData(null); return; }
    setLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(buildUrl(), { headers });
      if (!res.ok) {
        const msg = res.status === 404
          ? 'API not found (404). Restart the server to pick up the project-kpis route.'
          : `HTTP ${res.status}`;
        throw new Error(msg);
      }
      setData(await res.json());
    } catch (err) {
      setError(err.message || 'Failed to load KPIs');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [projectId, buildUrl]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    if (!projectId) return;
    const interval = setInterval(async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(buildUrl(), { headers });
        if (res.ok) setData(await res.json());
      } catch (_) { /* silent */ }
    }, 30000);
    return () => clearInterval(interval);
  }, [projectId, buildUrl]);

  const cpiData = useMemo(() => data?.cpi?.byMonth ?? [], [data]);
  const spiData = useMemo(() => data?.spi?.byMonth ?? [], [data]);

  const cpiChartData = useMemo(() =>
    cpiData.map(row => ({
      month: MONTH_NAMES[(parseInt(row.month.split('-')[1], 10) || 1) - 1],
      plannedMonthly: row.plannedMonthly,
      actualMonthly: row.actualMonthly,
      cumPlanned: row.cumPlanned,
      cumActual: row.cumActual
    })),
    [cpiData]
  );

  const spiChartData = useMemo(() =>
    spiData.map(row => ({
      month: MONTH_NAMES[(parseInt(row.month.split('-')[1], 10) || 1) - 1],
      dueMonthly: row.dueMonthly,
      releasedMonthly: row.releasedMonthly,
      cumDue: row.cumDue,
      cumReleased: row.cumReleased
    })),
    [spiData]
  );

  const cpi = data?.cpi ?? {};
  const spi = data?.spi ?? {};
  const kpiCards = data?.kpiCards ?? {};
  const project = data?.project ?? {};
  const engHoursRaw = kpiCards.engineeringHours ?? {};
  const plannedHours = useBaselineHours ? (engHoursRaw.plannedBaseline ?? engHoursRaw.planned ?? 0) : (engHoursRaw.plannedReplanned ?? engHoursRaw.planned ?? 0);
  const engHours = { ...engHoursRaw, planned: plannedHours };
  const docCompletion = kpiCards.documentCompletion ?? {};
  const totalDueForSummary = useBaselineSchedule ? (spi.totalDueBaseline ?? spi.totalDue ?? 0) : (spi.totalDueReplanned ?? spi.totalDue ?? 0);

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

  const formatDate = (d) => d ? new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

  const circleGradient = (good) => good
    ? 'linear-gradient(135deg, #4caf50, #81c784)'
    : 'linear-gradient(135deg, #f44336, #ef5350)';

  const yearNavButtons = (year, setYear) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <button type="button" onClick={() => setYear(y => y - 1)} style={{ padding: '4px 10px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}>&#9664; Prev</button>
      <span style={{ fontSize: '14px', fontWeight: '600', color: '#333', minWidth: '60px', textAlign: 'center' }}>{year}</span>
      <button type="button" onClick={() => setYear(y => y + 1)} style={{ padding: '4px 10px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}>Next &#9654;</button>
    </div>
  );

  if (!projectId) {
    return (
      <div className="control-pane" style={{ height: '100%', overflow: 'auto', padding: '40px' }}>
        <div style={{ textAlign: 'center', color: '#666', fontSize: '16px' }}>Select a project to view KPIs</div>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading Project KPIs...</p>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="control-pane" style={{ height: '100%', overflow: 'auto', padding: '40px' }}>
        <div style={{ textAlign: 'center', color: '#c62828', fontSize: '16px' }}>{error}</div>
      </div>
    );
  }

  return (
    <div className="control-pane" style={{ height: '100%', overflow: 'auto' }}>
      <div className="control-section" style={{ padding: '20px', minWidth: '600px' }}>

        {/* Top bar: Controls */}
        <div style={{ marginBottom: '20px', padding: '12px 15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }} title="Hours basis for CPI (planned vs actual)">
            <span style={{ fontSize: '12px', color: '#666', fontWeight: '500', marginRight: '2px' }}>Hours:</span>
            <div style={{ display: 'inline-flex', border: '1px solid #ccc', borderRadius: '6px', overflow: 'hidden', backgroundColor: '#eee' }}>
              <button type="button" onClick={() => setUseBaselineHours(true)} style={{ padding: '6px 14px', fontSize: '13px', fontWeight: useBaselineHours ? '600' : '400', border: 'none', cursor: 'pointer', backgroundColor: useBaselineHours ? '#2e7d32' : 'transparent', color: useBaselineHours ? '#fff' : '#555', transition: 'background-color 0.2s, color 0.2s' }}>Baseline</button>
              <button type="button" onClick={() => setUseBaselineHours(false)} style={{ padding: '6px 14px', fontSize: '13px', fontWeight: useBaselineHours ? '400' : '600', border: 'none', cursor: 'pointer', backgroundColor: useBaselineHours ? 'transparent' : '#1976d2', color: useBaselineHours ? '#555' : '#fff', transition: 'background-color 0.2s, color 0.2s' }}>Replanned</button>
            </div>
            <span style={{ fontSize: '12px', color: useBaselineHours ? '#2e7d32' : '#1976d2', fontWeight: '600', marginLeft: '6px' }}>{useBaselineHours ? 'Using Baseline' : 'Using Replanned'}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }} title="Schedule basis for SPI (due dates)">
            <span style={{ fontSize: '12px', color: '#666', fontWeight: '500', marginRight: '2px' }}>Schedule:</span>
            <div style={{ display: 'inline-flex', border: '1px solid #ccc', borderRadius: '6px', overflow: 'hidden', backgroundColor: '#eee' }}>
              <button type="button" onClick={() => setUseBaselineSchedule(true)} style={{ padding: '6px 14px', fontSize: '13px', fontWeight: useBaselineSchedule ? '600' : '400', border: 'none', cursor: 'pointer', backgroundColor: useBaselineSchedule ? '#2e7d32' : 'transparent', color: useBaselineSchedule ? '#fff' : '#555', transition: 'background-color 0.2s, color 0.2s' }}>Baseline</button>
              <button type="button" onClick={() => setUseBaselineSchedule(false)} style={{ padding: '6px 14px', fontSize: '13px', fontWeight: useBaselineSchedule ? '400' : '600', border: 'none', cursor: 'pointer', backgroundColor: useBaselineSchedule ? 'transparent' : '#1976d2', color: useBaselineSchedule ? '#555' : '#fff', transition: 'background-color 0.2s, color 0.2s' }}>Replanned</button>
            </div>
            <span style={{ fontSize: '12px', color: useBaselineSchedule ? '#2e7d32' : '#1976d2', fontWeight: '600', marginLeft: '6px' }}>{useBaselineSchedule ? 'Using Baseline' : 'Using Replanned'}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <label htmlFor="reportStartDate" style={{ fontSize: '12px', color: '#666', fontWeight: '500', whiteSpace: 'nowrap' }}>Report start:</label>
            <input
              type="date"
              id="reportStartDate"
              value={reportStartDate}
              onChange={(e) => setReportStartDate(e.target.value)}
              style={{ padding: '4px 8px', border: '1px solid #ced4da', borderRadius: '4px', fontSize: '13px' }}
            />
            {reportStartDate && (
              <button type="button" onClick={() => setReportStartDate('')} style={{ padding: '2px 8px', fontSize: '12px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer', color: '#666' }} title="Clear report start date">&#10005;</button>
            )}
          </div>
        </div>

        {/* KPI Dashboard */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.kpiDashboard)} onClick={() => toggleTile('kpiDashboard')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>KPI Dashboard</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.kpiDashboard ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.kpiDashboard && (
            <div style={tileContentStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>

                {/* Project Summary */}
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: '600', color: '#333', borderBottom: '1px solid #dee2e6', paddingBottom: '8px' }}>Project Summary</h4>
                  <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
                    <tbody>
                      <tr><td style={{ padding: '4px 0', color: '#666' }}>PROJECT</td><td style={{ padding: '4px 0', textAlign: 'right' }}>{project.ProjectNumber || '—'}</td></tr>
                      <tr><td style={{ padding: '4px 0', color: '#666' }}>NAME</td><td style={{ padding: '4px 0', textAlign: 'right' }}>{project.Name || '—'}</td></tr>
                      <tr><td style={{ padding: '4px 0', color: '#666' }}>START</td><td style={{ padding: '4px 0', textAlign: 'right' }}>{formatDate(project.StartDate)}</td></tr>
                      <tr><td style={{ padding: '4px 0', color: '#666' }}>FINISH</td><td style={{ padding: '4px 0', textAlign: 'right' }}>{formatDate(project.FinishDate)}</td></tr>
                      <tr><td style={{ padding: '4px 0', color: '#666' }}>COMPLETE</td><td style={{ padding: '4px 0', textAlign: 'right', fontWeight: '600' }}>{(docCompletion.completionPct ?? 0).toFixed(1)}%</td></tr>
                    </tbody>
                  </table>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '12px' }}>
                    <div style={{ padding: '10px', background: '#f0f0f0', borderRadius: '6px', textAlign: 'center' }}>
                      <div style={{ fontSize: '11px', color: '#666', marginBottom: '4px' }}>Hours (Actual / Planned) · <span style={{ color: useBaselineHours ? '#2e7d32' : '#1976d2', fontWeight: '600' }}>{useBaselineHours ? 'Baseline' : 'Replanned'}</span></div>
                      <div style={{ fontSize: '15px', fontWeight: '600', color: '#333' }}>{(engHours.actual ?? 0).toLocaleString()} / {(engHours.planned ?? 0).toLocaleString()}</div>
                      <div style={{ fontSize: '14px', fontWeight: '700', color: (engHours.planned ?? 0) > 0 && (engHours.actual ?? 0) > (engHours.planned ?? 0) ? '#f44336' : '#4caf50', marginTop: '2px' }}>{(engHours.planned ?? 0) > 0 ? ((engHours.actual / engHours.planned) * 100).toFixed(1) : '0.0'}%</div>
                    </div>
                    <div style={{ padding: '10px', background: '#f0f0f0', borderRadius: '6px', textAlign: 'center' }}>
                      <div style={{ fontSize: '11px', color: '#666', marginBottom: '4px' }}>Documents (Released / Due) · <span style={{ color: useBaselineSchedule ? '#2e7d32' : '#1976d2', fontWeight: '600' }}>{useBaselineSchedule ? 'Baseline' : 'Replanned'}</span></div>
                      <div style={{ fontSize: '15px', fontWeight: '600', color: '#333' }}>{spi.totalReleased ?? 0} / {totalDueForSummary}</div>
                      <div style={{ fontSize: '14px', fontWeight: '700', color: '#1976d2', marginTop: '2px' }}>{totalDueForSummary > 0 ? (((spi.totalReleased ?? 0) / totalDueForSummary) * 100).toFixed(1) : '0.0'}%</div>
                    </div>
                  </div>
                </div>

                {/* CPI Circle */}
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Cost Performance Index</h4>
                  <div style={{ fontSize: '13px', color: '#888', textAlign: 'center', marginBottom: '8px' }}>Earned Value / Actual Cost · <span style={{ color: useBaselineHours ? '#2e7d32' : '#1976d2', fontWeight: '600' }}>{useBaselineHours ? 'Baseline' : 'Replanned'}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '15px' }}>
                    <div style={{ width: '120px', height: '120px', borderRadius: '50%', background: cpi.current != null ? circleGradient(cpi.current >= 1.0) : 'linear-gradient(135deg, #9e9e9e, #bdbdbd)', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: '#fff', boxShadow: '0 4px 15px rgba(0,0,0,0.15)' }}>
                      <div style={{ fontSize: '28px', fontWeight: '700' }}>{cpi.current != null ? cpi.current.toFixed(2) : '—'}</div>
                      <div style={{ fontSize: '13px', opacity: 0.9 }}>CPI</div>
                      <div style={{ fontSize: '13px', opacity: 0.8 }}>{cpi.current != null ? (cpi.current >= 1.0 ? 'ON BUDGET' : 'OVER BUDGET') : 'NO DATA'}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-around', textAlign: 'center' }}>
                    <div><div style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>{(engHours.planned ?? 0).toLocaleString()}</div><div style={{ fontSize: '13px', color: '#666' }}>Planned (hrs)</div></div>
                    <div><div style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>{(engHours.actual ?? 0).toLocaleString()}</div><div style={{ fontSize: '13px', color: '#666' }}>Actual (hrs)</div></div>
                  </div>
                </div>

                {/* SPI Circle */}
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Schedule Performance Index</h4>
                  <div style={{ fontSize: '13px', color: '#888', textAlign: 'center', marginBottom: '8px' }}>Documents released / Documents due · <span style={{ color: useBaselineSchedule ? '#2e7d32' : '#1976d2', fontWeight: '600' }}>{useBaselineSchedule ? 'Baseline' : 'Replanned'}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '15px' }}>
                    <div style={{ width: '120px', height: '120px', borderRadius: '50%', background: spi.current != null ? circleGradient(spi.current >= 1.0) : 'linear-gradient(135deg, #9e9e9e, #bdbdbd)', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: '#fff', boxShadow: '0 4px 15px rgba(0,0,0,0.15)' }}>
                      <div style={{ fontSize: '28px', fontWeight: '700' }}>{spi.current != null ? spi.current.toFixed(2) : '—'}</div>
                      <div style={{ fontSize: '13px', opacity: 0.9 }}>SPI</div>
                      <div style={{ fontSize: '13px', opacity: 0.8 }}>{spi.current != null ? (spi.current >= 1.0 ? 'ON SCHEDULE' : 'BEHIND') : 'NO DATA'}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-around', textAlign: 'center' }}>
                    <div><div style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>{spi.totalReleased ?? 0}</div><div style={{ fontSize: '13px', color: '#666' }}>Released</div></div>
                    <div><div style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>{spi.totalDue ?? 0}</div><div style={{ fontSize: '13px', color: '#666' }}>Due</div></div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '15px', padding: '10px', background: '#f0f0f0', borderRadius: '6px', marginTop: '10px' }}>
                    <div style={{ textAlign: 'center' }}><div style={{ fontSize: '14px', fontWeight: '600', color: '#4caf50' }}>{spi.totalOnTime ?? 0}</div><div style={{ fontSize: '13px', color: '#666' }}>On Time</div></div>
                    <div style={{ textAlign: 'center' }}><div style={{ fontSize: '14px', fontWeight: '600', color: '#f44336' }}>{spi.totalLate ?? 0}</div><div style={{ fontSize: '13px', color: '#666' }}>Late</div></div>
                  </div>
                </div>

              </div>
            </div>
          )}
        </div>

        {/* CPI S-Curve */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.cpiCurve)} onClick={() => toggleTile('cpiCurve')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>CPI — Hours S-Curve</span>
              <span style={{ fontSize: '12px', color: '#666' }}>(Planned vs Actual Hours)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.cpiCurve ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.cpiCurve && (
            <div style={tileContentStyle}>
              <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
                  <h4 style={{ margin: 0, fontSize: '14px', color: '#495057' }}>Monthly Hours & Cumulative Progress</h4>
                  {yearNavButtons(chartYear, setChartYear)}
                </div>
                {cpiChartData.length > 0 ? (
                  <ChartComponent id="cpiChart" primaryXAxis={{ valueType: 'Category', title: 'Month' }} primaryYAxis={{ minimum: 0, title: 'Hours' }} legendSettings={{ visible: true, position: 'Top' }} tooltip={{ enable: true }} height="320px">
                    <Inject services={[ColumnSeries, SplineSeries, Category, Legend, Tooltip]} />
                    <SeriesCollectionDirective>
                      <SeriesDirective dataSource={cpiChartData} xName="month" yName="plannedMonthly" type="Column" name="Planned (monthly)" fill="#1976d2" />
                      <SeriesDirective dataSource={cpiChartData} xName="month" yName="actualMonthly" type="Column" name="Actual (monthly)" fill="#ff9800" />
                      <SeriesDirective dataSource={cpiChartData} xName="month" yName="cumPlanned" type="Spline" splineType="Monotonic" name="Cumulative planned" width={2} marker={{ visible: true, width: 6, height: 6 }} fill="#2e7d32" />
                      <SeriesDirective dataSource={cpiChartData} xName="month" yName="cumActual" type="Spline" splineType="Monotonic" name="Cumulative actual" width={2} marker={{ visible: true, width: 6, height: 6 }} fill="#7b1fa2" />
                    </SeriesCollectionDirective>
                  </ChartComponent>
                ) : (
                  <div style={{ height: '200px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999' }}>No data for selected period</div>
                )}
              </div>

              {/* CPI Summary */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginTop: '15px' }}>
                <div style={{ padding: '12px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: '#333' }}>{(cpi.totalPlanned ?? 0).toLocaleString()}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Planned Hours</div>
                </div>
                <div style={{ padding: '12px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: '#333' }}>{(cpi.totalActual ?? 0).toLocaleString()}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Actual Hours</div>
                </div>
                <div style={{ padding: '12px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: '#333' }}>{(cpi.totalEarned ?? 0).toLocaleString()}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Earned Hours</div>
                </div>
                <div style={{ padding: '12px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: cpi.current != null && cpi.current >= 1.0 ? '#4caf50' : '#f44336' }}>{cpi.current != null ? cpi.current.toFixed(2) : '—'}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>CPI</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* SPI S-Curve */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.spiCurve)} onClick={() => toggleTile('spiCurve')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>SPI — Schedule S-Curve</span>
              <span style={{ fontSize: '12px', color: '#666' }}>(Documents Due vs Released)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.spiCurve ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.spiCurve && (
            <div style={tileContentStyle}>
              <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
                  <h4 style={{ margin: 0, fontSize: '14px', color: '#495057' }}>Monthly Documents & Cumulative Progress</h4>
                  {yearNavButtons(chartYear, setChartYear)}
                </div>
                {spiChartData.length > 0 ? (
                  <ChartComponent id="spiChart" primaryXAxis={{ valueType: 'Category', title: 'Month' }} primaryYAxis={{ minimum: 0, interval: 1, title: 'Count' }} legendSettings={{ visible: true, position: 'Top' }} tooltip={{ enable: true }} height="320px">
                    <Inject services={[ColumnSeries, SplineSeries, Category, Legend, Tooltip]} />
                    <SeriesCollectionDirective>
                      <SeriesDirective dataSource={spiChartData} xName="month" yName="dueMonthly" type="Column" name="Due (monthly)" fill="#1976d2" />
                      <SeriesDirective dataSource={spiChartData} xName="month" yName="releasedMonthly" type="Column" name="Released (monthly)" fill="#ff9800" />
                      <SeriesDirective dataSource={spiChartData} xName="month" yName="cumDue" type="Spline" splineType="Monotonic" name="Cumulative due" width={2} marker={{ visible: true, width: 6, height: 6 }} fill="#2e7d32" />
                      <SeriesDirective dataSource={spiChartData} xName="month" yName="cumReleased" type="Spline" splineType="Monotonic" name="Cumulative released" width={2} marker={{ visible: true, width: 6, height: 6 }} fill="#7b1fa2" />
                    </SeriesCollectionDirective>
                  </ChartComponent>
                ) : (
                  <div style={{ height: '200px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999' }}>No data for selected period</div>
                )}
              </div>

              {/* SPI Summary */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginTop: '15px' }}>
                <div style={{ padding: '12px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: '#333' }}>{spi.totalDue ?? 0}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Documents Due</div>
                </div>
                <div style={{ padding: '12px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: '#333' }}>{spi.totalReleased ?? 0}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Documents Released</div>
                </div>
                <div style={{ padding: '12px', background: '#e8f5e9', borderRadius: '6px', border: '1px solid #c8e6c9', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: '#4caf50' }}>{spi.totalOnTime ?? 0}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>On Time</div>
                </div>
                <div style={{ padding: '12px', background: '#ffebee', borderRadius: '6px', border: '1px solid #ffcdd2', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', fontWeight: '700', color: '#f44336' }}>{spi.totalLate ?? 0}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Late</div>
                </div>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

export default KPIs;
