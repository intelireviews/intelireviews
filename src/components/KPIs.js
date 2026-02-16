import React, { useState, useEffect } from 'react';
import { ChartComponent, SeriesCollectionDirective, SeriesDirective, Inject, Legend, Category, Tooltip, DataLabel, LineSeries, SplineSeries, SplineAreaSeries } from '@syncfusion/ej2-react-charts';
import { DatePickerComponent } from '@syncfusion/ej2-react-calendars';

function KPIs() {
  const [startDate, setStartDate] = useState(new Date('2024-01-01'));
  const [endDate, setEndDate] = useState(new Date('2024-12-31'));
  const [chartData, setChartData] = useState([]);
  const [expandedTiles, setExpandedTiles] = useState({
    kpiDashboard: true,
    sCurves: false
  });

  const toggleTile = (tileName) => {
    setExpandedTiles(prev => ({
      ...prev,
      [tileName]: !prev[tileName]
    }));
  };

  // Generate S-curve data based on selected period
  useEffect(() => {
    generateChartData();
  }, [startDate, endDate]);

  const generateChartData = () => {
    const data = [];
    const currentDate = new Date(startDate);
    const endDateObj = new Date(endDate);
    
    // Generate monthly data points
    const currentMonth = new Date(currentDate);
    let monthIndex = 0;
    
    while (currentMonth <= endDateObj) {
      // Calculate progress percentage (0-100%) based on months elapsed
      const totalMonths = Math.ceil((endDateObj - startDate) / (1000 * 60 * 60 * 24 * 30.44)); // Average days per month
      const progress = Math.min(100, (monthIndex / totalMonths) * 100);
      
      // S-curve calculation (sigmoid function) - cumulative, only goes up
      const sCurveProgress = 100 / (1 + Math.exp(-0.15 * (progress - 50)));
      
      // Generate cumulative data with some realistic variance
      // Planned progress follows S-curve
      const plannedHoursProgress = Math.max(0, Math.min(100, sCurveProgress));
      const plannedSubmittalProgress = Math.max(0, Math.min(100, sCurveProgress));
      
      // Current progress can be ahead or behind planned, but still cumulative
      const variance = (Math.random() - 0.5) * 20; // -10% to +10% variance
      const currentHoursProgress = Math.max(0, Math.min(100, plannedHoursProgress + variance));
      const currentSubmittalProgress = Math.max(0, Math.min(100, plannedSubmittalProgress + variance * 0.8));
      
      // Ensure cumulative nature - current can't be less than previous month
      if (data.length > 0) {
        const prevData = data[data.length - 1];
        const currentHoursProgressCumulative = Math.max(prevData.currentHoursProgress, currentHoursProgress);
        const currentSubmittalProgressCumulative = Math.max(prevData.currentSubmittalProgress, currentSubmittalProgress);
        
        data.push({
          month: currentMonth.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
          date: currentMonth.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          plannedHoursProgress: Math.round(plannedHoursProgress * 10) / 10,
          currentHoursProgress: Math.round(currentHoursProgressCumulative * 10) / 10,
          plannedSubmittalProgress: Math.round(plannedSubmittalProgress * 10) / 10,
          currentSubmittalProgress: Math.round(currentSubmittalProgressCumulative * 10) / 10,
          plannedHours: Math.round(plannedHoursProgress * 1600 / 100), // Total planned hours: 1600
          currentHours: Math.round(currentHoursProgressCumulative * 1600 / 100),
          plannedSubmittals: Math.round(plannedSubmittalProgress * 50 / 100), // Total planned submittals: 50
          currentSubmittals: Math.round(currentSubmittalProgressCumulative * 50 / 100)
        });
      } else {
        data.push({
          month: currentMonth.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
          date: currentMonth.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          plannedHoursProgress: Math.round(plannedHoursProgress * 10) / 10,
          currentHoursProgress: Math.round(currentHoursProgress * 10) / 10,
          plannedSubmittalProgress: Math.round(plannedSubmittalProgress * 10) / 10,
          currentSubmittalProgress: Math.round(currentSubmittalProgress * 10) / 10,
          plannedHours: Math.round(plannedHoursProgress * 1600 / 100),
          currentHours: Math.round(currentHoursProgress * 1600 / 100),
          plannedSubmittals: Math.round(plannedSubmittalProgress * 50 / 100),
          currentSubmittals: Math.round(currentSubmittalProgress * 50 / 100)
        });
      }
      
      // Move to next month
      currentMonth.setMonth(currentMonth.getMonth() + 1);
      monthIndex++;
    }
    
    // Ensure we have at least 2 data points
    if (data.length < 2) {
      data.push({
        month: startDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        date: startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        plannedHoursProgress: 0,
        currentHoursProgress: 0,
        plannedSubmittalProgress: 0,
        currentSubmittalProgress: 0,
        plannedHours: 0,
        currentHours: 0,
        plannedSubmittals: 0,
        currentSubmittals: 0
      });
      data.push({
        month: endDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        date: endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        plannedHoursProgress: 100,
        currentHoursProgress: 95,
        plannedSubmittalProgress: 100,
        currentSubmittalProgress: 90,
        plannedHours: 1600,
        currentHours: 1520,
        plannedSubmittals: 50,
        currentSubmittals: 45
      });
    }
    
    setChartData(data);
  };

  const primaryXAxis = {
    valueType: 'Category',
    title: 'Time Period',
    labelIntersectAction: 'Rotate45'
  };

  const primaryYAxis = {
    title: 'Progress (%)',
    minimum: 0,
    maximum: 100,
    interval: 20
  };

  const legendSettings = {
    visible: true,
    position: 'Top'
  };

  const tooltip = {
    enable: true,
    shared: true,
    format: '{series.name}: {point.y}%'
  };

  const marker = {
    visible: true,
    height: 6,
    width: 6
  };

  // Placeholder KPI data
  const kpiData = {
    projectSummary: {
      projectManager: 'John Smith',
      start: '2024-01-15',
      finish: '2024-12-31',
      duration: '350 day(s)',
      complete: '42%',
      budget: '$62,600.00',
      goal: 'Complete plant modernization'
    },
    resourceAllocation: {
      overallocated: { value: 14, people: 200 },
      normally: { value: 70, people: 900 },
      underallocated: { value: 20, people: 115 }
    },
    costBudget: {
      actual: 46000,
      planned: 47000,
      budget: 65000
    },
    tasks: {
      onTime: 60,
      late: 25,
      early: 15
    },
    resourceTasks: {
      resources: 65,
      rate: 14,
      other: 21
    },
    projectComplete: 55
  };

  // Expandable tile header style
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

  return (
    <div className='control-pane' style={{ height: '100%', overflow: 'auto' }}>
      <div className='control-section' style={{ padding: '20px', minWidth: '600px' }}>
        
        {/* KPI Dashboard - Single Expandable Panel */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.kpiDashboard)} onClick={() => toggleTile('kpiDashboard')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>KPI Dashboard</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({kpiData.projectSummary.complete} Complete | ${(kpiData.costBudget.actual / 1000).toFixed(0)}K Budget)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.kpiDashboard ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.kpiDashboard && (
            <div style={tileContentStyle}>
              {/* Grid Layout for KPI Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
                
                {/* Project Summary Card */}
                <div style={{ padding: '15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef' }}>
                  <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: '600', color: '#333', borderBottom: '1px solid #dee2e6', paddingBottom: '8px' }}>Project Summary</h4>
                  <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
                    <tbody>
                      <tr><td style={{ padding: '4px 0', color: '#666' }}>PROJECT MANAGER</td><td style={{ padding: '4px 0', textAlign: 'right' }}>{kpiData.projectSummary.projectManager}</td></tr>
                      <tr><td style={{ padding: '4px 0', color: '#666' }}>START</td><td style={{ padding: '4px 0', textAlign: 'right' }}>{kpiData.projectSummary.start}</td></tr>
                      <tr><td style={{ padding: '4px 0', color: '#666' }}>FINISH</td><td style={{ padding: '4px 0', textAlign: 'right' }}>{kpiData.projectSummary.finish}</td></tr>
                      <tr><td style={{ padding: '4px 0', color: '#666' }}>DURATION</td><td style={{ padding: '4px 0', textAlign: 'right' }}>{kpiData.projectSummary.duration}</td></tr>
                      <tr><td style={{ padding: '4px 0', color: '#666' }}>COMPLETE</td><td style={{ padding: '4px 0', textAlign: 'right', fontWeight: '600' }}>{kpiData.projectSummary.complete}</td></tr>
                      <tr><td style={{ padding: '4px 0', color: '#666' }}>BUDGET</td><td style={{ padding: '4px 0', textAlign: 'right' }}>{kpiData.projectSummary.budget}</td></tr>
                    </tbody>
                  </table>
                </div>

                {/* Resource Allocation Card */}
                <div style={{ padding: '15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef' }}>
                  <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: '600', color: '#333', borderBottom: '1px solid #dee2e6', paddingBottom: '8px' }}>Resource Allocation</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '11px', color: '#666', width: '75px' }}>Overallocated</span>
                      <div style={{ flex: 1, height: '18px', background: '#e9ecef', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ width: `${kpiData.resourceAllocation.overallocated.value}%`, height: '100%', background: '#8bc34a', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: '10px' }}>{kpiData.resourceAllocation.overallocated.value}</div>
                      </div>
                      <span style={{ fontSize: '10px', color: '#666', width: '55px' }}>{kpiData.resourceAllocation.overallocated.people} People</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '11px', color: '#666', width: '75px' }}>Normally</span>
                      <div style={{ flex: 1, height: '18px', background: '#e9ecef', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ width: `${kpiData.resourceAllocation.normally.value}%`, height: '100%', background: '#2196f3', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: '10px' }}>{kpiData.resourceAllocation.normally.value}</div>
                      </div>
                      <span style={{ fontSize: '10px', color: '#666', width: '55px' }}>{kpiData.resourceAllocation.normally.people} People</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '11px', color: '#666', width: '75px' }}>Underallocated</span>
                      <div style={{ flex: 1, height: '18px', background: '#e9ecef', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ width: `${kpiData.resourceAllocation.underallocated.value}%`, height: '100%', background: '#9c27b0', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: '10px' }}>{kpiData.resourceAllocation.underallocated.value}</div>
                      </div>
                      <span style={{ fontSize: '10px', color: '#666', width: '55px' }}>{kpiData.resourceAllocation.underallocated.people} People</span>
                    </div>
                  </div>
                </div>

                {/* Cost and Budget Card */}
                <div style={{ padding: '15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef' }}>
                  <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: '600', color: '#333', borderBottom: '1px solid #dee2e6', paddingBottom: '8px' }}>Cost and Budget</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '3px' }}><span>Planned</span><span>${(kpiData.costBudget.planned).toLocaleString()}</span></div>
                      <div style={{ height: '20px', background: '#e9ecef', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ width: `${(kpiData.costBudget.planned / kpiData.costBudget.budget) * 100}%`, height: '100%', background: '#333' }}></div>
                      </div>
                    </div>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '3px' }}><span>Actual</span><span>${(kpiData.costBudget.actual).toLocaleString()}</span></div>
                      <div style={{ height: '20px', background: '#e9ecef', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ width: `${(kpiData.costBudget.actual / kpiData.costBudget.budget) * 100}%`, height: '100%', background: '#ffc107' }}></div>
                      </div>
                    </div>
                    <div style={{ fontSize: '11px', color: '#666', textAlign: 'right' }}>Budget: ${(kpiData.costBudget.budget).toLocaleString()}</div>
                  </div>
                </div>

                {/* Tasks Card */}
                <div style={{ padding: '15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef' }}>
                  <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: '600', color: '#333', borderBottom: '1px solid #dee2e6', paddingBottom: '8px' }}>Tasks</h4>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                    <div style={{ position: 'relative', width: '80px', height: '80px' }}>
                      <svg viewBox="0 0 36 36" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
                        <circle cx="18" cy="18" r="15.91549430918954" fill="transparent" stroke="#4caf50" strokeWidth="3" strokeDasharray={`${kpiData.tasks.onTime} ${100 - kpiData.tasks.onTime}`} strokeDashoffset="0"></circle>
                        <circle cx="18" cy="18" r="15.91549430918954" fill="transparent" stroke="#9e9e9e" strokeWidth="3" strokeDasharray={`${kpiData.tasks.late} ${100 - kpiData.tasks.late}`} strokeDashoffset={`${-kpiData.tasks.onTime}`}></circle>
                        <circle cx="18" cy="18" r="15.91549430918954" fill="transparent" stroke="#ff9800" strokeWidth="3" strokeDasharray={`${kpiData.tasks.early} ${100 - kpiData.tasks.early}`} strokeDashoffset={`${-(kpiData.tasks.onTime + kpiData.tasks.late)}`}></circle>
                      </svg>
                      <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', fontSize: '14px', fontWeight: 'bold' }}>{kpiData.tasks.onTime}%</div>
                    </div>
                    <div style={{ fontSize: '11px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '4px' }}><span style={{ width: '10px', height: '10px', background: '#4caf50', borderRadius: '2px' }}></span> On Time: {kpiData.tasks.onTime}%</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '4px' }}><span style={{ width: '10px', height: '10px', background: '#9e9e9e', borderRadius: '2px' }}></span> Late: {kpiData.tasks.late}%</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><span style={{ width: '10px', height: '10px', background: '#ff9800', borderRadius: '2px' }}></span> Early: {kpiData.tasks.early}%</div>
                    </div>
                  </div>
                </div>

                {/* Resource and Tasks Card */}
                <div style={{ padding: '15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef' }}>
                  <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: '600', color: '#333', borderBottom: '1px solid #dee2e6', paddingBottom: '8px' }}>Resource and Tasks</h4>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                    <div style={{ position: 'relative', width: '80px', height: '80px' }}>
                      <svg viewBox="0 0 36 36" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
                        <circle cx="18" cy="18" r="15.91549430918954" fill="transparent" stroke="#3f51b5" strokeWidth="3" strokeDasharray={`${kpiData.resourceTasks.resources} ${100 - kpiData.resourceTasks.resources}`} strokeDashoffset="0"></circle>
                        <circle cx="18" cy="18" r="15.91549430918954" fill="transparent" stroke="#9e9e9e" strokeWidth="3" strokeDasharray={`${kpiData.resourceTasks.rate} ${100 - kpiData.resourceTasks.rate}`} strokeDashoffset={`${-kpiData.resourceTasks.resources}`}></circle>
                        <circle cx="18" cy="18" r="15.91549430918954" fill="transparent" stroke="#03a9f4" strokeWidth="3" strokeDasharray={`${kpiData.resourceTasks.other} ${100 - kpiData.resourceTasks.other}`} strokeDashoffset={`${-(kpiData.resourceTasks.resources + kpiData.resourceTasks.rate)}`}></circle>
                      </svg>
                      <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', fontSize: '14px', fontWeight: 'bold' }}>{kpiData.resourceTasks.resources}%</div>
                    </div>
                    <div style={{ fontSize: '11px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '4px' }}><span style={{ width: '10px', height: '10px', background: '#3f51b5', borderRadius: '2px' }}></span> Resources: {kpiData.resourceTasks.resources}%</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '4px' }}><span style={{ width: '10px', height: '10px', background: '#9e9e9e', borderRadius: '2px' }}></span> Rate: {kpiData.resourceTasks.rate}%</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><span style={{ width: '10px', height: '10px', background: '#03a9f4', borderRadius: '2px' }}></span> Other: {kpiData.resourceTasks.other}%</div>
                    </div>
                  </div>
                </div>

                {/* Project Complete Card */}
                <div style={{ padding: '15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef' }}>
                  <h4 style={{ margin: '0 0 12px 0', fontSize: '14px', fontWeight: '600', color: '#333', borderBottom: '1px solid #dee2e6', paddingBottom: '8px' }}>Project Complete</h4>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '12px' }}>
                      <span>{kpiData.projectComplete}%</span>
                      <span>100%</span>
                    </div>
                    <div style={{ height: '25px', background: '#e9ecef', borderRadius: '4px', overflow: 'hidden' }}>
                      <div style={{ width: `${kpiData.projectComplete}%`, height: '100%', background: '#8bc34a', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: '11px', fontWeight: '600' }}>{kpiData.projectComplete}%</div>
                    </div>
                    <div style={{ marginTop: '5px', fontSize: '11px', color: '#666' }}>Remaining: {100 - kpiData.projectComplete}%</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* S-Curves - Separate Expandable Panel */}
        <div>
          <div style={tileHeaderStyle(expandedTiles.sCurves)} onClick={() => toggleTile('sCurves')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>S-Curves Analysis</span>
              <span style={{ fontSize: '12px', color: '#666' }}>(Progress Charts)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.sCurves ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.sCurves && (
            <div style={tileContentStyle}>
              {/* Date Period Selector */}
              <div className="kpis-controls" style={{ marginBottom: '20px', padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
                <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057' }}>Analysis Period</h4>
                <div style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <label style={{ fontSize: '13px', fontWeight: '500', color: '#495057' }}>Start Date:</label>
                    <DatePickerComponent
                      value={startDate}
                      change={(e) => setStartDate(e.value)}
                      format="MMM dd, yyyy"
                      placeholder="Select start date"
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <label style={{ fontSize: '13px', fontWeight: '500', color: '#495057' }}>End Date:</label>
                    <DatePickerComponent
                      value={endDate}
                      change={(e) => setEndDate(e.value)}
                      format="MMM dd, yyyy"
                      placeholder="Select end date"
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <label style={{ fontSize: '13px', fontWeight: '500', color: '#495057' }}>Duration:</label>
                    <div style={{ padding: '8px 12px', background: '#e9ecef', borderRadius: '4px', fontSize: '13px', color: '#495057' }}>
                      {Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24 * 30.44))} months
                    </div>
                  </div>
                </div>
              </div>

              {/* Hours Progress S-Curve Chart */}
              <div style={{ marginBottom: '30px' }}>
                <h4 style={{ margin: '0 0 15px 0', fontSize: '16px', color: '#495057' }}>Hours Progress S-Curve</h4>
                <ChartComponent 
                  id="hoursChart"
                  primaryXAxis={primaryXAxis}
                  primaryYAxis={primaryYAxis}
                  legendSettings={legendSettings}
                  tooltip={tooltip}
                  height="350px"
                  dataSource={chartData}
                >
                  <Inject services={[LineSeries, SplineSeries, Legend, Tooltip, DataLabel, Category]} />
                  <SeriesCollectionDirective>
                    <SeriesDirective 
                      type="Spline" 
                      dataSource={chartData} 
                      xName="month" 
                      yName="plannedHoursProgress" 
                      name="Planned Hours Progress"
                      marker={marker}
                      width={3}
                      fill="#007bff"
                    />
                    <SeriesDirective 
                      type="Spline" 
                      dataSource={chartData} 
                      xName="month" 
                      yName="currentHoursProgress" 
                      name="Current Hours Progress"
                      marker={marker}
                      width={3}
                      fill="#28a745"
                    />
                  </SeriesCollectionDirective>
                </ChartComponent>
              </div>

              {/* Submittal Documents Progress S-Curve Chart */}
              <div style={{ marginBottom: '20px' }}>
                <h4 style={{ margin: '0 0 15px 0', fontSize: '16px', color: '#495057' }}>Submittal Documents Progress S-Curve</h4>
                <ChartComponent 
                  id="submittalChart"
                  primaryXAxis={primaryXAxis}
                  primaryYAxis={primaryYAxis}
                  legendSettings={legendSettings}
                  tooltip={tooltip}
                  height="350px"
                  dataSource={chartData}
                >
                  <Inject services={[LineSeries, SplineSeries, Legend, Tooltip, DataLabel, Category]} />
                  <SeriesCollectionDirective>
                    <SeriesDirective 
                      type="Spline" 
                      dataSource={chartData} 
                      xName="month" 
                      yName="plannedSubmittalProgress" 
                      name="Planned Submittal Progress"
                      marker={marker}
                      width={3}
                      fill="#ffc107"
                    />
                    <SeriesDirective 
                      type="Spline" 
                      dataSource={chartData} 
                      xName="month" 
                      yName="currentSubmittalProgress" 
                      name="Current Submittal Progress"
                      marker={marker}
                      width={3}
                      fill="#dc3545"
                    />
                  </SeriesCollectionDirective>
                </ChartComponent>
              </div>

              {/* Summary Statistics */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px', marginTop: '20px' }}>
                <div style={{ padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
                  <h5 style={{ margin: '0 0 10px 0', color: '#495057' }}>Hours Progress</h5>
                  <div style={{ fontSize: '13px', color: '#666' }}>
                    <div>Planned: {chartData.length > 0 ? chartData[chartData.length - 1].plannedHoursProgress.toFixed(1) : 0}%</div>
                    <div>Current: {chartData.length > 0 ? chartData[chartData.length - 1].currentHoursProgress.toFixed(1) : 0}%</div>
                    <div style={{ fontWeight: 'bold', color: chartData.length > 0 && chartData[chartData.length - 1].currentHoursProgress >= chartData[chartData.length - 1].plannedHoursProgress ? '#28a745' : '#dc3545' }}>
                      Variance: {chartData.length > 0 ? (chartData[chartData.length - 1].currentHoursProgress - chartData[chartData.length - 1].plannedHoursProgress).toFixed(1) : 0}%
                    </div>
                  </div>
                </div>
                
                <div style={{ padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
                  <h5 style={{ margin: '0 0 10px 0', color: '#495057' }}>Submittal Progress</h5>
                  <div style={{ fontSize: '13px', color: '#666' }}>
                    <div>Planned: {chartData.length > 0 ? chartData[chartData.length - 1].plannedSubmittalProgress.toFixed(1) : 0}%</div>
                    <div>Current: {chartData.length > 0 ? chartData[chartData.length - 1].currentSubmittalProgress.toFixed(1) : 0}%</div>
                    <div style={{ fontWeight: 'bold', color: chartData.length > 0 && chartData[chartData.length - 1].currentSubmittalProgress >= chartData[chartData.length - 1].plannedSubmittalProgress ? '#28a745' : '#dc3545' }}>
                      Variance: {chartData.length > 0 ? (chartData[chartData.length - 1].currentSubmittalProgress - chartData[chartData.length - 1].plannedSubmittalProgress).toFixed(1) : 0}%
                    </div>
                  </div>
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
