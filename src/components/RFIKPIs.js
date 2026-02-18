import React, { useState, useEffect, useRef } from 'react';
import { ChartComponent, SeriesCollectionDirective, SeriesDirective, Inject, Legend, Category, Tooltip, DataLabel, SplineSeries, LineSeries, ColumnSeries } from '@syncfusion/ej2-react-charts';
import { AccumulationChartComponent, AccumulationSeriesCollectionDirective, AccumulationSeriesDirective, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel, PieSeries } from '@syncfusion/ej2-react-charts';
import { GridComponent, ColumnsDirective, ColumnDirective, Inject as GridInject, Filter, Sort, Resize } from '@syncfusion/ej2-react-grids';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import html2canvas from 'html2canvas';
import API_BASE_URL from '../config/api';
import { getCurrentUser, getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/rfis`;
const RFI_STATUSES_URL = `${API_BASE_URL}/api/rfi-statuses`;
const PROJECTS_URL = `${API_BASE_URL}/api/projects`;

function RFIKPIs({ projectId = 1 }) {
  const [rfiData, setRfiData] = useState([]);
  const [rfiStatuses, setRfiStatuses] = useState([]);
  const [projectInfo, setProjectInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expandedTiles, setExpandedTiles] = useState({
    statusOverview: true,
    overdueAnalysis: true,
    overduePriority: false,
    pendingResponse: false
  });
  const [expandedPriorities, setExpandedPriorities] = useState({});
  const [showOverdueList, setShowOverdueList] = useState(false);
  const [includeCharts, setIncludeCharts] = useState(true);
  const [includeDrafts, setIncludeDrafts] = useState(true);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const reportRef = useRef(null);
  const statusChartRef = useRef(null);
  const costImpactChartRef = useRef(null);
  const scheduleImpactChartRef = useRef(null);
  const responseStatusChartRef = useRef(null);
  const responsePerformanceRef = useRef(null);
  const openRFIAgingRef = useRef(null);

  const toggleTile = (tileName) => {
    setExpandedTiles(prev => ({
      ...prev,
      [tileName]: !prev[tileName]
    }));
  };

  const togglePriorityDropdown = (priority) => {
    setExpandedPriorities(prev => ({
      ...prev,
      [priority]: !prev[priority]
    }));
  };

  const formatRFINumber = (num) => {
    if (!num && num !== 0) return 'New';
    return `RFI-${String(num).padStart(3, '0')}`;
  };

  // Darken a color for slice borders (same hue, darker tone). Accepts hex or rgb().
  const darkenColor = (color, factor = 0.55) => {
    if (!color || typeof color !== 'string') return '#333';
    let r, g, b;
    const rgbMatch = color.match(/rgb\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/);
    if (rgbMatch) {
      r = parseInt(rgbMatch[1], 10);
      g = parseInt(rgbMatch[2], 10);
      b = parseInt(rgbMatch[3], 10);
    } else {
      let h = color.replace(/^#/, '');
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      if (h.length !== 6) return '#333';
      r = parseInt(h.slice(0, 2), 16);
      g = parseInt(h.slice(2, 4), 16);
      b = parseInt(h.slice(4, 6), 16);
    }
    r = Math.max(0, Math.floor(r * factor));
    g = Math.max(0, Math.floor(g * factor));
    b = Math.max(0, Math.floor(b * factor));
    return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
  };

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const headers = await getAuthHeaders();
        const [rfisRes, statusesRes, projectRes] = await Promise.all([
          fetch(projectId ? `${API_URL}?projectId=${projectId}` : API_URL, {
            headers
          }),
          fetch(`${RFI_STATUSES_URL}?projectId=${projectId}`, {
            headers
          }),
          fetch(`${PROJECTS_URL}/${projectId}`, {
            headers
          })
        ]);

        if (rfisRes.ok) {
          const rfis = await rfisRes.json();
          setRfiData(rfis);
        }
        if (statusesRes.ok) {
          const statuses = await statusesRes.json();
          setRfiStatuses(statuses || []);
        }
        if (projectRes.ok) {
          const project = await projectRes.json();
          setProjectInfo(project);
        }
      } catch (err) {
        // Error handled silently
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [projectId]);

  // Auto-refresh every 30 seconds
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const url = projectId ? `${API_URL}?projectId=${projectId}` : API_URL;
        const res = await fetch(url, { headers: await getAuthHeaders() });
        if (res.ok) {
          const rfis = await res.json();
          setRfiData(rfis);
        }
      } catch (err) {
        // silent refresh
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [projectId]);

  // ---- Compute KPI Metrics ----
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Filter data based on includeDrafts toggle
  const filteredRfiData = includeDrafts 
    ? rfiData 
    : rfiData.filter(rfi => rfi.Status !== 'Draft');

  const totalRFIs = filteredRfiData.length;

  // RFIs by status
  const statusCounts = {};
  const statusColorMap = {};
  rfiStatuses.forEach(s => {
    statusCounts[s.StatusName] = 0;
    statusColorMap[s.StatusName] = s.Color || '#999';
  });
  filteredRfiData.forEach(rfi => {
    if (rfi.Status) {
      statusCounts[rfi.Status] = (statusCounts[rfi.Status] || 0) + 1;
    }
  });

  // Status chart data - include all statuses that have at least 1 RFI
  const statusChartData = Object.entries(statusCounts)
    .filter(([, count]) => count > 0)
    .map(([status, count]) => ({
      status,
      count,
      color: statusColorMap[status] || '#999'
    }));

  // Cost Impact chart data
  const costImpactCounts = { Yes: 0, No: 0, Unknown: 0 };
  filteredRfiData.forEach(rfi => {
    const impact = rfi.CostImpact || 'Unknown';
    if (costImpactCounts[impact] !== undefined) {
      costImpactCounts[impact]++;
    } else {
      costImpactCounts['Unknown']++;
    }
  });
  const costImpactData = [
    { impact: 'Yes', count: costImpactCounts.Yes, color: '#f44336' },
    { impact: 'No', count: costImpactCounts.No, color: '#4caf50' },
    { impact: 'Unknown', count: costImpactCounts.Unknown, color: '#9e9e9e' }
  ].filter(item => item.count > 0);

  // Schedule Impact chart data
  const scheduleImpactCounts = { Yes: 0, No: 0, Unknown: 0 };
  filteredRfiData.forEach(rfi => {
    const impact = rfi.ScheduleImpact || 'Unknown';
    if (scheduleImpactCounts[impact] !== undefined) {
      scheduleImpactCounts[impact]++;
    } else {
      scheduleImpactCounts['Unknown']++;
    }
  });
  const scheduleImpactData = [
    { impact: 'Yes', count: scheduleImpactCounts.Yes, color: '#ff9800' },
    { impact: 'No', count: scheduleImpactCounts.No, color: '#4caf50' },
    { impact: 'Unknown', count: scheduleImpactCounts.Unknown, color: '#9e9e9e' }
  ].filter(item => item.count > 0);

  // Overdue RFIs: past due date AND not yet answered (no DateAnswered)
  const overdueRFIs = filteredRfiData.filter(rfi => {
    if (!rfi.DueDate) return false;
    const dueDate = new Date(rfi.DueDate);
    dueDate.setHours(0, 0, 0, 0);
    return dueDate < today && !rfi.DateAnswered;
  });

  const answeredOnTime = filteredRfiData.filter(rfi => {
    if (!rfi.DueDate || !rfi.DateAnswered) return false;
    const dueDate = new Date(rfi.DueDate);
    const answeredDate = new Date(rfi.DateAnswered);
    return answeredDate <= dueDate;
  });

  const answeredLate = filteredRfiData.filter(rfi => {
    if (!rfi.DueDate || !rfi.DateAnswered) return false;
    const dueDate = new Date(rfi.DueDate);
    const answeredDate = new Date(rfi.DateAnswered);
    return answeredDate > dueDate;
  });

  const pendingOnTime = filteredRfiData.filter(rfi => {
    if (!rfi.DueDate || rfi.DateAnswered) return false;
    const dueDate = new Date(rfi.DueDate);
    dueDate.setHours(0, 0, 0, 0);
    return dueDate >= today;
  });

  const overdueCount = overdueRFIs.length;
  const onTimeCount = answeredOnTime.length;
  const lateCount = answeredLate.length;
  const pendingOnTimeCount = pendingOnTime.length;

  // Overdue response chart data
  const overdueChartData = [
    { category: 'Answered On Time', count: onTimeCount, color: '#4caf50' },
    { category: 'Answered Late', count: lateCount, color: '#ff9800' },
    { category: 'Pending (On Time)', count: pendingOnTimeCount, color: '#2196f3' },
    { category: 'Overdue (No Response)', count: overdueCount, color: '#f44336' }
  ];

  // Overdue by priority - group RFIs by priority
  const overdueByPriorityMap = {};
  overdueRFIs.forEach(rfi => {
    const priority = rfi.Priority || 'Normal';
    if (!overdueByPriorityMap[priority]) {
      overdueByPriorityMap[priority] = [];
    }
    overdueByPriorityMap[priority].push(rfi);
  });
  const priorityOrder = ['Urgent', 'High', 'Normal', 'Low'];
  const overdueByPriorityData = priorityOrder
    .filter(p => overdueByPriorityMap[p] && overdueByPriorityMap[p].length > 0)
    .map(priority => ({
      priority,
      count: overdueByPriorityMap[priority].length,
      rfis: overdueByPriorityMap[priority]
    }));

  // Calculate Response Performance (days early/late vs due date)
  const getResponsePerformanceStats = () => {
    const answeredRFIs = filteredRfiData.filter(rfi => rfi.DateAnswered && rfi.DueDate);
    if (answeredRFIs.length === 0) return { avg: 0, earliest: 0, latest: 0, count: 0, onTimeCount: 0, lateCount: 0 };
    
    // Calculate days early (positive) or late (negative) for each RFI
    // Positive = answered before due date (good)
    // Negative = answered after due date (bad)
    const daysEarlyLate = answeredRFIs.map(rfi => {
      const dueDate = new Date(rfi.DueDate);
      const answered = new Date(rfi.DateAnswered);
      dueDate.setHours(0, 0, 0, 0);
      answered.setHours(0, 0, 0, 0);
      return Math.round((dueDate - answered) / (1000 * 60 * 60 * 24)); // positive = early, negative = late
    });
    
    const avg = Math.round(daysEarlyLate.reduce((a, b) => a + b, 0) / daysEarlyLate.length);
    const earliest = Math.max(...daysEarlyLate); // most days early (best)
    const latest = Math.min(...daysEarlyLate);   // most days late (worst)
    const onTimeCount = daysEarlyLate.filter(d => d >= 0).length;
    const lateCount = daysEarlyLate.filter(d => d < 0).length;
    
    return { avg, earliest, latest, count: answeredRFIs.length, onTimeCount, lateCount };
  };
  
  const responsePerformance = getResponsePerformanceStats();

  // Calculate Open RFI Aging (how long unanswered RFIs have been waiting)
  const getOpenRFIAging = () => {
    const openRFIs = filteredRfiData.filter(rfi => !rfi.DateAnswered && rfi.CreatedDate);
    
    const aging = {
      '0-7 days': { count: 0, color: '#4caf50', rfis: [] },
      '8-14 days': { count: 0, color: '#8bc34a', rfis: [] },
      '15-30 days': { count: 0, color: '#ff9800', rfis: [] },
      '30+ days': { count: 0, color: '#f44336', rfis: [] }
    };
    
    openRFIs.forEach(rfi => {
      const created = new Date(rfi.CreatedDate);
      const daysOpen = Math.ceil((today - created) / (1000 * 60 * 60 * 24));
      
      if (daysOpen <= 7) {
        aging['0-7 days'].count++;
        aging['0-7 days'].rfis.push(rfi);
      } else if (daysOpen <= 14) {
        aging['8-14 days'].count++;
        aging['8-14 days'].rfis.push(rfi);
      } else if (daysOpen <= 30) {
        aging['15-30 days'].count++;
        aging['15-30 days'].rfis.push(rfi);
      } else {
        aging['30+ days'].count++;
        aging['30+ days'].rfis.push(rfi);
      }
    });
    
    return Object.entries(aging).map(([range, data]) => ({
      range,
      count: data.count,
      color: data.color
    }));
  };
  
  const openRFIAgingData = getOpenRFIAging();
  const totalOpenRFIs = openRFIAgingData.reduce((sum, item) => sum + item.count, 0);

  // Pending RFIs list (for the grid)
  const pendingRFIsList = filteredRfiData.filter(rfi => !rfi.DateAnswered).map(rfi => {
    const dueDate = rfi.DueDate ? new Date(rfi.DueDate) : null;
    let daysOverdue = '';
    let isOverdue = false;
    
    if (dueDate) {
      dueDate.setHours(0, 0, 0, 0);
      isOverdue = dueDate < today;
      if (isOverdue) {
        daysOverdue = Math.ceil((today - dueDate) / (1000 * 60 * 60 * 24));
      }
    }
    
    return {
      ...rfi,
      dueDateFormatted: dueDate ? dueDate.toLocaleDateString() : 'N/A',
      daysOverdue,
      isOverdue
    };
  });

  // Export pending RFIs to Excel (CSV format)
  const exportPendingToExcel = () => {
    const headers = ['RFI #', 'Title', 'Priority', 'Status', 'Due Date', 'Days Overdue'];
    const rows = pendingRFIsList.map(rfi => [
      formatRFINumber(rfi.RFINumber),
      rfi.Title || 'N/A',
      rfi.Priority || 'Normal',
      rfi.Status || 'N/A',
      rfi.dueDateFormatted,
      rfi.daysOverdue || ''
    ]);
    
    const csvContent = [headers, ...rows]
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    
    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `RFIs_Pending_Response_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Copy pending RFIs to clipboard (tab-separated for Excel paste)
  const copyPendingToClipboard = () => {
    const headers = ['RFI #', 'Title', 'Priority', 'Status', 'Due Date', 'Days Overdue'];
    const rows = pendingRFIsList.map(rfi => [
      formatRFINumber(rfi.RFINumber),
      rfi.Title || 'N/A',
      rfi.Priority || 'Normal',
      rfi.Status || 'N/A',
      rfi.dueDateFormatted,
      rfi.daysOverdue || ''
    ]);
    
    const tsvContent = [headers, ...rows]
      .map(row => row.join('\t'))
      .join('\n');
    
    navigator.clipboard.writeText(tsvContent).then(() => {
      alert('Copied to clipboard! You can now paste into Excel.');
    }).catch(err => {
      alert('Failed to copy to clipboard.');
    });
  };

  // Chart settings - matching existing KPIs style
  const primaryXAxis = {
    valueType: 'Category',
    title: '',
    labelIntersectAction: 'Rotate45'
  };

  const trendYAxis = {
    title: 'Count',
    minimum: 0,
    interval: 1
  };

  const legendSettings = {
    visible: true,
    position: 'Top'
  };

  const sharedTooltip = {
    enable: true,
    shared: true,
    format: '${series.name}: ${point.y}'
  };

  const marker = {
    visible: true,
    height: 6,
    width: 6
  };

  // Expandable tile header style - matching existing KPIs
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

  // Generate PDF Report Function
  const handlePrintReport = async () => {
    setIsGeneratingPDF(true);
    
    try {
      const reportDateTime = new Date().toLocaleString('en-US', {
        dateStyle: 'full',
        timeStyle: 'medium'
      });
      const userName = getCurrentUser();
      const projectNumber = projectInfo?.ProjectNumber || `Project ${projectId}`;
      const projectName = projectInfo?.Plant || 'N/A';

      // Capture charts if option is enabled
      let chartImages = {};
      if (includeCharts) {
        // Temporarily expand all tiles to ensure charts are rendered
        const originalTileState = { ...expandedTiles };
        setExpandedTiles({
          statusOverview: true,
          overdueAnalysis: true,
          priorityBreakdown: true
        });
        
        // Wait for React to re-render with expanded tiles and charts to fully render
        await new Promise(resolve => setTimeout(resolve, 1500));

        const captureChart = async (ref, name) => {
          if (ref.current) {
            try {
              // Wait a bit for this specific chart to be fully rendered
              await new Promise(resolve => setTimeout(resolve, 100));
              
              const canvas = await html2canvas(ref.current, {
                scale: 5,
                backgroundColor: '#ffffff',
                logging: false,
                useCORS: true,
                allowTaint: true,
                imageTimeout: 0
              });
              return {
                data: canvas.toDataURL('image/png'),
                width: ref.current.offsetWidth,
                height: ref.current.offsetHeight,
                aspectRatio: ref.current.offsetWidth / ref.current.offsetHeight
              };
            } catch (err) {
              return null;
            }
          }
          return null;
        };

        const [statusChart, costChart, scheduleChart, responseChart, responsePerf, rfiAging] = await Promise.all([
          captureChart(statusChartRef, 'status'),
          captureChart(costImpactChartRef, 'cost'),
          captureChart(scheduleImpactChartRef, 'schedule'),
          captureChart(responseStatusChartRef, 'response'),
          captureChart(responsePerformanceRef, 'responsePerformance'),
          captureChart(openRFIAgingRef, 'openRFIAging')
        ]);

        chartImages = {
          status: statusChart,
          cost: costChart,
          schedule: scheduleChart,
          response: responseChart,
          responsePerformance: responsePerf,
          openRFIAging: rfiAging
        };

        // Restore original tile state
        setExpandedTiles(originalTileState);
      }

      // Create PDF document
      const doc = new jsPDF('p', 'mm', 'a4');
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 15;
      let yPos = margin;

      // Helper function to add new page if needed
      const checkPageBreak = (neededSpace = 30) => {
        if (yPos + neededSpace > pageHeight - margin) {
          doc.addPage();
          yPos = margin;
          return true;
        }
        return false;
      };

      // Helper to draw a colored box with text
      const drawKPIBox = (x, y, width, height, value, label, color) => {
        doc.setDrawColor(200, 200, 200);
        doc.setFillColor(248, 249, 250);
        doc.roundedRect(x, y, width, height, 2, 2, 'FD');
        doc.setFontSize(18);
        doc.setTextColor(color[0], color[1], color[2]);
        doc.text(String(value), x + width / 2, y + 12, { align: 'center' });
        doc.setFontSize(8);
        doc.setTextColor(100, 100, 100);
        doc.text(label, x + width / 2, y + 20, { align: 'center' });
      };

      // Helper to add chart image to PDF
      const addChartImage = (imageData, title, width = 85, height = 60) => {
        if (!imageData) return;
        
        checkPageBreak(height + 15);
        
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(51, 51, 51);
        doc.text(title, margin, yPos);
        yPos += 5;
        
        doc.addImage(imageData, 'PNG', margin, yPos, width, height);
        yPos += height + 8;
      };

      // === HEADER ===
      doc.setFillColor(25, 118, 210);
      doc.rect(0, 0, pageWidth, 35, 'F');
      
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('RFI Key Performance Indicators Report', margin, 15);
      
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.text(`Report Date: ${reportDateTime}`, margin, 23);
      doc.text(`Generated By: ${userName}`, margin, 28);
      doc.text(`Project: ${projectNumber} - ${projectName}`, pageWidth - margin, 23, { align: 'right' });
      if (!includeDrafts) {
        doc.setFontSize(8);
        doc.setTextColor(255, 200, 200);
        doc.text('(Excluding Draft RFIs)', pageWidth - margin, 30, { align: 'right' });
      }
    
      yPos = 45;

    // === SUMMARY OVERVIEW ===
    doc.setTextColor(25, 118, 210);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Summary Overview', margin, yPos);
    yPos += 6;

    const boxWidth = (pageWidth - 2 * margin - 20) / 5;
    const boxHeight = 25;
    
    drawKPIBox(margin, yPos, boxWidth, boxHeight, totalRFIs, 'Total RFIs', [25, 118, 210]);
    drawKPIBox(margin + boxWidth + 5, yPos, boxWidth, boxHeight, overdueCount, 'Currently Overdue', [244, 67, 54]);
    drawKPIBox(margin + 2 * (boxWidth + 5), yPos, boxWidth, boxHeight, onTimeCount, 'Answered On Time', [76, 175, 80]);
    drawKPIBox(margin + 3 * (boxWidth + 5), yPos, boxWidth, boxHeight, lateCount, 'Answered Late', [255, 152, 0]);
    drawKPIBox(margin + 4 * (boxWidth + 5), yPos, boxWidth, boxHeight, pendingOnTimeCount, 'Pending (On Time)', [33, 150, 243]);
    
    yPos += boxHeight + 6;

    // === RFI DISTRIBUTION BY STATUS ===
    doc.setTextColor(25, 118, 210);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('RFI Distribution by Status', margin, yPos);
    yPos += 6;

    const statusEntries = Object.entries(statusCounts).filter(([, count]) => count > 0);
    const statusBoxWidth = (pageWidth - 2 * margin - (statusEntries.length - 1) * 5) / Math.min(statusEntries.length, 5);
    const statusBoxHeight = 25; // Same height as Summary Overview boxes
    
    statusEntries.forEach(([status, count], index) => {
      const row = Math.floor(index / 5);
      const col = index % 5;
      const x = margin + col * (statusBoxWidth + 5);
      const y = yPos + row * (statusBoxHeight + 3);
      
      doc.setDrawColor(200, 200, 200);
      doc.setFillColor(248, 249, 250);
      doc.roundedRect(x, y, statusBoxWidth, statusBoxHeight, 2, 2, 'FD');
      
      // Number - same size as Summary Overview (18)
      doc.setFontSize(18);
      doc.setTextColor(51, 51, 51);
      doc.text(String(count), x + statusBoxWidth / 2, y + 12, { align: 'center' });
      
      // Label - same size as Summary Overview (8)
      doc.setFontSize(8);
      doc.setTextColor(100, 100, 100);
      const pct = totalRFIs > 0 ? ((count / totalRFIs) * 100).toFixed(1) : 0;
      doc.text(`${status} (${pct}%)`, x + statusBoxWidth / 2, y + 20, { align: 'center' });
    });
    
    yPos += Math.ceil(statusEntries.length / 5) * (statusBoxHeight + 3) + 6;

    // === CHARTS SECTION (if enabled) - 2 column layout for larger charts ===
    if (includeCharts && (chartImages.status || chartImages.cost || chartImages.schedule || chartImages.response)) {
      // 2 columns for larger, more readable charts
      const chartWidth = (pageWidth - 2 * margin - 8) / 2;
      const chartHeight = 65; // Taller charts for better visibility
      
      // === RFI Status Overview Section ===
      doc.setTextColor(25, 118, 210);
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text('RFI Status Overview', margin, yPos);
      yPos += 5;

      // Row 1: Status Distribution & Cost Impact (2 charts side by side)
      if (chartImages.status) {
        doc.addImage(chartImages.status.data, 'PNG', margin, yPos, chartWidth, chartHeight);
      }
      if (chartImages.cost) {
        doc.addImage(chartImages.cost.data, 'PNG', margin + chartWidth + 8, yPos, chartWidth, chartHeight);
      }
      yPos += chartHeight + 5;

      // Row 2: Schedule Impact (left side only)
      if (chartImages.schedule) {
        doc.addImage(chartImages.schedule.data, 'PNG', margin, yPos, chartWidth, chartHeight);
      }
      yPos += chartHeight + 8;

      // === RFI Overdue Response Analysis Section ===
      checkPageBreak(chartHeight + 20);
      doc.setTextColor(25, 118, 210);
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text('RFI Overdue Response Analysis', margin, yPos);
      yPos += 5;

      // Row 3: Response Status & Response Performance (2 charts side by side)
      if (chartImages.response) {
        doc.addImage(chartImages.response.data, 'PNG', margin, yPos, chartWidth, chartHeight);
      }
      if (chartImages.responsePerformance) {
        doc.addImage(chartImages.responsePerformance.data, 'PNG', margin + chartWidth + 8, yPos, chartWidth, chartHeight);
      }
      yPos += chartHeight + 5;

      // Row 4: Open RFI Aging (left side only)
      checkPageBreak(chartHeight + 10);
      if (chartImages.openRFIAging) {
        doc.addImage(chartImages.openRFIAging.data, 'PNG', margin, yPos, chartWidth, chartHeight);
      }
      yPos += chartHeight + 8;
    }

    // === IMPACT ANALYSIS ===
    checkPageBreak(50);
    doc.setTextColor(25, 118, 210);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Impact Analysis', margin, yPos);
    yPos += 7;

    // Cost Impact Distribution
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 51, 51);
    doc.text('Cost Impact:', margin, yPos);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const costPctYes = totalRFIs > 0 ? ((costImpactCounts.Yes / totalRFIs) * 100).toFixed(1) : 0;
    const costPctNo = totalRFIs > 0 ? ((costImpactCounts.No / totalRFIs) * 100).toFixed(1) : 0;
    const costPctUnk = totalRFIs > 0 ? ((costImpactCounts.Unknown / totalRFIs) * 100).toFixed(1) : 0;
    
    let costX = margin + 28;
    doc.setTextColor(244, 67, 54);
    doc.text(`Yes: ${costImpactCounts.Yes} (${costPctYes}%)`, costX, yPos);
    costX += 35;
    doc.setTextColor(76, 175, 80);
    doc.text(`No: ${costImpactCounts.No} (${costPctNo}%)`, costX, yPos);
    costX += 33;
    doc.setTextColor(158, 158, 158);
    doc.text(`Unknown: ${costImpactCounts.Unknown} (${costPctUnk}%)`, costX, yPos);
    
    yPos += 6;

    // Schedule Impact Distribution (below Cost Impact)
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 51, 51);
    doc.text('Schedule Impact:', margin, yPos);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const schPctYes = totalRFIs > 0 ? ((scheduleImpactCounts.Yes / totalRFIs) * 100).toFixed(1) : 0;
    const schPctNo = totalRFIs > 0 ? ((scheduleImpactCounts.No / totalRFIs) * 100).toFixed(1) : 0;
    const schPctUnk = totalRFIs > 0 ? ((scheduleImpactCounts.Unknown / totalRFIs) * 100).toFixed(1) : 0;
    
    let schX = margin + 35;
    doc.setTextColor(255, 152, 0);
    doc.text(`Yes: ${scheduleImpactCounts.Yes} (${schPctYes}%)`, schX, yPos);
    schX += 35;
    doc.setTextColor(76, 175, 80);
    doc.text(`No: ${scheduleImpactCounts.No} (${schPctNo}%)`, schX, yPos);
    schX += 33;
    doc.setTextColor(158, 158, 158);
    doc.text(`Unknown: ${scheduleImpactCounts.Unknown} (${schPctUnk}%)`, schX, yPos);
    
    yPos += 10;

    // === RESPONSE STATUS BREAKDOWN ===
    checkPageBreak(50);
    doc.setTextColor(25, 118, 210);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('Response Status Breakdown', margin, yPos);
    yPos += 10;

    const responseBoxWidth = (pageWidth - 2 * margin - 15) / 4;
    const responseColors = [[76, 175, 80], [255, 152, 0], [33, 150, 243], [244, 67, 54]];
    
    overdueChartData.forEach((d, index) => {
      const pct = totalRFIs > 0 ? ((d.count / totalRFIs) * 100).toFixed(1) : 0;
      const x = margin + index * (responseBoxWidth + 5);
      
      doc.setDrawColor(200, 200, 200);
      doc.setFillColor(248, 249, 250);
      doc.roundedRect(x, yPos, responseBoxWidth, 32, 2, 2, 'FD');
      
      // Left border color
      doc.setFillColor(responseColors[index][0], responseColors[index][1], responseColors[index][2]);
      doc.rect(x, yPos, 3, 32, 'F');
      
      doc.setFontSize(18);
      doc.setTextColor(responseColors[index][0], responseColors[index][1], responseColors[index][2]);
      doc.text(String(d.count), x + responseBoxWidth / 2 + 2, yPos + 14, { align: 'center' });
      
      doc.setFontSize(8);
      doc.setTextColor(100, 100, 100);
      const labelLines = doc.splitTextToSize(d.category, responseBoxWidth - 8);
      doc.text(labelLines, x + responseBoxWidth / 2 + 2, yPos + 22, { align: 'center' });
      
      doc.setFontSize(7);
      doc.setTextColor(150, 150, 150);
      doc.text(`(${pct}%)`, x + responseBoxWidth / 2 + 2, yPos + 29, { align: 'center' });
    });
    
    yPos += 42;

    // === OVERDUE RFIs BY PRIORITY ===
    checkPageBreak(50);
    doc.setTextColor(25, 118, 210);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('Overdue RFIs by Priority', margin, yPos);
    yPos += 10;

    const priorityBoxWidth = (pageWidth - 2 * margin - 15) / 4;
    const priorityColors = { Urgent: [211, 47, 47], High: [245, 124, 0], Normal: [25, 118, 210], Low: [117, 117, 117] };
    
    priorityOrder.forEach((p, index) => {
      const count = overdueByPriorityMap[p]?.length || 0;
      const x = margin + index * (priorityBoxWidth + 5);
      const color = priorityColors[p];
      
      doc.setDrawColor(200, 200, 200);
      doc.setFillColor(248, 249, 250);
      doc.roundedRect(x, yPos, priorityBoxWidth, 30, 2, 2, 'FD');
      doc.setFillColor(color[0], color[1], color[2]);
      doc.rect(x, yPos, 3, 30, 'F');
      
      doc.setFontSize(20);
      doc.setTextColor(color[0], color[1], color[2]);
      doc.text(String(count), x + priorityBoxWidth / 2 + 2, yPos + 14, { align: 'center' });
      
      doc.setFontSize(9);
      doc.setTextColor(100, 100, 100);
      doc.text(`${p} Priority`, x + priorityBoxWidth / 2 + 2, yPos + 24, { align: 'center' });
    });
    
    yPos += 42;

    // === RFIs PENDING RESPONSE (Combined list with Days Overdue) ===
    const pendingRFIs = filteredRfiData.filter(rfi => !rfi.DateAnswered);
    if (pendingRFIs.length > 0) {
      checkPageBreak(50);
      doc.setTextColor(25, 118, 210);
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text(`RFIs Pending Response (${pendingRFIs.length} RFIs)`, margin, yPos);
      yPos += 8;

      const pendingTableData = pendingRFIs.map(rfi => {
        const dueDate = rfi.DueDate ? new Date(rfi.DueDate) : null;
        let dueDateStr = 'N/A';
        let isOverdue = false;
        let daysOverdueStr = '';
        
        if (dueDate) {
          dueDate.setHours(0, 0, 0, 0);
          dueDateStr = dueDate.toLocaleDateString();
          isOverdue = dueDate < today;
          if (isOverdue) {
            const daysOverdue = Math.ceil((today - dueDate) / (1000 * 60 * 60 * 24));
            daysOverdueStr = `${daysOverdue} days`;
          }
        }
        
        return {
          data: [
            formatRFINumber(rfi.RFINumber),
            (rfi.Title || 'N/A').substring(0, 35),
            rfi.Priority || 'Normal',
            rfi.Status || 'N/A',
            dueDateStr,
            daysOverdueStr
          ],
          isOverdue
        };
      });

      autoTable(doc, {
        startY: yPos,
        head: [['RFI #', 'Title', 'Priority', 'Status', 'Due Date', 'Days Overdue']],
        body: pendingTableData.map(row => row.data),
        theme: 'striped',
        headStyles: { fillColor: [25, 118, 210], fontSize: 8 },
        bodyStyles: { fontSize: 7 },
        columnStyles: {
          0: { cellWidth: 20 },
          1: { cellWidth: 55 },
          2: { cellWidth: 20 },
          3: { cellWidth: 22 },
          4: { cellWidth: 23 },
          5: { cellWidth: 23 }
        },
        margin: { left: margin, right: margin },
        didParseCell: function(data) {
          if (data.section === 'body') {
            const rowIndex = data.row.index;
            const rowData = pendingTableData[rowIndex];
            if (rowData && rowData.isOverdue) {
              // Color the due date and days overdue cells red for overdue items
              if (data.column.index === 4 || data.column.index === 5) {
                data.cell.styles.textColor = [244, 67, 54];
                data.cell.styles.fontStyle = 'bold';
              }
            }
          }
        }
      });
      
      yPos = doc.lastAutoTable.finalY + 10;
    }

    // === COMPLETE RFI LIST ===
    doc.addPage();
    yPos = margin;
    
    doc.setTextColor(25, 118, 210);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(`Complete RFI List (${totalRFIs} RFIs)`, margin, yPos);
    yPos += 8;

    const allRFITableData = filteredRfiData.map(rfi => [
      formatRFINumber(rfi.RFINumber),
      (rfi.Title || 'N/A').substring(0, 35),
      rfi.Status || 'N/A',
      rfi.Priority || 'Normal',
      rfi.DueDate ? new Date(rfi.DueDate).toLocaleDateString() : 'N/A',
      rfi.DateAnswered ? new Date(rfi.DateAnswered).toLocaleDateString() : '-',
      rfi.CostImpact || 'Unknown',
      rfi.ScheduleImpact || 'Unknown'
    ]);

    autoTable(doc, {
      startY: yPos,
      head: [['RFI #', 'Title', 'Status', 'Priority', 'Due Date', 'Answered', 'Cost', 'Schedule']],
      body: allRFITableData,
      theme: 'striped',
      headStyles: { fillColor: [25, 118, 210], fontSize: 7 },
      bodyStyles: { fontSize: 6 },
      columnStyles: {
        0: { cellWidth: 18 },
        1: { cellWidth: 45 },
        2: { cellWidth: 20 },
        3: { cellWidth: 18 },
        4: { cellWidth: 22 },
        5: { cellWidth: 22 },
        6: { cellWidth: 18 },
        7: { cellWidth: 18 }
      },
      margin: { left: margin, right: margin }
    });

    // === FOOTER on each page ===
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text('Report generated from InteliPlanning RFI Management System', pageWidth / 2, pageHeight - 8, { align: 'center' });
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
    }

    // Generate filename and download
    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `RFI_KPIs_Report_${projectNumber.replace(/[^a-zA-Z0-9]/g, '_')}_${dateStr}.pdf`;
    doc.save(filename);
    } catch (err) {
      alert('Failed to generate PDF report. Please try again.');
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  if (loading) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading RFI KPIs...</p>
        </div>
      </div>
    );
  }

  return (
    <div className='control-pane' style={{ height: '100%', overflow: 'auto' }} ref={reportRef}>
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
      <div className='control-section' style={{ padding: '20px', minWidth: '600px' }}>

        {/* Toggle Bar - same style as Submittals */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px',
          padding: '6px 12px', backgroundColor: '#f8f9fa',
          borderBottom: '1px solid #e0e0e0', fontSize: '13px', color: '#555',
          marginBottom: '15px', borderRadius: '4px'
        }}>
          <label
            onClick={() => setIncludeDrafts(prev => !prev)}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}
          >
            <div
              style={{
                width: '36px', height: '20px', borderRadius: '10px',
                backgroundColor: includeDrafts ? '#1976d2' : '#ccc',
                position: 'relative', cursor: 'pointer',
                transition: 'background-color 0.2s'
              }}
            >
              <div style={{
                width: '16px', height: '16px', borderRadius: '50%',
                backgroundColor: '#fff', position: 'absolute',
                top: '2px', left: includeDrafts ? '18px' : '2px',
                transition: 'left 0.2s',
                boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
              }} />
            </div>
            <span>Include Draft RFIs</span>
          </label>
          
          {/* PDF Report Section */}
          <div style={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: '8px',
            padding: '4px 8px',
            border: '1px solid #ddd',
            borderRadius: '4px',
            backgroundColor: '#fff'
          }}>
            <span style={{ fontSize: '12px', color: '#666', fontWeight: '500' }}>PDF Report:</span>
            <label
              onClick={() => setIncludeCharts(prev => !prev)}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none', fontSize: '12px' }}
              title="Toggle to include/exclude charts in the PDF report"
            >
              <div
                style={{
                  width: '32px', height: '18px', borderRadius: '9px',
                  backgroundColor: includeCharts ? '#1976d2' : '#ccc',
                  position: 'relative', cursor: 'pointer',
                  transition: 'background-color 0.2s'
                }}
              >
                <div style={{
                  width: '14px', height: '14px', borderRadius: '50%',
                  backgroundColor: '#fff', position: 'absolute',
                  top: '2px', left: includeCharts ? '16px' : '2px',
                  transition: 'left 0.2s',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                }} />
              </div>
              <span>Include Charts</span>
            </label>
            <div style={{ width: '1px', height: '20px', backgroundColor: '#ddd' }} />
            <button
              onClick={handlePrintReport}
              disabled={isGeneratingPDF}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                backgroundColor: 'transparent',
                color: isGeneratingPDF ? '#999' : '#333',
                border: 'none',
                borderRadius: '2px',
                cursor: isGeneratingPDF ? 'not-allowed' : 'pointer',
                fontSize: '13px',
                fontWeight: '400',
                opacity: isGeneratingPDF ? 0.6 : 1
              }}
              onMouseOver={(e) => !isGeneratingPDF && (e.currentTarget.style.backgroundColor = '#f0f0f0')}
              onMouseOut={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              {isGeneratingPDF ? (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: 'spin 1s linear infinite' }}>
                    <circle cx="12" cy="12" r="10"></circle>
                    <path d="M12 6v6l4 2"></path>
                  </svg>
                  Generating...
                </>
              ) : (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                  </svg>
                  Download
                </>
              )}
            </button>
          </div>
        </div>

        {/* RFI Status Overview - Expandable Panel */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.statusOverview)} onClick={() => toggleTile('statusOverview')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>RFI Status Overview</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({totalRFIs} Total RFIs | {overdueCount} Overdue)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.statusOverview ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.statusOverview && (
            <div style={tileContentStyle}>
              {/* Summary Cards Row */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '15px', marginBottom: '25px' }}>
                {/* Total RFIs Card */}
                <div style={{ padding: '15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#333' }}>{totalRFIs}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Total RFIs</div>
                </div>

                {/* Overdue Card */}
                <div style={{ padding: '15px', background: overdueCount > 0 ? '#fff5f5' : '#f8f9fa', borderRadius: '6px', border: `1px solid ${overdueCount > 0 ? '#ffcdd2' : '#e9ecef'}`, textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: overdueCount > 0 ? '#f44336' : '#333' }}>{overdueCount}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Overdue</div>
                </div>

                {/* Answered On Time Card */}
                <div style={{ padding: '15px', background: '#f1f8e9', borderRadius: '6px', border: '1px solid #dcedc8', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#4caf50' }}>{onTimeCount}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Answered On Time</div>
                </div>

                {/* Answered Late Card */}
                <div style={{ padding: '15px', background: '#fff8e1', borderRadius: '6px', border: '1px solid #fff9c4', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#ff9800' }}>{lateCount}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Answered Late</div>
                </div>

                {/* Pending On Time Card */}
                <div style={{ padding: '15px', background: '#e3f2fd', borderRadius: '6px', border: '1px solid #bbdefb', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#2196f3' }}>{pendingOnTimeCount}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Pending (On Time)</div>
                </div>
              </div>

              {/* Charts Row - Status, Cost Impact, Schedule Impact */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px', marginBottom: '20px' }}>
                {/* RFI Status Distribution Chart - Pie */}
                <div ref={statusChartRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>RFI Distribution by Status</h4>
                  {statusChartData.length > 0 ? (
                    <AccumulationChartComponent
                      id="rfiStatusChart"
                      legendSettings={{ visible: true, position: 'Bottom', textStyle: { color: '#333' } }}
                      tooltip={{ enable: true, format: '${point.x}: ${point.y} RFIs (${point.percentage}%)' }}
                      height="280px"
                      enableSmartLabels={true}
                      pointRender={args => { if (args.fill) args.border = { width: 0 }; }}
                    >
                      <Inject services={[PieSeries, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel]} />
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
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#999' }}>No data</div>
                  )}
                </div>

                {/* Cost Impact Distribution Chart - Pie */}
                <div ref={costImpactChartRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Cost Impact Distribution</h4>
                  {costImpactData.length > 0 ? (
                    <AccumulationChartComponent
                      id="rfiCostImpactChart"
                      legendSettings={{ visible: true, position: 'Bottom', textStyle: { color: '#333' } }}
                      tooltip={{ enable: true, format: '${point.x}: ${point.y} RFIs (${point.percentage}%)' }}
                      height="280px"
                      enableSmartLabels={true}
                      pointRender={args => { if (args.fill) args.border = { width: 0 }; }}
                    >
                      <Inject services={[PieSeries, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel]} />
                      <AccumulationSeriesCollectionDirective>
                        <AccumulationSeriesDirective
                          dataSource={costImpactData}
                          xName="impact"
                          yName="count"
                          pointColorMapping="color"
                          innerRadius="0%"
                          dataLabel={{
                            visible: true,
                            position: 'Outside',
                            name: 'impact',
                            font: { fontWeight: '400', size: '14px', color: '#333' },
                            connectorStyle: { length: '8px', type: 'Curve' }
                          }}
                        />
                      </AccumulationSeriesCollectionDirective>
                    </AccumulationChartComponent>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#999' }}>No data</div>
                  )}
                </div>

                {/* Schedule Impact Distribution Chart - Pie */}
                <div ref={scheduleImpactChartRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Schedule Impact Distribution</h4>
                  {scheduleImpactData.length > 0 ? (
                    <AccumulationChartComponent
                      id="rfiScheduleImpactChart"
                      legendSettings={{ visible: true, position: 'Bottom', textStyle: { color: '#333' } }}
                      tooltip={{ enable: true, format: '${point.x}: ${point.y} RFIs (${point.percentage}%)' }}
                      height="280px"
                      enableSmartLabels={true}
                      pointRender={args => { if (args.fill) args.border = { width: 0 }; }}
                    >
                      <Inject services={[PieSeries, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel]} />
                      <AccumulationSeriesCollectionDirective>
                        <AccumulationSeriesDirective
                          dataSource={scheduleImpactData}
                          xName="impact"
                          yName="count"
                          pointColorMapping="color"
                          innerRadius="0%"
                          dataLabel={{
                            visible: true,
                            position: 'Outside',
                            name: 'impact',
                            font: { fontWeight: '400', size: '14px', color: '#333' },
                            connectorStyle: { length: '8px', type: 'Curve' }
                          }}
                        />
                      </AccumulationSeriesCollectionDirective>
                    </AccumulationChartComponent>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#999' }}>No data</div>
                  )}
                </div>
              </div>

              {/* Impact Summary */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px', padding: '10px 0', justifyContent: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '15px', padding: '10px 15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef' }}>
                  <span style={{ fontSize: '13px', fontWeight: '600', color: '#495057' }}>Cost Impact:</span>
                  <span style={{ fontSize: '13px', color: '#f44336' }}>Yes: {costImpactCounts.Yes}</span>
                  <span style={{ fontSize: '13px', color: '#4caf50' }}>No: {costImpactCounts.No}</span>
                  <span style={{ fontSize: '13px', color: '#9e9e9e' }}>Unknown: {costImpactCounts.Unknown}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '15px', padding: '10px 15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef' }}>
                  <span style={{ fontSize: '13px', fontWeight: '600', color: '#495057' }}>Schedule Impact:</span>
                  <span style={{ fontSize: '13px', color: '#ff9800' }}>Yes: {scheduleImpactCounts.Yes}</span>
                  <span style={{ fontSize: '13px', color: '#4caf50' }}>No: {scheduleImpactCounts.No}</span>
                  <span style={{ fontSize: '13px', color: '#9e9e9e' }}>Unknown: {scheduleImpactCounts.Unknown}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Overdue Analysis - Expandable Panel */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.overdueAnalysis)} onClick={() => toggleTile('overdueAnalysis')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>RFI Overdue Response Analysis</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({overdueCount} Overdue | {lateCount} Late Responses)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.overdueAnalysis ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.overdueAnalysis && (
            <div style={tileContentStyle}>
              {/* Response Status, Response Performance & Open RFI Aging - Same row as other charts */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px', marginBottom: '20px' }}>
                {/* Response Status Chart - Pie */}
                <div ref={responseStatusChartRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Response Status Breakdown</h4>
                  <AccumulationChartComponent
                    id="rfiOverdueChart"
                    legendSettings={{ visible: true, position: 'Bottom', textStyle: { color: '#333' } }}
                    tooltip={{ enable: true, format: '${point.x}: ${point.y} RFIs (${point.percentage}%)' }}
                    height="280px"
                    enableSmartLabels={true}
                    pointRender={args => { if (args.fill) args.border = { width: 0 }; }}
                  >
                    <Inject services={[PieSeries, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel]} />
                    <AccumulationSeriesCollectionDirective>
                      <AccumulationSeriesDirective
                        dataSource={overdueChartData}
                        xName="category"
                        yName="count"
                        pointColorMapping="color"
                        innerRadius="0%"
                        dataLabel={{
                          visible: true,
                          position: 'Outside',
                          name: 'category',
                          font: { fontWeight: '400', size: '14px', color: '#333' },
                          connectorStyle: { length: '8px', type: 'Curve' }
                        }}
                      />
                    </AccumulationSeriesCollectionDirective>
                  </AccumulationChartComponent>
                </div>
                
                {/* Response Performance Card */}
                <div ref={responsePerformanceRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Response Performance</h4>
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '20px' }}>
                    <div style={{ 
                      width: '130px', 
                      height: '130px', 
                      borderRadius: '50%', 
                      background: responsePerformance.avg >= 0 
                        ? 'linear-gradient(135deg, #4caf50, #81c784)' 
                        : 'linear-gradient(135deg, #f44336, #ef5350)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      alignItems: 'center',
                      color: '#fff',
                      boxShadow: '0 4px 15px rgba(0,0,0,0.15)'
                    }}>
                      <div style={{ fontSize: '32px', fontWeight: '700' }}>
                        {responsePerformance.avg >= 0 ? '+' : ''}{responsePerformance.avg}
                      </div>
                      <div style={{ fontSize: '13px', opacity: 0.9 }}>days avg</div>
                      <div style={{ fontSize: '13px', opacity: 0.8, marginTop: '2px' }}>
                        {responsePerformance.avg >= 0 ? 'EARLY' : 'LATE'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-around', textAlign: 'center', marginBottom: '15px' }}>
                    <div>
                      <div style={{ fontSize: '18px', fontWeight: '600', color: '#4caf50' }}>
                        +{responsePerformance.earliest}
                      </div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Best (days early)</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '18px', fontWeight: '600', color: '#f44336' }}>
                        {responsePerformance.latest}
                      </div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Worst (days late)</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '20px', padding: '10px', background: '#f0f0f0', borderRadius: '6px' }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '16px', fontWeight: '600', color: '#4caf50' }}>{responsePerformance.onTimeCount}</div>
                      <div style={{ fontSize: '13px', color: '#666' }}>On Time</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '16px', fontWeight: '600', color: '#f44336' }}>{responsePerformance.lateCount}</div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Late</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '16px', fontWeight: '600', color: '#2196f3' }}>{responsePerformance.count}</div>
                      <div style={{ fontSize: '13px', color: '#666' }}>Total</div>
                    </div>
                  </div>
                </div>

                {/* Open RFI Aging Chart */}
                <div ref={openRFIAgingRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>
                    Open RFI Aging ({totalOpenRFIs} pending)
                  </h4>
                  {totalOpenRFIs > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      {openRFIAgingData.map(item => {
                        const percentage = totalOpenRFIs > 0 ? (item.count / totalOpenRFIs) * 100 : 0;
                        return (
                          <div key={item.range}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                              <span style={{ fontSize: '13px', color: '#495057', fontWeight: '500' }}>{item.range}</span>
                              <span style={{ fontSize: '13px', color: '#666' }}>{item.count} RFIs ({percentage.toFixed(0)}%)</span>
                            </div>
                            <div style={{ 
                              height: '24px', 
                              background: '#e9ecef', 
                              borderRadius: '4px', 
                              overflow: 'hidden',
                              position: 'relative'
                            }}>
                              <div style={{ 
                                width: `${percentage}%`, 
                                height: '100%', 
                                background: item.color,
                                borderRadius: '4px',
                                transition: 'width 0.3s ease',
                                minWidth: item.count > 0 ? '20px' : '0'
                              }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50' }}>
                      <div style={{ fontSize: '40px', marginBottom: '10px' }}>✓</div>
                      <div>No open RFIs - all caught up!</div>
                    </div>
                  )}
                </div>
              </div>

              {/* Summary Statistics */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px', marginTop: '20px' }}>
                <div style={{ padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
                  <h5 style={{ margin: '0 0 10px 0', color: '#495057' }}>Response Rate</h5>
                  <div style={{ fontSize: '13px', color: '#666' }}>
                    <div>Total RFIs: {totalRFIs}</div>
                    <div>Answered: {onTimeCount + lateCount}</div>
                    <div style={{ fontWeight: 'bold', color: totalRFIs > 0 ? '#333' : '#666' }}>
                      Rate: {totalRFIs > 0 ? (((onTimeCount + lateCount) / totalRFIs) * 100).toFixed(1) : 0}%
                    </div>
                  </div>
                </div>

                <div style={{ padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
                  <h5 style={{ margin: '0 0 10px 0', color: '#495057' }}>On-Time Performance</h5>
                  <div style={{ fontSize: '13px', color: '#666' }}>
                    <div>On Time: {onTimeCount}</div>
                    <div>Late: {lateCount}</div>
                    <div style={{ fontWeight: 'bold', color: (onTimeCount + lateCount) > 0 && (onTimeCount / (onTimeCount + lateCount)) >= 0.8 ? '#4caf50' : '#f44336' }}>
                      Rate: {(onTimeCount + lateCount) > 0 ? ((onTimeCount / (onTimeCount + lateCount)) * 100).toFixed(1) : 0}%
                    </div>
                  </div>
                </div>

                <div style={{ padding: '15px', background: overdueCount > 0 ? '#fff5f5' : '#f8f9fa', border: `1px solid ${overdueCount > 0 ? '#ffcdd2' : '#e9ecef'}`, borderRadius: '4px' }}>
                  <h5 style={{ margin: '0 0 10px 0', color: '#495057' }}>Overdue Summary</h5>
                  <div style={{ fontSize: '13px', color: '#666' }}>
                    <div>Currently Overdue: <span style={{ fontWeight: '600', color: '#f44336' }}>{overdueCount}</span></div>
                    <div>Previously Late: <span style={{ fontWeight: '600', color: '#ff9800' }}>{lateCount}</span></div>
                    {overdueCount > 0 ? (
                      <div style={{ marginTop: '8px' }}>
                        <button
                          onClick={() => setShowOverdueList(!showOverdueList)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '6px 10px',
                            fontSize: '12px',
                            background: '#f44336',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            fontWeight: '600',
                            width: '100%',
                            justifyContent: 'center'
                          }}
                        >
                          <span style={{ fontSize: '10px' }}>{showOverdueList ? '▼' : '▶'}</span>
                          <span>{overdueCount} require attention</span>
                        </button>
                        {showOverdueList && (
                          <div style={{
                            marginTop: '8px',
                            background: '#fff',
                            border: '1px solid #ffcdd2',
                            borderRadius: '4px',
                            maxHeight: '200px',
                            overflowY: 'auto'
                          }}>
                            {overdueRFIs.map(rfi => {
                              const dueDate = new Date(rfi.DueDate);
                              const daysOverdue = Math.ceil((today - dueDate) / (1000 * 60 * 60 * 24));
                              return (
                                <div
                                  key={rfi.Id}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    padding: '8px 10px',
                                    borderBottom: '1px solid #ffebee',
                                    fontSize: '11px',
                                    gap: '8px'
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1, minWidth: 0 }}>
                                    <span style={{ fontWeight: '600', color: '#f44336', whiteSpace: 'nowrap' }}>
                                      {formatRFINumber(rfi.RFINumber)}
                                    </span>
                                    <span style={{ 
                                      color: '#666', 
                                      overflow: 'hidden', 
                                      textOverflow: 'ellipsis', 
                                      whiteSpace: 'nowrap',
                                      flex: 1
                                    }} title={rfi.Title}>
                                      {rfi.Title}
                                    </span>
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}>
                                    <span style={{ fontSize: '10px', color: '#f44336', fontWeight: '500' }}>
                                      {daysOverdue}d late
                                    </span>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        window.open(`${window.location.origin}${window.location.pathname}?rfiId=${rfi.Id}`, '_blank');
                                      }}
                                      title="Open RFI in new window"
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
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ fontWeight: 'bold', color: '#4caf50', marginTop: '8px' }}>
                        ✓ All on track
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Overdue RFIs by Priority - Separate Expandable Panel */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.overduePriority)} onClick={() => toggleTile('overduePriority')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Overdue RFIs by Priority</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({overdueCount} Total Overdue)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.overduePriority ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.overduePriority && (
            <div style={tileContentStyle}>
              {overdueByPriorityData.length > 0 ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px' }}>
                  {overdueByPriorityData.map(item => {
                    const priorityColors = {
                      'Urgent': '#f44336',
                      'High': '#ff9800',
                      'Normal': '#2196f3',
                      'Low': '#9e9e9e'
                    };
                    const isExpanded = expandedPriorities[item.priority];
                    return (
                      <div key={item.priority} style={{ padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <span style={{ fontSize: '13px', fontWeight: '600', color: '#333' }}>{item.priority}</span>
                          <span style={{ fontSize: '20px', fontWeight: '700', color: priorityColors[item.priority] || '#666' }}>{item.count}</span>
                        </div>
                        <div style={{ height: '6px', background: '#e9ecef', borderRadius: '3px', overflow: 'hidden', marginBottom: '8px' }}>
                          <div style={{
                            width: `${overdueCount > 0 ? (item.count / overdueCount) * 100 : 0}%`,
                            height: '100%',
                            background: priorityColors[item.priority] || '#666',
                            borderRadius: '3px',
                            transition: 'width 0.3s ease'
                          }}></div>
                        </div>
                        {/* Small dropdown to show RFI numbers */}
                        <button
                          onClick={() => togglePriorityDropdown(item.priority)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                            background: 'none',
                            border: 'none',
                            padding: '4px 0',
                            cursor: 'pointer',
                            fontSize: '11px',
                            color: '#666',
                            width: '100%',
                            justifyContent: 'flex-start'
                          }}
                        >
                          <span style={{ fontSize: '10px' }}>{isExpanded ? '▼' : '▶'}</span>
                          <span>Show RFIs ({item.count})</span>
                        </button>
                        {isExpanded && (
                          <div style={{
                            marginTop: '6px',
                            padding: '8px',
                            background: '#fff',
                            border: '1px solid #e0e0e0',
                            borderRadius: '4px',
                            maxHeight: '120px',
                            overflowY: 'auto'
                          }}>
                            {item.rfis.map(rfi => (
                              <div
                                key={rfi.Id}
                                style={{
                                  padding: '4px 6px',
                                  fontSize: '11px',
                                  color: '#333',
                                  borderBottom: '1px solid #f0f0f0',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: '6px'
                                }}
                              >
                                <span style={{ fontWeight: '600', color: priorityColors[item.priority] }}>
                                  {formatRFINumber(rfi.RFINumber)}
                                </span>
                                <span style={{ color: '#999', fontSize: '10px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={rfi.Title}>
                                  {rfi.Title}
                                </span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    window.open(`${window.location.origin}${window.location.pathname}?rfiId=${rfi.Id}`, '_blank');
                                  }}
                                  title="Open RFI in new window"
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    cursor: 'pointer',
                                    padding: '2px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    color: '#666',
                                    flexShrink: 0
                                  }}
                                >
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M19 19H5V5h7V3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/>
                                  </svg>
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50', fontWeight: '500' }}>
                  No overdue RFIs - all on track!
                </div>
              )}
            </div>
          )}
        </div>

        {/* RFIs Pending Response - Expandable Panel with Grid */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.pendingResponse)} onClick={() => toggleTile('pendingResponse')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>RFIs Pending Response</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({pendingRFIsList.length} RFIs)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.pendingResponse ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.pendingResponse && (
            <div style={tileContentStyle}>
              {pendingRFIsList.length > 0 ? (
                <>
                  {/* Action buttons */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '10px' }}>
                    <button
                      onClick={exportPendingToExcel}
                      title="Download as Excel (CSV)"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 12px',
                        backgroundColor: 'transparent',
                        color: '#333',
                        border: 'none',
                        borderRadius: '2px',
                        cursor: 'pointer',
                        fontSize: '13px',
                        fontWeight: '400'
                      }}
                      onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#f0f0f0'}
                      onMouseOut={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="7 10 12 15 17 10"/>
                        <line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                      Excel
                    </button>
                    <button
                      onClick={copyPendingToClipboard}
                      title="Copy to Clipboard (for Excel paste)"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 12px',
                        backgroundColor: 'transparent',
                        color: '#333',
                        border: 'none',
                        borderRadius: '2px',
                        cursor: 'pointer',
                        fontSize: '13px',
                        fontWeight: '400'
                      }}
                      onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#f0f0f0'}
                      onMouseOut={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                      </svg>
                      Copy
                    </button>
                  </div>
                  
                  {/* Syncfusion Grid with Excel-style filters */}
                  <GridComponent
                    dataSource={pendingRFIsList}
                    allowFiltering={true}
                    filterSettings={{ type: 'Excel' }}
                    allowSorting={true}
                    allowResizing={true}
                    height='auto'
                  >
                    <ColumnsDirective>
                      <ColumnDirective 
                        headerText='' 
                        width='40'
                        textAlign='Center'
                        allowFiltering={false}
                        allowSorting={false}
                        template={(props) => (
                          <button
                            onClick={() => window.open(`${window.location.origin}${window.location.pathname}?rfiId=${props.Id}`, '_blank')}
                            title="Open RFI in new window"
                            style={{
                              background: 'none',
                              border: 'none',
                              cursor: 'pointer',
                              padding: '2px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#666'
                            }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                              <polyline points="15 3 21 3 21 9" />
                              <line x1="10" y1="14" x2="21" y2="3" />
                            </svg>
                          </button>
                        )}
                      />
                      <ColumnDirective 
                        field='RFINumber' 
                        headerText='RFI #' 
                        width='90'
                        template={(props) => formatRFINumber(props.RFINumber)}
                      />
                      <ColumnDirective 
                        field='Title' 
                        headerText='Title' 
                        width='250'
                        clipMode='EllipsisWithTooltip'
                      />
                      <ColumnDirective 
                        field='Priority' 
                        headerText='Priority' 
                        width='100'
                      />
                      <ColumnDirective 
                        field='Status' 
                        headerText='Status' 
                        width='120'
                      />
                      <ColumnDirective 
                        field='dueDateFormatted' 
                        headerText='Due Date' 
                        width='110'
                        textAlign='Right'
                        template={(props) => (
                          <span style={{
                            color: props.isOverdue ? '#d32f2f' : '#333',
                            fontWeight: props.isOverdue ? '600' : '400'
                          }}>
                            {props.dueDateFormatted}
                          </span>
                        )}
                      />
                      <ColumnDirective 
                        field='daysOverdue' 
                        headerText='Days Overdue' 
                        width='120'
                        textAlign='Right'
                        template={(props) => (
                          <span style={{
                            color: props.daysOverdue ? '#d32f2f' : '#333',
                            fontWeight: props.daysOverdue ? '600' : '400'
                          }}>
                            {props.daysOverdue ? `${props.daysOverdue} days` : ''}
                          </span>
                        )}
                      />
                    </ColumnsDirective>
                    <GridInject services={[Filter, Sort, Resize]} />
                  </GridComponent>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50', fontWeight: '500' }}>
                  No pending RFIs - all responses complete!
                </div>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

export default RFIKPIs;
