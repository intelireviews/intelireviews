import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { GridComponent, ColumnsDirective, ColumnDirective, Inject, Toolbar, Resize, VirtualScroll } from '@syncfusion/ej2-react-grids';
import { ChartComponent, SeriesCollectionDirective, SeriesDirective, Inject as ChartInject, StackingColumnSeries, Category, Legend, Tooltip } from '@syncfusion/ej2-react-charts';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import ActualHoursUserFilterModal from './ActualHoursUserFilterModal';
import { useTimeControlFilter } from '../context/TimeControlFilterContext';

import './EngineeringCapacity.css';

const CAPACITY_API = `${API_BASE_URL}/api/engineering-capacity`;
const FULL_CAPACITY_HRS = 160;
const HRS_PER_YEAR = 1920;  // 8 hrs/day × 5 days/week × 48 weeks (52 - 4 vacation)
function CapacityTooltipContent() {
  return (
    <div style={{ padding: '4px 0', lineHeight: 1.5 }}>
      <div style={{ marginBottom: 6 }}>Capacity: 1,920 hrs/yr (8h×5d×48w)</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
        <span style={{ display: 'inline-block', width: 10, height: 10, backgroundColor: '#1976d2', borderRadius: 1, flexShrink: 0 }} />
        <span>This project</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ display: 'inline-block', width: 10, height: 10, backgroundColor: '#ff9800', borderRadius: 1, flexShrink: 0 }} />
        <span>Other projects</span>
      </div>
    </div>
  );
}

function CapacityTooltip({ children }) {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  const handleEnter = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setPos({
      top: rect.top - 6,
      left: rect.left,
      width: rect.width,
    });
    setShow(true);
  };

  const handleLeave = () => setShow(false);

  const tooltipEl = show && (
    <div
      className="capacity-custom-tooltip"
      style={{
        position: 'fixed',
        bottom: `calc(100vh - ${pos.top}px + 6px)`,
        left: pos.left,
        padding: '8px 12px',
        background: '#fff',
        border: '1px solid #ccc',
        borderRadius: 4,
        boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
        fontSize: 12,
        color: '#333',
        zIndex: 100001,
        pointerEvents: 'none',
        transform: 'translateY(-100%)',
      }}
    >
      <CapacityTooltipContent />
    </div>
  );

  return (
    <div
      style={{ position: 'relative', display: 'inline-flex', cursor: 'default' }}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      {children}
      {tooltipEl && createPortal(tooltipEl, document.body)}
    </div>
  );
}
const PLANNED_OVER_HRS = 135;  // planned > 135 → red cell
const WARN_THRESHOLD = 1.05;  // 105%
const OVER_THRESHOLD = 1.15;  // 115%

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatPeriod(startMonth) {
  const [y, m] = startMonth.split('-').map(Number);
  const endMonth = addMonths(startMonth, 11);
  const [endY, endM] = endMonth.split('-').map(Number);
  const startLabel = `${MONTH_LABELS[m - 1]} ${y}`;
  const endLabel = `${MONTH_LABELS[endM - 1]} ${endY}`;
  return `${startLabel} – ${endLabel}`;
}

function addMonths(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  let newM = m + delta;
  let newY = y;
  while (newM > 12) {
    newM -= 12;
    newY += 1;
  }
  while (newM < 1) {
    newM += 12;
    newY -= 1;
  }
  return `${newY}-${String(newM).padStart(2, '0')}`;
}

function getCellClass(hours) {
  if (hours == null || hours <= 0) return '';
  const pct = hours / FULL_CAPACITY_HRS;
  if (pct >= OVER_THRESHOLD) return 'capacity-cell-over';
  if (pct >= WARN_THRESHOLD) return 'capacity-cell-warn';
  return 'capacity-cell-ok';
}

function EngineeringCapacity({ projectId }) {
  const { excludedUserEmails, setExcludedUserEmails } = useTimeControlFilter();
  const now = new Date();
  const defaultStart = `${now.getFullYear()}-01`;
  const [startMonth, setStartMonth] = useState(defaultStart);
  const [activeTab, setActiveTab] = useState('table');
  const [useBaseline, setUseBaseline] = useState(false);
  const [apiData, setApiData] = useState({ users: [], monthKeys: [] });
  const [isLoading, setIsLoading] = useState(false);
  const [notification, setNotification] = useState(null);
  const [showUserFilterModal, setShowUserFilterModal] = useState(false);

  const fromMonth = startMonth;
  const toMonth = addMonths(startMonth, 11);

  const fetchCapacity = useCallback(async () => {
    if (!projectId) {
      setApiData({ users: [], monthKeys: [] });
      return;
    }
    try {
      setIsLoading(true);
      const url = `${CAPACITY_API}?projectId=${projectId}&fromMonth=${fromMonth}&toMonth=${toMonth}&useBaseline=${useBaseline}`;
      const res = await fetch(url, { headers: await getAuthHeaders() });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setApiData(data);
    } catch (err) {
      setNotification({ message: 'Failed to load capacity: ' + err.message, type: 'error' });
      setApiData({ users: [], monthKeys: [] });
    } finally {
      setIsLoading(false);
    }
  }, [projectId, fromMonth, toMonth, useBaseline]);

  useEffect(() => {
    fetchCapacity();
  }, [fetchCapacity]);

  const filteredUsers = useMemo(() => {
    if (!excludedUserEmails || excludedUserEmails.length === 0) return apiData.users;
    const set = new Set(excludedUserEmails.map((e) => String(e).toLowerCase()));
    return apiData.users.filter((u) => {
      const email = String(u.userEmail || '').toLowerCase();
      return !email || !set.has(email);
    });
  }, [apiData.users, excludedUserEmails]);

  const gridData = useMemo(() => {
    const rows = [];
    const { monthKeys } = apiData;
    for (const user of filteredUsers) {
      const months = user.months || {};
      const rawMonths = {};
      let sumPlanned = 0;
      let sumActual = 0;
      for (const k of monthKeys) {
        const m = months[k] || { planned: 0, actual: 0 };
        rawMonths[k] = m;
        sumPlanned += m.planned || 0;
        sumActual += m.actual || 0;
      }
      const thisProjectHours = Math.max(sumPlanned, sumActual);
      const otherProjectHours = user.otherProjectsPlanned ?? 0;
      const row = {
        Resource: user.displayName || 'Unknown',
        Capacity: thisProjectHours + otherProjectHours,
        _userEmail: user.userEmail,
        _rawMonths: rawMonths,
        _thisProjectPlanned: thisProjectHours,
        _otherProjectsPlanned: otherProjectHours,
      };
      rows.push(row);
    }
    return rows;
  }, [filteredUsers, apiData.monthKeys]);

  const chartData = useMemo(() => {
    const { monthKeys } = apiData;
    return monthKeys.map((k) => {
      const [y, m] = k.split('-').map(Number);
      const label = `${MONTH_LABELS[m - 1]} ${y}`;
      const point = { x: label };
      filteredUsers.forEach((user, idx) => {
        const months = user.months || {};
        const data = months[k] || { planned: 0, actual: 0 };
        point[`p${idx}`] = Math.round((data.planned || 0) * 100) / 100;
        point[`a${idx}`] = Math.round((data.actual || 0) * 100) / 100;
      });
      return point;
    });
  }, [filteredUsers, apiData.monthKeys]);

  const chartSeries = useMemo(() => {
    const plannedColors = ['#1976d2', '#42a5f5', '#1e88e5', '#64b5f6', '#0d47a1'];
    const actualColors = ['#ff9800', '#ffb74d', '#fb8c00', '#ffa726', '#e65100'];
    const series = [];
    filteredUsers.forEach((user, idx) => {
      const name = user.displayName || 'Unknown';
      series.push(
        <SeriesDirective key={`p${idx}`} dataSource={chartData} xName="x" yName={`p${idx}`} name={`${name} (Planned)`} type="StackingColumn" fill={plannedColors[idx % plannedColors.length]} stackingGroup="Planned" />,
        <SeriesDirective key={`a${idx}`} dataSource={chartData} xName="x" yName={`a${idx}`} name={`${name} (Actual)`} type="StackingColumn" fill={actualColors[idx % actualColors.length]} stackingGroup="Actual" />
      );
    });
    return series;
  }, [filteredUsers, chartData]);

  const capacityCellStyle = { textAlign: 'right', lineHeight: 1.4 };
  const totalCellRowStyle = { display: 'flex', justifyContent: 'space-between', lineHeight: 1.4, gap: '8px' };

  const totalCellTemplate = (props) => {
    const raw = props._rawMonths || {};
    let p = 0, a = 0;
    Object.values(raw).forEach((m) => { p += m.planned || 0; a += m.actual || 0; });
    const pVal = (Math.round(p * 100) / 100).toFixed(2);
    const aVal = (Math.round(a * 100) / 100).toFixed(2);
    return (
      <div style={capacityCellStyle}>
        <div>{pVal}</div>
        <div>{aVal}</div>
      </div>
    );
  };

  const capacityBarTemplate = (props) => {
    let sumPlanned = 0;
    let sumActual = 0;
    const raw = props._rawMonths || {};
    Object.values(raw).forEach((m) => {
      sumPlanned += m.planned || 0;
      sumActual += m.actual || 0;
    });
    const otherProj = props._otherProjectsPlanned ?? 0;
    const totalPlanned = sumPlanned + otherProj;
    const maxCap = HRS_PER_YEAR;
    const pctPlannedThis = Math.min(1, sumPlanned / maxCap);
    const pctPlannedOther = Math.min(1 - pctPlannedThis, otherProj / maxCap);
    const pctActual = Math.min(1, sumActual / maxCap);
    const pVal = (Math.round(totalPlanned * 100) / 100).toFixed(2);
    const aVal = (Math.round(sumActual * 100) / 100).toFixed(2);
    return (
      <CapacityTooltip>
        <div className="capacity-bar-cell capacity-bar-dual">
          <div style={totalCellRowStyle}>
            <span>Planned</span>
            <div className="capacity-bar-mini-row">
              <div className="capacity-bar-track capacity-bar-track-small">
                {pctPlannedThis > 0 && (
                  <div className="capacity-bar-this" style={{ width: `${pctPlannedThis * 100}%`, minWidth: pctPlannedThis > 0.02 ? 2 : 0 }} title={`This project: ${Math.round(sumPlanned)} hrs`} />
                )}
                {pctPlannedOther > 0 && (
                  <div className="capacity-bar-other" style={{ width: `${pctPlannedOther * 100}%`, minWidth: pctPlannedOther > 0.02 ? 2 : 0 }} title={`Other projects: ${Math.round(otherProj)} hrs`} />
                )}
              </div>
              <span style={{ minWidth: 40, textAlign: 'right' }}>{pVal}</span>
            </div>
          </div>
          <div style={totalCellRowStyle}>
            <span>Actual</span>
            <div className="capacity-bar-mini-row">
              <div className="capacity-bar-track capacity-bar-track-small">
                {pctActual > 0 && (
                  <div className="capacity-bar-this" style={{ width: `${pctActual * 100}%`, minWidth: pctActual > 0.02 ? 2 : 0 }} title={`Actual (this project): ${aVal} hrs`} />
                )}
              </div>
              <span style={{ minWidth: 40, textAlign: 'right' }}>{aVal}</span>
            </div>
          </div>
        </div>
      </CapacityTooltip>
    );
  };

  const monthCellTemplate = (monthKey) => (props) => {
    const m = props._rawMonths?.[monthKey] || { planned: 0, actual: 0 };
    const p = m.planned ?? 0;
    const a = m.actual ?? 0;
    return (
      <div style={capacityCellStyle}>
        <div>{(Math.round(p * 100) / 100).toFixed(2)}</div>
        <div>{(Math.round(a * 100) / 100).toFixed(2)}</div>
      </div>
    );
  };

  const queryCellInfo = (args) => {
    const field = args.column?.field;
    if (!field || field === 'Resource' || field === 'Capacity') return;
    let hrs = 0;
    let planned = 0;
    let isMonthColumn = false;
    if (field === 'Total') {
      const raw = args.data?._rawMonths || {};
      let sumP = 0, sumA = 0;
      Object.values(raw).forEach((m) => {
        sumP += m.planned || 0;
        sumA += m.actual || 0;
      });
      hrs = Math.max(sumP, sumA);
    } else if (args.data?._rawMonths?.[field]) {
      const m = args.data._rawMonths[field];
      hrs = Math.max(m.planned || 0, m.actual || 0);
      planned = m.planned || 0;
      isMonthColumn = true;
    }
    if (isMonthColumn && planned > PLANNED_OVER_HRS) {
      args.cell.classList.add('capacity-cell-planned-over');
    } else {
      const cls = getCellClass(hrs);
      if (cls) args.cell.classList.add(cls);
    }
  };

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  if (!projectId) {
    return (
      <div className="control-pane">
        <div className="engineering-capacity-page">
          <div className="control-section" style={{ padding: '20px' }}>
            <div style={{ padding: '12px 16px', background: '#f5f7fa', borderRadius: '4px', color: '#555' }}>
              Select a project to view engineering capacity.
            </div>
          </div>
        </div>
      </div>
    );
  }

  const capacityHeaderTemplate = () => (
    <CapacityTooltip><span>Capacity</span></CapacityTooltip>
  );

  const columns = [
    <ColumnDirective key="Resource" field="Resource" headerText="Resource" width="180" />,
    <ColumnDirective
      key="Capacity"
      field="Capacity"
      headerText="Capacity"
      width="180"
      headerTemplate={capacityHeaderTemplate}
      template={capacityBarTemplate}
    />,
    <ColumnDirective key="Total" field="Total" headerText="Total" width="180" template={totalCellTemplate} />,
    ...apiData.monthKeys.map((k) => {
      const [y, m] = k.split('-').map(Number);
      const label = `${MONTH_LABELS[m - 1]} ${y}`;
      return (
        <ColumnDirective
          key={k}
          field={k}
          headerText={label}
          width="110"
          template={monthCellTemplate(k)}
        />
      );
    }),
  ];

  const toolbar = [
    { text: 'Refresh', tooltipText: 'Refresh data', id: 'Refresh', prefixIcon: 'e-refresh' },
    { text: 'Exclude Users', tooltipText: 'Exclude users from hours and capacity calculations', id: 'FilterUsers', prefixIcon: 'e-people' },
  ];

  return (
    <div className="control-pane">
      <div className="engineering-capacity-page">
        <div className="control-section" style={{ padding: '20px', display: 'flex', flexDirection: 'column', height: '100%' }}>
          {notification && (
            <div
              style={{
                padding: '8px 12px',
                marginBottom: '12px',
                borderRadius: '4px',
                background: notification.type === 'error' ? '#ffebee' : '#e8f5e9',
                color: notification.type === 'error' ? '#c62828' : '#2e7d32',
              }}
            >
              {notification.message}
            </div>
          )}

          <div className="period-controls">
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => setActiveTab('table')}
                style={{
                  padding: '6px 14px',
                  fontSize: '13px',
                  border: '1px solid #ccc',
                  borderRadius: '4px',
                  background: activeTab === 'table' ? '#1976d2' : '#fff',
                  color: activeTab === 'table' ? '#fff' : '#333',
                  cursor: 'pointer',
                }}
              >
                Table
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('chart')}
                style={{
                  padding: '6px 14px',
                  fontSize: '13px',
                  border: '1px solid #ccc',
                  borderRadius: '4px',
                  background: activeTab === 'chart' ? '#1976d2' : '#fff',
                  color: activeTab === 'chart' ? '#fff' : '#333',
                  cursor: 'pointer',
                }}
              >
              Chart
            </button>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => setUseBaseline(true)}
                style={{
                  padding: '6px 14px',
                  fontSize: '13px',
                  border: '1px solid #ccc',
                  borderRadius: '4px',
                  background: useBaseline ? '#1976d2' : '#fff',
                  color: useBaseline ? '#fff' : '#333',
                  cursor: 'pointer',
                }}
              >
                Baseline
              </button>
              <button
                type="button"
                onClick={() => setUseBaseline(false)}
                style={{
                  padding: '6px 14px',
                  fontSize: '13px',
                  border: '1px solid #ccc',
                  borderRadius: '4px',
                  background: !useBaseline ? '#1976d2' : '#fff',
                  color: !useBaseline ? '#fff' : '#333',
                  cursor: 'pointer',
                }}
              >
                Replanned
              </button>
            </div>
            <button
              type="button"
              onClick={() => setStartMonth((s) => addMonths(s, -12))}
              style={{ padding: '6px 12px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}
            >
              &#9664; Prev
            </button>
            <span className="period-label">{formatPeriod(startMonth)}</span>
            <button
              type="button"
              onClick={() => setStartMonth((s) => addMonths(s, 12))}
              style={{ padding: '6px 12px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}
            >
              Next &#9654;
            </button>
            <button
              type="button"
              onClick={() => { fetchCapacity(); showNotification('Data refreshed.', 'success'); }}
              style={{ padding: '6px 12px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setShowUserFilterModal(true)}
              style={{ padding: '6px 12px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}
            >
              Exclude Users
            </button>
          </div>

          {isLoading && (
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255,255,255,0.7)',
                zIndex: 1000,
              }}
            >
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  border: '3px solid #e0e0e0',
                  borderTopColor: '#1976d2',
                  borderRadius: '50%',
                  animation: 'spin 0.8s linear infinite',
                }}
              />
            </div>
          )}

          {activeTab === 'table' && (
            <div className="capacity-grid-wrap">
              <GridComponent
                dataSource={gridData}
                height="100%"
                enableVirtualization={true}
                enableVirtualMaskRow={true}
                queryCellInfo={queryCellInfo}
                toolbar={toolbar}
                toolbarClick={(args) => {
                  if (args.item?.id === 'Refresh') {
                    fetchCapacity();
                    showNotification('Data refreshed.', 'success');
                  }
                  if (args.item?.id === 'FilterUsers') {
                    setShowUserFilterModal(true);
                  }
                }}
                allowResizing={true}
              >
                <ColumnsDirective>{columns}</ColumnsDirective>
                <Inject services={[Toolbar, Resize, VirtualScroll]} />
              </GridComponent>
            </div>
          )}

          {activeTab === 'chart' && (
            <div style={{ flex: 1, minHeight: 400, padding: '16px 0' }}>
              <div style={{ marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '13px', color: '#555' }}>
                  Hours per resource by month: {formatPeriod(startMonth)}
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '16px', marginLeft: 'auto' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#555' }}>
                    <span style={{ width: 12, height: 12, borderRadius: 2, backgroundColor: '#1976d2' }} />
                    Planned
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#555' }}>
                    <span style={{ width: 12, height: 12, borderRadius: 2, backgroundColor: '#ff9800' }} />
                    Actual
                  </span>
                </span>
              </div>
              <ChartComponent
                id="capacityChart"
                primaryXAxis={{ valueType: 'Category', title: 'Month', labelIntersectAction: 'Rotate45' }}
                primaryYAxis={{ minimum: 0, title: 'Hours', interval: 40 }}
                legendSettings={{ visible: false }}
                tooltip={{ enable: true }}
                height="400px"
              >
                <ChartInject services={[StackingColumnSeries, Category, Legend, Tooltip]} />
                <SeriesCollectionDirective>
                  {chartSeries}
                </SeriesCollectionDirective>
              </ChartComponent>
            </div>
          )}

          <ActualHoursUserFilterModal
            isOpen={showUserFilterModal}
            onClose={() => setShowUserFilterModal(false)}
            actualHoursData={apiData.users.map((u) => {
              const months = u.months || {};
              let totalActual = 0;
              Object.values(months).forEach((m) => { totalActual += m.actual || 0; });
              return { UserEmail: u.userEmail, HoursSpent: totalActual };
            })}
            excludedUserEmails={excludedUserEmails}
            onApply={async (emails) => {
              try {
                await setExcludedUserEmails(emails);
                if (!emails || emails.length === 0) {
                  showNotification('No users excluded.', 'success');
                } else {
                  showNotification(`${emails.length} user${emails.length !== 1 ? 's' : ''} excluded.`, 'success');
                }
              } catch (err) {
                showNotification(err.message || 'Failed to save filter.');
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}

export default EngineeringCapacity;
