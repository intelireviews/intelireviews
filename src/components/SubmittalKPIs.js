import React, { useState, useEffect, useRef } from 'react';
import { AccumulationChartComponent, AccumulationSeriesCollectionDirective, AccumulationSeriesDirective, Inject, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel, PieSeries, ChartComponent, SeriesCollectionDirective, SeriesDirective, ColumnSeries, SplineSeries, Category, Legend, Tooltip } from '@syncfusion/ej2-react-charts';
import { GridComponent, ColumnsDirective, ColumnDirective, Inject as GridInject, Filter, Sort, Resize, Group, Toolbar } from '@syncfusion/ej2-react-grids';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import html2canvas from 'html2canvas';
import API_BASE_URL from '../config/api';
import { getCurrentUser, getAuthHeaders } from '../utils/auth';

const SUBMITTALS_URL = `${API_BASE_URL}/api/submittals`;
const WORKFLOW_STATUS_URL = `${API_BASE_URL}/api/submittal-workflow-status`;
const RETURN_STATUS_URL = `${API_BASE_URL}/api/submittal-statuses`;
const PROJECTS_URL = `${API_BASE_URL}/api/projects`;
const FUNCTIONS_URL = `${API_BASE_URL}/api/functions`;

function SubmittalKPIs({ projectId = 1 }) {
  const [submittalData, setSubmittalData] = useState([]);
  const [submittalDataForKpi, setSubmittalDataForKpi] = useState([]);
  const [workflowStatuses, setWorkflowStatuses] = useState([]);
  const [returnStatuses, setReturnStatuses] = useState([]);
  const [projectInfo, setProjectInfo] = useState(null);
  const [functions, setFunctions] = useState([]);
  const [selectedFunctionId, setSelectedFunctionId] = useState('');
  const [loading, setLoading] = useState(true);
  const [expandedTiles, setExpandedTiles] = useState({
    statusOverview: true,
    overdueAnalysis: false,
    overduePriority: false,
    pendingResubmittals: false,
    pendingReview: false,
    submittalProgress: true
  });
  const [progressChartYear, setProgressChartYear] = useState(() => new Date().getFullYear());
  const [expandedPriorities, setExpandedPriorities] = useState({});
  const [expandedResubmittalPriorities, setExpandedResubmittalPriorities] = useState({});
  const [includeCharts, setIncludeCharts] = useState(true);
  const [useBaseline, setUseBaseline] = useState(true);
  const [showOnlyOverduePendingReview, setShowOnlyOverduePendingReview] = useState(false);
  const [showOnlyOverduePendingResubmittal, setShowOnlyOverduePendingResubmittal] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const reportRef = useRef(null);
  const statusChartRef = useRef(null);
  const returnStatusChartRef = useRef(null);
  const typeChartRef = useRef(null);
  const submittalPerformanceRef = useRef(null);
  const responsePerformanceRef = useRef(null);
  const agingChartRef = useRef(null);
  const pendingReviewGridRef = useRef(null);
  const pendingResubmittalGridRef = useRef(null);
  const overdueGridRef = useRef(null);

  const toggleTile = (tileName) => {
    setExpandedTiles(prev => ({ ...prev, [tileName]: !prev[tileName] }));
  };

  const togglePriorityDropdown = (priority) => {
    setExpandedPriorities(prev => ({ ...prev, [priority]: !prev[priority] }));
  };

  const toggleResubmittalPriorityDropdown = (priority) => {
    setExpandedResubmittalPriorities(prev => ({ ...prev, [priority]: !prev[priority] }));
  };

  const formatSubmittalNumber = (num) => {
    if (num == null || num === '') return '—';
    return String(num);
  };

  // Distinct palette for all pie charts (visually distinct, no borders)
  const chartColorPalette = ['#1976d2', '#388e3c', '#f57c00', '#7b1fa2', '#c62828', '#00838f', '#558b2f', '#d84315', '#5e35b1', '#00695c', '#ef6c00', '#283593', '#ad1457', '#1565c0', '#2e7d32', '#f9a825'];

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const headers = await getAuthHeaders();
        const submittalsUrl = projectId
          ? `${SUBMITTALS_URL}?projectId=${projectId}&showObsolete=1`
          : SUBMITTALS_URL + '?showObsolete=1';
        const kpiSubmittalsUrl = projectId ? `${SUBMITTALS_URL}?projectId=${projectId}&showObsolete=1` : SUBMITTALS_URL + '?showObsolete=1';
        const functionsUrl = projectId ? `${FUNCTIONS_URL}?projectId=${projectId}` : FUNCTIONS_URL;
        const [subRes, kpiRes, workflowRes, returnRes, projectRes, functionsRes] = await Promise.all([
          fetch(submittalsUrl, { headers }),
          fetch(kpiSubmittalsUrl, { headers }),
          fetch(WORKFLOW_STATUS_URL, { headers }),
          fetch(projectId ? `${RETURN_STATUS_URL}?projectId=${projectId}` : RETURN_STATUS_URL, { headers }),
          fetch(`${PROJECTS_URL}/${projectId}`, { headers }),
          fetch(functionsUrl, { headers })
        ]);
        if (subRes.ok) {
          const data = await subRes.json();
          setSubmittalData(Array.isArray(data) ? data : []);
        }
        if (kpiRes.ok) {
          const data = await kpiRes.json();
          setSubmittalDataForKpi(Array.isArray(data) ? data : []);
        }
        if (workflowRes.ok) {
          const data = await workflowRes.json();
          setWorkflowStatuses(Array.isArray(data) ? data : []);
        }
        if (returnRes.ok) {
          const data = await returnRes.json();
          setReturnStatuses(Array.isArray(data) ? data : []);
        }
        if (projectRes.ok) {
          const data = await projectRes.json();
          setProjectInfo(data);
        }
        if (functionsRes.ok) {
          const data = await functionsRes.json();
          setFunctions(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        setSubmittalData([]);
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
        const url = projectId
          ? `${SUBMITTALS_URL}?projectId=${projectId}&showObsolete=1`
          : SUBMITTALS_URL + '?showObsolete=1';
        const kpiUrl = projectId ? `${SUBMITTALS_URL}?projectId=${projectId}&showObsolete=1` : SUBMITTALS_URL + '?showObsolete=1';
        const [res, kpiRes] = await Promise.all([fetch(url, { headers }), fetch(kpiUrl, { headers })]);
        if (res.ok) {
          const data = await res.json();
          setSubmittalData(Array.isArray(data) ? data : []);
        }
        if (kpiRes.ok) {
          const data = await kpiRes.json();
          setSubmittalDataForKpi(Array.isArray(data) ? data : []);
        }
      } catch (err) {}
    }, 30000);
    return () => clearInterval(interval);
  }, [projectId]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const filteredData = selectedFunctionId
    ? submittalData.filter(item => item.FunctionId === selectedFunctionId)
    : submittalData;

  const filteredDataForKpi = selectedFunctionId
    ? submittalDataForKpi.filter(item => item.FunctionId === selectedFunctionId)
    : submittalDataForKpi;

  const totalSubmittals = filteredData.length;

  const statusCounts = {};
  const statusColorMap = {};
  workflowStatuses.forEach(s => {
    statusCounts[s.StatusName] = 0;
    statusColorMap[s.StatusName] = s.Color || '#999';
  });
  filteredData.forEach(item => {
    if ((item.SubmittalStatus || '').toLowerCase() === 'obsolete') return;
    const s = item.SubmittalStatus || 'Unknown';
    statusCounts[s] = (statusCounts[s] || 0) + 1;
    if (!statusColorMap[s]) statusColorMap[s] = item.SubmittalStatusColor || '#999';
  });
  const statusChartData = Object.entries(statusCounts)
    .filter(([, c]) => c > 0)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([status, count], i) => ({ status, count, color: chartColorPalette[i % chartColorPalette.length] }));

  const returnCounts = {};
  const returnColorMap = {};
  returnStatuses.forEach(r => {
    returnCounts[r.StatusName] = 0;
    returnColorMap[r.StatusName] = r.Color || '#999';
  });
  filteredData.forEach(item => {
    const r = item.ReturnStatus || '—';
    if (r !== '—') {
      returnCounts[r] = (returnCounts[r] || 0) + 1;
      if (!returnColorMap[r]) returnColorMap[r] = item.ReturnStatusColor || '#999';
    }
  });
  const returnChartData = Object.entries(returnCounts)
    .filter(([, c]) => c > 0)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([status, count], i) => ({ status, count, color: chartColorPalette[i % chartColorPalette.length] }));

  const isTransmitted = (item) => (item.SubmittalStatus || '').toLowerCase() === 'transmitted';
  const isObsolete = (item) => (item.SubmittalStatus || '').toLowerCase() === 'obsolete';

  const typeCounts = {};
  filteredData.forEach(item => {
    const t = item.SubmittalType || 'Unspecified';
    typeCounts[t] = (typeCounts[t] || 0) + 1;
  });
  const typeChartData = Object.entries(typeCounts)
    .filter(([, c]) => c > 0)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([type, count], i) => ({ type, count, color: chartColorPalette[i % chartColorPalette.length] }));

  // Completion by submittal type: "complete" = transmitted (on time, late, or pending customer response)
  const completionByType = typeChartData.map(({ type, color }) => {
    const ofType = filteredData.filter(item => (item.SubmittalType || 'Unspecified') === type && !isObsolete(item));
    const total = ofType.length;
    const completed = ofType.filter(isTransmitted).length;
    const remaining = total - completed;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { type, total, completed, remaining, percent, color };
  });

  // Monthly transmitted counts, customer response counts, and cumulative progress (non-decreasing) for selected year
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyProgressData = (() => {
    const year = progressChartYear;
    let cumTransmitted = 0;
    let cumResponse = 0;
    return monthNames.map((month, i) => {
      const monthIndex = i + 1;
      const start = new Date(year, monthIndex - 1, 1);
      const end = new Date(year, monthIndex, 0);
      end.setHours(23, 59, 59, 999);
      const count = filteredData.filter(item => {
        if (isObsolete(item) || !item.DateTransmitted) return false;
        const d = new Date(item.DateTransmitted);
        return d >= start && d <= end;
      }).length;
      const responseCount = filteredData.filter(item => {
        if (isObsolete(item) || !item.ReturnStatusDate) return false;
        const d = new Date(item.ReturnStatusDate);
        return d >= start && d <= end;
      }).length;
      cumTransmitted += count;
      cumResponse += responseCount;
      return {
        month,
        count,
        responseCount,
        cumulative: cumTransmitted,
        cumulativeResponse: cumResponse
      };
    });
  })();

  const getDueDate = (item) => {
    const raw = useBaseline ? item.BaselineRequiredDate : (item.ActualRequiredDate ?? item.BaselineRequiredDate);
    const d = raw ? new Date(raw) : null;
    if (d) d.setHours(0, 0, 0, 0);
    return d;
  };

  // Transmittal overdue: not yet transmitted, not obsolete, has due date, and due date is in the past (respects Baseline/Replanned toggle)
  const overdueSubmittals = filteredData.filter(item => {
    if (isTransmitted(item) || isObsolete(item)) return false;
    const due = getDueDate(item);
    if (!due) return false;
    return due.getTime() < today.getTime();
  });

  const transmittedOnTime = filteredData.filter(item => {
    if (!isTransmitted(item) || isObsolete(item) || !item.DateTransmitted) return false;
    const due = getDueDate(item);
    if (!due) return false;
    const transmitted = new Date(item.DateTransmitted);
    transmitted.setHours(0, 0, 0, 0);
    return transmitted <= due;
  });

  const transmittedLate = filteredData.filter(item => {
    if (!isTransmitted(item) || isObsolete(item) || !item.DateTransmitted) return false;
    const due = getDueDate(item);
    if (!due) return false;
    const transmitted = new Date(item.DateTransmitted);
    transmitted.setHours(0, 0, 0, 0);
    return transmitted > due;
  });

  const pendingTransmittal = filteredData.filter(item => {
    if (isTransmitted(item) || isObsolete(item)) return false;
    const due = getDueDate(item);
    if (!due) return true;
    return due >= today;
  });

  const pendingCustomerResponse = filteredData.filter(item => {
    if (!isTransmitted(item) || isObsolete(item)) return false;
    const returnStatus = (item.ReturnStatus || '').toLowerCase();
    return item.ReturnStatusId == null || returnStatus === 'pending';
  });

  const overdueCount = overdueSubmittals.length;
  const onTimeCount = transmittedOnTime.length;
  const lateCount = transmittedLate.length;
  const pendingTransmittalCount = pendingTransmittal.length;
  const pendingCustomerResponseCount = pendingCustomerResponse.length;

  // Review performance: customer response – expected response date (ReviewDueDate) vs actual (ReturnStatusDate)
  const getReviewPerformanceStats = () => {
    const withResponse = filteredData.filter(item => {
      if (!isTransmitted(item) || isObsolete(item)) return false;
      if (!item.ReturnStatusDate) return false;
      const reviewDue = item.ReviewDueDate ? new Date(item.ReviewDueDate) : null;
      return !!reviewDue;
    });
    if (withResponse.length === 0) return { avg: 0, earliest: 0, latest: 0, count: 0, onTimeCount: 0, lateCount: 0 };
    const daysEarlyLate = withResponse.map(item => {
      const reviewDue = new Date(item.ReviewDueDate);
      reviewDue.setHours(0, 0, 0, 0);
      const actual = new Date(item.ReturnStatusDate);
      actual.setHours(0, 0, 0, 0);
      return Math.round((reviewDue.getTime() - actual.getTime()) / (1000 * 60 * 60 * 24));
    });
    const avg = Math.round(daysEarlyLate.reduce((a, b) => a + b, 0) / daysEarlyLate.length);
    const earliest = Math.max(...daysEarlyLate);
    const latest = Math.min(...daysEarlyLate);
    const onTimeCount = daysEarlyLate.filter(d => d >= 0).length;
    const lateCount = daysEarlyLate.filter(d => d < 0).length;
    return { avg, earliest, latest, count: withResponse.length, onTimeCount, lateCount };
  };
  const reviewPerformance = getReviewPerformanceStats();

  // Submittal performance: transmittal required date (Baseline/Replanned per toggle) vs actual DateTransmitted.
  // Uses submittalDataForKpi (includes obsolete) for project KPI.
  const getSubmittalPerformanceStats = () => {
    const source = filteredDataForKpi.length > 0 ? filteredDataForKpi : filteredData;
    const transmitted = source.filter(item => {
      if (!isTransmitted(item) || !item.DateTransmitted) return false;
      const due = getDueDate(item);
      return !!due;
    });
    if (transmitted.length === 0) return { avg: 0, earliest: 0, latest: 0, count: 0, onTimeCount: 0, lateCount: 0 };
    const daysEarlyLate = transmitted.map(item => {
      const due = getDueDate(item);
      const trans = new Date(item.DateTransmitted);
      trans.setHours(0, 0, 0, 0);
      return Math.round((due.getTime() - trans.getTime()) / (1000 * 60 * 60 * 24));
    });
    const avg = Math.round(daysEarlyLate.reduce((a, b) => a + b, 0) / daysEarlyLate.length);
    const earliest = Math.max(...daysEarlyLate);
    const latest = Math.min(...daysEarlyLate);
    const onTimeCount = daysEarlyLate.filter(d => d >= 0).length;
    const lateCount = daysEarlyLate.filter(d => d < 0).length;
    return { avg, earliest, latest, count: transmitted.length, onTimeCount, lateCount };
  };
  const submittalPerformance = getSubmittalPerformanceStats();

  const pendingNotTransmitted = filteredData.filter(item => !isTransmitted(item) && !isObsolete(item));
  const pendingReviewBase = filteredData.filter(item => isTransmitted(item) && !isObsolete(item));
  const getPendingAging = () => {
    const aging = {
      '0-7 days': { count: 0, color: '#4caf50' },
      '8-14 days': { count: 0, color: '#8bc34a' },
      '15-30 days': { count: 0, color: '#ff9800' },
      '30+ days': { count: 0, color: '#f44336' }
    };
    pendingReviewBase.forEach(item => {
      const refDate = item.DateTransmitted ? new Date(item.DateTransmitted) : null;
      if (!refDate) return;
      const days = Math.ceil((today - refDate) / (1000 * 60 * 60 * 24));
      if (days <= 7) aging['0-7 days'].count++;
      else if (days <= 14) aging['8-14 days'].count++;
      else if (days <= 30) aging['15-30 days'].count++;
      else aging['30+ days'].count++;
    });
    return Object.entries(aging).map(([range, data]) => ({ range, count: data.count, color: data.color }));
  };
  const agingData = getPendingAging();
  const totalPendingAging = agingData.reduce((s, i) => s + i.count, 0);

  const pendingList = pendingReviewBase.map(item => {
    const due = getDueDate(item);
    let daysOverdue = '';
    let isOverdue = false;
    if (due) {
      isOverdue = due < today;
      if (isOverdue) daysOverdue = String(Math.ceil((today - due) / (1000 * 60 * 60 * 24)));
    }
    return {
      ...item,
      reviewDueFormatted: due ? due.toLocaleDateString() : 'N/A',
      daysOverdue,
      isOverdue
    };
  });

  const priorityOrder = ['Critical', 'Urgent', 'High', 'Normal', 'Low'];
  const pendingReviewByPriorityMap = {};
  pendingList.forEach(item => {
    const p = (item.Priority || 'Normal').trim() || 'Normal';
    if (!pendingReviewByPriorityMap[p]) pendingReviewByPriorityMap[p] = [];
    pendingReviewByPriorityMap[p].push(item);
  });
  const pendingReviewByPriorityData = priorityOrder
    .filter(p => pendingReviewByPriorityMap[p]?.length > 0)
    .map(p => ({ priority: p, count: pendingReviewByPriorityMap[p].length, items: pendingReviewByPriorityMap[p] }));

  const pendingListFiltered = showOnlyOverduePendingReview ? pendingList.filter(i => i.isOverdue) : pendingList;
  const pendingReviewByPriorityMapFiltered = {};
  pendingListFiltered.forEach(item => {
    const p = (item.Priority || 'Normal').trim() || 'Normal';
    if (!pendingReviewByPriorityMapFiltered[p]) pendingReviewByPriorityMapFiltered[p] = [];
    pendingReviewByPriorityMapFiltered[p].push(item);
  });
  const pendingReviewByPriorityDataFiltered = priorityOrder
    .filter(p => pendingReviewByPriorityMapFiltered[p]?.length > 0)
    .map(p => ({ priority: p, count: pendingReviewByPriorityMapFiltered[p].length, items: pendingReviewByPriorityMapFiltered[p] }));

  // Pending resubmittals: revision > 0 and pending transmittal (not yet transmitted, not obsolete)
  const pendingResubmittalBase = filteredData.filter(item => {
    if (isTransmitted(item) || isObsolete(item)) return false;
    if ((item.SubmittalRevision || 0) <= 0) return false;
    return true;
  });
  const pendingResubmittalList = pendingResubmittalBase.map(item => {
    const due = getDueDate(item);
    let daysOverdue = '';
    let isOverdue = false;
    if (due) {
      isOverdue = due.getTime() < today.getTime();
      if (isOverdue) daysOverdue = String(Math.ceil((today.getTime() - due.getTime()) / (1000 * 60 * 60 * 24)));
    }
    return {
      ...item,
      dueFormatted: due ? due.toLocaleDateString() : 'N/A',
      daysOverdue,
      isOverdue
    };
  });
  const pendingResubmittalListFiltered = showOnlyOverduePendingResubmittal ? pendingResubmittalList.filter(i => i.isOverdue) : pendingResubmittalList;
  const pendingResubmittalByPriorityMapFiltered = {};
  pendingResubmittalListFiltered.forEach(item => {
    const p = (item.Priority || 'Normal').trim() || 'Normal';
    if (!pendingResubmittalByPriorityMapFiltered[p]) pendingResubmittalByPriorityMapFiltered[p] = [];
    pendingResubmittalByPriorityMapFiltered[p].push(item);
  });
  const pendingResubmittalByPriorityDataFiltered = priorityOrder
    .filter(p => pendingResubmittalByPriorityMapFiltered[p]?.length > 0)
    .map(p => ({ priority: p, count: pendingResubmittalByPriorityMapFiltered[p].length, items: pendingResubmittalByPriorityMapFiltered[p] }));

  const overdueList = overdueSubmittals.map(item => {
    const dueRaw = item.BaselineRequiredDate;
    const due = dueRaw ? (() => { const d = new Date(dueRaw); d.setHours(0, 0, 0, 0); return d; })() : null;
    const daysOverdue = due ? Math.ceil((today - due) / (1000 * 60 * 60 * 24)) : 0;
    return {
      ...item,
      reviewDueFormatted: due ? due.toLocaleDateString() : 'N/A',
      daysOverdue: String(daysOverdue),
      isOverdue: true
    };
  });

  const exportPendingToExcel = () => {
    const listToExport = showOnlyOverduePendingReview ? pendingList.filter(i => i.isOverdue) : pendingList;
    const headers = ['Submittal #', 'Contract Section', 'Submittal Type', 'Description', 'Priority', 'Submittal Status', 'Return Status', 'Review Due', 'Days Overdue'];
    const rows = listToExport.map(i => [
      formatSubmittalNumber(i.SubmittalNumber),
      i.ContractSection || 'N/A',
      i.SubmittalType || 'N/A',
      (i.Description || 'N/A').substring(0, 50),
      i.Priority || 'Normal',
      i.SubmittalStatus || 'N/A',
      i.ReturnStatus || '—',
      i.reviewDueFormatted,
      i.daysOverdue || ''
    ]);
    const csv = [headers, ...rows].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Submittals_Pending_Review_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyPendingToClipboard = () => {
    const listToCopy = showOnlyOverduePendingReview ? pendingList.filter(i => i.isOverdue) : pendingList;
    const headers = ['Submittal #', 'Contract Section', 'Submittal Type', 'Description', 'Priority', 'Submittal Status', 'Return Status', 'Review Due', 'Days Overdue'];
    const rows = listToCopy.map(i => [
      formatSubmittalNumber(i.SubmittalNumber),
      i.ContractSection || 'N/A',
      i.SubmittalType || 'N/A',
      (i.Description || 'N/A').substring(0, 50),
      i.Priority || 'Normal',
      i.SubmittalStatus || 'N/A',
      i.ReturnStatus || '—',
      i.reviewDueFormatted,
      i.daysOverdue || ''
    ]);
    const tsv = [headers, ...rows].map(row => row.join('\t')).join('\n');
    navigator.clipboard.writeText(tsv).then(() => alert('Copied to clipboard! You can paste into Excel.')).catch(() => alert('Failed to copy.'));
  };

  const exportPendingResubmittalToExcel = () => {
    const listToExport = showOnlyOverduePendingResubmittal ? pendingResubmittalList.filter(i => i.isOverdue) : pendingResubmittalList;
    const headers = ['Submittal #', 'Contract Section', 'Submittal Type', 'Transmittal Number', 'Revision', 'Description', 'Priority', 'Submittal Status', 'Due Date', 'Days Overdue'];
    const rows = listToExport.map(i => [
      formatSubmittalNumber(i.SubmittalNumber),
      i.ContractSection || 'N/A',
      i.SubmittalType || 'N/A',
      i.TransmittalNumber || '',
      i.SubmittalRevision ?? '',
      (i.Description || 'N/A').substring(0, 50),
      i.Priority || 'Normal',
      i.SubmittalStatus || 'N/A',
      i.dueFormatted,
      i.daysOverdue || ''
    ]);
    const csv = [headers, ...rows].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Pending_Resubmittals_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyPendingResubmittalToClipboard = () => {
    const listToCopy = showOnlyOverduePendingResubmittal ? pendingResubmittalList.filter(i => i.isOverdue) : pendingResubmittalList;
    const headers = ['Submittal #', 'Contract Section', 'Submittal Type', 'Transmittal Number', 'Revision', 'Description', 'Priority', 'Submittal Status', 'Due Date', 'Days Overdue'];
    const rows = listToCopy.map(i => [
      formatSubmittalNumber(i.SubmittalNumber),
      i.ContractSection || 'N/A',
      i.SubmittalType || 'N/A',
      i.TransmittalNumber || '',
      i.SubmittalRevision ?? '',
      (i.Description || 'N/A').substring(0, 50),
      i.Priority || 'Normal',
      i.SubmittalStatus || 'N/A',
      i.dueFormatted,
      i.daysOverdue || ''
    ]);
    const tsv = [headers, ...rows].map(row => row.join('\t')).join('\n');
    navigator.clipboard.writeText(tsv).then(() => alert('Copied to clipboard! You can paste into Excel.')).catch(() => alert('Failed to copy.'));
  };

  const exportOverdueToExcel = () => {
    const headers = ['Submittal #', 'Contract Section', 'Submittal Type', 'Description', 'Priority', 'Submittal Status', 'Return Status', 'Due', 'Days Overdue'];
    const rows = overdueList.map(i => [
      formatSubmittalNumber(i.SubmittalNumber),
      i.ContractSection || 'N/A',
      i.SubmittalType || 'N/A',
      (i.Description || 'N/A').substring(0, 50),
      i.Priority || 'Normal',
      i.SubmittalStatus || 'N/A',
      i.ReturnStatus || '—',
      i.reviewDueFormatted,
      i.daysOverdue || ''
    ]);
    const csv = [headers, ...rows].map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Submittals_Overdue_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyOverdueToClipboard = () => {
    const headers = ['Submittal #', 'Contract Section', 'Submittal Type', 'Description', 'Priority', 'Submittal Status', 'Return Status', 'Due', 'Days Overdue'];
    const rows = overdueList.map(i => [
      formatSubmittalNumber(i.SubmittalNumber),
      i.ContractSection || 'N/A',
      i.SubmittalType || 'N/A',
      (i.Description || 'N/A').substring(0, 50),
      i.Priority || 'Normal',
      i.SubmittalStatus || 'N/A',
      i.ReturnStatus || '—',
      i.reviewDueFormatted,
      i.daysOverdue || ''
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

  const openSubmittalUrl = (id) => `${window.location.origin}${window.location.pathname}?submittalId=${id}`;

  const handlePrintReport = async () => {
    setIsGeneratingPDF(true);
    try {
      const reportDateTime = new Date().toLocaleString('en-US', { dateStyle: 'full', timeStyle: 'medium' });
      const userName = getCurrentUser();
      const projectNumber = projectInfo?.ProjectNumber || `Project ${projectId}`;
      const projectName = projectInfo?.Plant || 'N/A';

      let chartImages = {};
      if (includeCharts) {
        const originalTiles = { ...expandedTiles };
        setExpandedTiles({ statusOverview: true, overdueAnalysis: true, overduePriority: true });
        await new Promise(r => setTimeout(r, 1500));

        const capture = async (ref) => {
          if (!ref?.current) return null;
          await new Promise(r => setTimeout(r, 100));
          try {
            const canvas = await html2canvas(ref.current, { scale: 5, backgroundColor: '#ffffff', logging: false, useCORS: true, allowTaint: true, imageTimeout: 0 });
            return { data: canvas.toDataURL('image/png'), width: ref.current.offsetWidth, height: ref.current.offsetHeight };
          } catch (e) {
            return null;
          }
        };

        const [statusChart, returnChart, typeChart, perfChart, agingChart] = await Promise.all([
          capture(statusChartRef),
          capture(returnStatusChartRef),
          capture(typeChartRef),
          capture(responsePerformanceRef),
          capture(agingChartRef)
        ]);
        chartImages = { statusChart, returnChart, typeChart, perfChart, agingChart };
        setExpandedTiles(originalTiles);
      }

      const doc = new jsPDF('p', 'mm', 'a4');
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 15;
      let yPos = margin;

      const checkPageBreak = (need = 30) => {
        if (yPos + need > pageHeight - margin) {
          doc.addPage();
          yPos = margin;
          return true;
        }
        return false;
      };

      doc.setFillColor(25, 118, 210);
      doc.rect(0, 0, pageWidth, 35, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('Submittal Key Performance Indicators Report', margin, 15);
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.text(`Report Date: ${reportDateTime}`, margin, 23);
      doc.text(`Generated By: ${userName}`, margin, 28);
      doc.text(`Project: ${projectNumber} - ${projectName}`, pageWidth - margin, 23, { align: 'right' });
      doc.setFontSize(8);
      doc.setTextColor(220, 220, 220);
      const headerNotes = [useBaseline ? 'Due: Baseline' : 'Due: Replanned'];
      doc.text(headerNotes.join(' | '), pageWidth - margin, 30, { align: 'right' });
      yPos = 45;

      doc.setTextColor(25, 118, 210);
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text('Summary Overview', margin, yPos);
      yPos += 6;
      const boxW = (pageWidth - 2 * margin - 25) / 6;
      const boxH = 25;
      const drawBox = (x, y, w, h, value, label) => {
        doc.setDrawColor(200, 200, 200);
        doc.setFillColor(248, 249, 250);
        doc.roundedRect(x, y, w, h, 2, 2, 'FD');
        doc.setFontSize(18);
        doc.setTextColor(51, 51, 51);
        doc.text(String(value), x + w / 2, y + 12, { align: 'center' });
        doc.setFontSize(8);
        doc.setTextColor(100, 100, 100);
        doc.text(label, x + w / 2, y + 20, { align: 'center' });
      };
      drawBox(margin, yPos, boxW, boxH, totalSubmittals, 'Total Submittals');
      drawBox(margin + boxW + 5, yPos, boxW, boxH, overdueCount, 'Overdue for Review');
      drawBox(margin + 2 * (boxW + 5), yPos, boxW, boxH, onTimeCount, 'Transmitted On Time');
      drawBox(margin + 3 * (boxW + 5), yPos, boxW, boxH, lateCount, 'Transmitted Late');
      drawBox(margin + 4 * (boxW + 5), yPos, boxW, boxH, pendingTransmittalCount, 'Pending Transmittal');
      drawBox(margin + 5 * (boxW + 5), yPos, boxW, boxH, pendingCustomerResponseCount, 'Pending Customer Response');
      yPos += boxH + 10;

      if (includeCharts && (chartImages.statusChart || chartImages.returnChart || chartImages.typeChart)) {
        const chartW = (pageWidth - 2 * margin - 8) / 2;
        const chartH = 55;
        doc.setTextColor(25, 118, 210);
        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.text('Submittal Status Overview', margin, yPos);
        yPos += 5;
        if (chartImages.statusChart) doc.addImage(chartImages.statusChart.data, 'PNG', margin, yPos, chartW, chartH);
        if (chartImages.returnChart) doc.addImage(chartImages.returnChart.data, 'PNG', margin + chartW + 8, yPos, chartW, chartH);
        yPos += chartH + 5;
        if (chartImages.typeChart) {
          checkPageBreak(chartH + 10);
          doc.addImage(chartImages.typeChart.data, 'PNG', margin, yPos, chartW, chartH);
          yPos += chartH + 8;
        }
      }

      if (pendingList.length > 0) {
        checkPageBreak(50);
        doc.setTextColor(25, 118, 210);
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text(`Submittals Pending Review (${pendingList.length})`, margin, yPos);
        yPos += 8;
        const body = pendingList.map(i => [
          formatSubmittalNumber(i.SubmittalNumber),
          (i.Description || 'N/A').substring(0, 30),
          i.SubmittalType || 'N/A',
          i.Priority || 'Normal',
          i.SubmittalStatus || 'N/A',
          i.reviewDueFormatted,
          i.daysOverdue ? `${i.daysOverdue} days` : ''
        ]);
        autoTable(doc, {
          startY: yPos,
          head: [['Submittal #', 'Description', 'Type', 'Priority', 'Status', 'Review Due', 'Days Overdue']],
          body,
          theme: 'striped',
          headStyles: { fillColor: [25, 118, 210], fontSize: 8 },
          bodyStyles: { fontSize: 7 },
          margin: { left: margin, right: margin }
        });
        yPos = doc.lastAutoTable.finalY + 10;
      }

      checkPageBreak(40);
      doc.addPage();
      yPos = margin;
      doc.setTextColor(25, 118, 210);
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text(`Complete Submittal List (${totalSubmittals})`, margin, yPos);
      yPos += 8;
      const allBody = filteredData.map(i => {
        const due = getDueDate(i);
        return [
          formatSubmittalNumber(i.SubmittalNumber),
          (i.Description || 'N/A').substring(0, 28),
          i.SubmittalStatus || 'N/A',
          i.ReturnStatus || '—',
          i.SubmittalType || 'N/A',
          i.Priority || 'Normal',
          due ? due.toLocaleDateString() : 'N/A',
          i.DateTransmitted ? new Date(i.DateTransmitted).toLocaleDateString() : '—'
        ];
      });
      autoTable(doc, {
        startY: yPos,
        head: [['Submittal #', 'Description', 'Status', 'Return', 'Type', 'Priority', 'Review Due', 'Transmitted']],
        body: allBody,
        theme: 'striped',
        headStyles: { fillColor: [25, 118, 210], fontSize: 7 },
        bodyStyles: { fontSize: 6 },
        margin: { left: margin, right: margin }
      });

      const totalPages = doc.internal.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text('Report generated from InteliPlanning Submittal Management', pageWidth / 2, pageHeight - 8, { align: 'center' });
        doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
      }
      const dateStr = new Date().toISOString().split('T')[0];
      doc.save(`Submittal_KPIs_Report_${(projectNumber || 'Project').replace(/[^a-zA-Z0-9]/g, '_')}_${dateStr}.pdf`);
    } catch (err) {
      alert('Failed to generate PDF report. Please try again.');
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  if (loading) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading Submittal KPIs...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="control-pane" style={{ height: '100%', overflow: 'auto' }} ref={reportRef}>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      <div className="control-section" style={{ padding: '20px', minWidth: '600px' }}>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '6px 12px', backgroundColor: '#f8f9fa', borderBottom: '1px solid #e0e0e0', fontSize: '13px', color: '#555', marginBottom: '15px', borderRadius: '4px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '12px', color: '#666', fontWeight: '500' }}>Function:</span>
              <select
                value={selectedFunctionId}
                onChange={e => setSelectedFunctionId(e.target.value ? Number(e.target.value) : '')}
                style={{
                  padding: '5px 10px',
                  fontSize: '13px',
                  border: '1px solid #ccc',
                  borderRadius: '6px',
                  backgroundColor: '#fff',
                  color: '#333',
                  cursor: 'pointer',
                  minWidth: '160px'
                }}
              >
                <option value="">All Functions</option>
                {functions.filter(f => f.Status === 'Active').map(f => (
                  <option key={f.Id} value={f.Id}>{f.FunctionName}</option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }} title="Due date used for overdue and performance metrics">
              <span style={{ fontSize: '12px', color: '#666', fontWeight: '500', marginRight: '2px' }}>Due date:</span>
              <div style={{ display: 'inline-flex', border: '1px solid #ccc', borderRadius: '6px', overflow: 'hidden', backgroundColor: '#eee' }}>
                <button
                  type="button"
                  onClick={() => setUseBaseline(true)}
                  style={{
                    padding: '6px 14px',
                    fontSize: '13px',
                    fontWeight: useBaseline ? '600' : '400',
                    border: 'none',
                    cursor: 'pointer',
                    backgroundColor: useBaseline ? '#2e7d32' : 'transparent',
                    color: useBaseline ? '#fff' : '#555',
                    transition: 'background-color 0.2s, color 0.2s'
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
                    fontWeight: useBaseline ? '400' : '600',
                    border: 'none',
                    cursor: 'pointer',
                    backgroundColor: useBaseline ? 'transparent' : '#1976d2',
                    color: useBaseline ? '#555' : '#fff',
                    transition: 'background-color 0.2s, color 0.2s'
                  }}
                >
                  Replanned
                </button>
              </div>
              <span style={{ fontSize: '12px', color: useBaseline ? '#2e7d32' : '#1976d2', fontWeight: '600', marginLeft: '6px' }}>
                {useBaseline ? 'Using Baseline' : 'Using Replanned'}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 8px', border: '1px solid #ddd', borderRadius: '4px', backgroundColor: '#fff' }}>
            <span style={{ fontSize: '12px', color: '#666', fontWeight: '500' }}>PDF Report:</span>
            <label onClick={() => setIncludeCharts(prev => !prev)} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none', fontSize: '12px' }} title="Include charts in PDF">
              <div style={{ width: '32px', height: '18px', borderRadius: '9px', backgroundColor: includeCharts ? '#1976d2' : '#ccc', position: 'relative', cursor: 'pointer', transition: 'background-color 0.2s' }}>
                <div style={{ width: '14px', height: '14px', borderRadius: '50%', backgroundColor: '#fff', position: 'absolute', top: '2px', left: includeCharts ? '16px' : '2px', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
              </div>
              <span>Include Charts</span>
            </label>
            <div style={{ width: '1px', height: '20px', backgroundColor: '#ddd' }} />
            <button onClick={handlePrintReport} disabled={isGeneratingPDF} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 10px', backgroundColor: 'transparent', color: isGeneratingPDF ? '#999' : '#333', border: 'none', borderRadius: '2px', cursor: isGeneratingPDF ? 'not-allowed' : 'pointer', fontSize: '13px', opacity: isGeneratingPDF ? 0.6 : 1 }} onMouseOver={e => !isGeneratingPDF && (e.currentTarget.style.backgroundColor = '#f0f0f0')} onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
              {isGeneratingPDF ? (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 1s linear infinite' }}>
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 6v6l4 2" />
                  </svg>
                  Generating...
                </>
              ) : (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                  Download
                </>
              )}
            </button>
          </div>
        </div>

        {/* Status Overview */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.statusOverview)} onClick={() => toggleTile('statusOverview')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Submittal Status Overview</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({totalSubmittals} Total | {overdueCount} Overdue)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.statusOverview ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.statusOverview && (
            <div style={tileContentStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '15px', marginBottom: '25px' }}>
                <div style={{ padding: '15px', background: '#f8f9fa', borderRadius: '6px', border: '1px solid #e9ecef', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#333' }}>{totalSubmittals}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Total Submittals</div>
                </div>
                <div style={{ padding: '15px', background: overdueCount > 0 ? '#fff5f5' : '#f8f9fa', borderRadius: '6px', border: `1px solid ${overdueCount > 0 ? '#ffcdd2' : '#e9ecef'}`, textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: overdueCount > 0 ? '#f44336' : '#333' }}>{overdueCount}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Overdue for Review</div>
                </div>
                <div style={{ padding: '15px', background: '#f1f8e9', borderRadius: '6px', border: '1px solid #dcedc8', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#4caf50' }}>{onTimeCount}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Transmitted On Time</div>
                </div>
                <div style={{ padding: '15px', background: '#fff8e1', borderRadius: '6px', border: '1px solid #fff9c4', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#ff9800' }}>{lateCount}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Transmitted Late</div>
                </div>
                <div style={{ padding: '15px', background: '#e3f2fd', borderRadius: '6px', border: '1px solid #bbdefb', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#2196f3' }}>{pendingTransmittalCount}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Pending Transmittal</div>
                </div>
                <div style={{ padding: '15px', background: '#f3e5f5', borderRadius: '6px', border: '1px solid #e1bee7', textAlign: 'center' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#9c27b0' }}>{pendingCustomerResponseCount}</div>
                  <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>Pending Customer Response</div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '20px' }}>
                <div ref={statusChartRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>By Submittal Status</h4>
                  {statusChartData.length > 0 ? (
                    <AccumulationChartComponent id="subStatusChart" legendSettings={{ visible: true, position: 'Bottom', textStyle: { color: '#333' } }} tooltip={{ enable: true, format: '${point.x}: ${point.y} (${point.percentage}%)' }} height="260px" enableSmartLabels={true}>
                      <Inject services={[PieSeries, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel]} />
                      <AccumulationSeriesCollectionDirective>
                        <AccumulationSeriesDirective dataSource={statusChartData} xName="status" yName="count" pointColorMapping="color" innerRadius="0%" dataLabel={{ visible: true, position: 'Outside', name: 'status', font: { fontWeight: '400', size: '14px', color: '#333' }, connectorStyle: { length: '8px', type: 'Curve' } }} />
                      </AccumulationSeriesCollectionDirective>
                    </AccumulationChartComponent>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#999' }}>No data</div>
                  )}
                </div>
                <div ref={returnStatusChartRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>By Response Status</h4>
                  {returnChartData.length > 0 ? (
                    <AccumulationChartComponent id="subReturnChart" legendSettings={{ visible: true, position: 'Bottom', textStyle: { color: '#333' } }} tooltip={{ enable: true, format: '${point.x}: ${point.y} (${point.percentage}%)' }} height="260px" enableSmartLabels={true}>
                      <Inject services={[PieSeries, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel]} />
                      <AccumulationSeriesCollectionDirective>
                        <AccumulationSeriesDirective dataSource={returnChartData} xName="status" yName="count" pointColorMapping="color" innerRadius="0%" dataLabel={{ visible: true, position: 'Outside', name: 'status', font: { fontWeight: '400', size: '14px', color: '#333' }, connectorStyle: { length: '8px', type: 'Curve' } }} />
                      </AccumulationSeriesCollectionDirective>
                    </AccumulationChartComponent>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#999' }}>No data</div>
                  )}
                </div>
                <div ref={typeChartRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>By Submittal Type</h4>
                  {typeChartData.length > 0 ? (
                    <AccumulationChartComponent id="subTypeChart" legendSettings={{ visible: true, position: 'Bottom', textStyle: { color: '#333' } }} tooltip={{ enable: true, format: '${point.x}: ${point.y} (${point.percentage}%)' }} height="260px" enableSmartLabels={true}>
                      <Inject services={[PieSeries, AccumulationLegend, AccumulationTooltip, AccumulationDataLabel]} />
                      <AccumulationSeriesCollectionDirective>
                        <AccumulationSeriesDirective dataSource={typeChartData} xName="type" yName="count" pointColorMapping="color" innerRadius="0%" dataLabel={{ visible: true, position: 'Outside', name: 'type', font: { fontWeight: '400', size: '14px', color: '#333' }, connectorStyle: { length: '8px', type: 'Curve' } }} />
                      </AccumulationSeriesCollectionDirective>
                    </AccumulationChartComponent>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#999' }}>No data</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Submittal Progress - completion by type + monthly/cumulative chart */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.submittalProgress)} onClick={() => toggleTile('submittalProgress')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Submittal Progress</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.submittalProgress ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.submittalProgress && (
            <div style={tileContentStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px', alignItems: 'start' }}>
                {/* Completion by submittal type - left */}
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Completion by Submittal Type</h4>
                  {completionByType.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      {completionByType.map(({ type, total, completed, remaining, percent, color }) => (
                        <div key={type}>
                          <div style={{ fontSize: '13px', fontWeight: '600', color: '#333', marginBottom: '6px' }}>{type}</div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', fontSize: '12px', color: '#555' }}>
                            <span>{percent}%</span>
                            <span>100%</span>
                          </div>
                          <div style={{ height: '20px', background: '#e9ecef', borderRadius: '4px', overflow: 'hidden', display: 'flex', alignItems: 'center', position: 'relative' }}>
                            <div style={{ width: `${percent}%`, height: '100%', background: color || '#4caf50', transition: 'width 0.3s ease', minWidth: percent > 0 ? '2px' : 0 }} />
                            {percent > 15 && (
                              <span style={{ position: 'absolute', left: `${percent / 2}%`, transform: 'translateX(-50%)', fontSize: '11px', fontWeight: '600', color: '#fff', textShadow: '0 1px 1px rgba(0,0,0,0.3)' }}>{percent}%</span>
                            )}
                          </div>
                          <div style={{ fontSize: '11px', color: '#888', marginTop: '4px' }}>Remaining: {100 - percent}%</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#999' }}>No data</div>
                  )}
                </div>
                {/* Monthly transmitted + cumulative curve - right */}
                <div style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
                  <h4 style={{ margin: 0, fontSize: '14px', color: '#495057' }}>Monthly Transmittals & Cumulative Progress</h4>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <button type="button" onClick={() => setProgressChartYear(y => y - 1)} style={{ padding: '4px 10px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }} aria-label="Previous year">◀ Prev</button>
                    <span style={{ fontSize: '14px', fontWeight: '600', color: '#333', minWidth: '60px', textAlign: 'center' }}>{progressChartYear}</span>
                    <button type="button" onClick={() => setProgressChartYear(y => y + 1)} style={{ padding: '4px 10px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }} aria-label="Next year">Next ▶</button>
                  </div>
                </div>
                <ChartComponent id="progressChart" primaryXAxis={{ valueType: 'Category', title: 'Month' }} primaryYAxis={{ minimum: 0, interval: 1, title: 'Count' }} legendSettings={{ visible: true, position: 'Top' }} tooltip={{ enable: true }} height="320px">
                  <Inject services={[ColumnSeries, SplineSeries, Category, Legend, Tooltip]} />
                  <SeriesCollectionDirective>
                    <SeriesDirective dataSource={monthlyProgressData} xName="month" yName="count" type="Column" name="Transmitted (monthly)" fill="#1976d2" />
                    <SeriesDirective dataSource={monthlyProgressData} xName="month" yName="responseCount" type="Column" name="Customer response (monthly)" fill="#ff9800" />
                    <SeriesDirective dataSource={monthlyProgressData} xName="month" yName="cumulative" type="Spline" splineType="Monotonic" name="Cumulative transmitted" width={2} marker={{ visible: true, width: 6, height: 6 }} fill="#2e7d32" />
                    <SeriesDirective dataSource={monthlyProgressData} xName="month" yName="cumulativeResponse" type="Spline" splineType="Monotonic" name="Cumulative customer response" width={2} marker={{ visible: true, width: 6, height: 6 }} fill="#7b1fa2" />
                  </SeriesCollectionDirective>
                </ChartComponent>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Overdue Review Analysis */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.overdueAnalysis)} onClick={() => toggleTile('overdueAnalysis')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Overdue Review Analysis</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({overdueCount} Overdue | {lateCount} Late Releases)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.overdueAnalysis ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.overdueAnalysis && (
            <div style={tileContentStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '20px' }}>
                <div ref={submittalPerformanceRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Submittal Performance</h4>
                  <div style={{ fontSize: '13px', color: '#888', textAlign: 'center', marginBottom: '8px' }}>Transmittal required vs actual {useBaseline ? '(Baseline)' : '(Replanned)'} · includes obsolete</div>
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '15px' }}>
                    <div style={{ width: '120px', height: '120px', borderRadius: '50%', background: submittalPerformance.avg >= 0 ? 'linear-gradient(135deg, #4caf50, #81c784)' : 'linear-gradient(135deg, #f44336, #ef5350)', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: '#fff', boxShadow: '0 4px 15px rgba(0,0,0,0.15)' }}>
                      <div style={{ fontSize: '28px', fontWeight: '700' }}>{submittalPerformance.avg >= 0 ? '+' : ''}{submittalPerformance.avg}</div>
                      <div style={{ fontSize: '13px', opacity: 0.9 }}>days avg</div>
                      <div style={{ fontSize: '13px', opacity: 0.8 }}>{submittalPerformance.avg >= 0 ? 'EARLY' : 'LATE'}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-around', textAlign: 'center' }}>
                    <div><div style={{ fontSize: '16px', fontWeight: '600', color: submittalPerformance.earliest >= 0 ? '#4caf50' : '#666' }}>{submittalPerformance.earliest >= 0 ? `+${submittalPerformance.earliest}` : '—'}</div><div style={{ fontSize: '13px', color: '#666' }}>Best (days early)</div></div>
                    <div><div style={{ fontSize: '16px', fontWeight: '600', color: '#f44336' }}>{submittalPerformance.latest}</div><div style={{ fontSize: '13px', color: '#666' }}>Worst (days late)</div></div>
                  </div>
                  {submittalPerformance.count === 1 && (
                    <div style={{ fontSize: '13px', color: '#888', textAlign: 'center', marginTop: '4px' }}>1 submittal — same value for best/worst</div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '15px', padding: '10px', background: '#f0f0f0', borderRadius: '6px', marginTop: '10px' }}>
                    <div style={{ textAlign: 'center' }}><div style={{ fontSize: '14px', fontWeight: '600', color: '#4caf50' }}>{submittalPerformance.onTimeCount}</div><div style={{ fontSize: '13px', color: '#666' }}>On Time</div></div>
                    <div style={{ textAlign: 'center' }}><div style={{ fontSize: '14px', fontWeight: '600', color: '#f44336' }}>{submittalPerformance.lateCount}</div><div style={{ fontSize: '13px', color: '#666' }}>Late</div></div>
                  </div>
                </div>
                <div ref={responsePerformanceRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Review Performance</h4>
                  <div style={{ fontSize: '13px', color: '#888', textAlign: 'center', marginBottom: '8px' }}>Customer response: due vs actual</div>
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '15px' }}>
                    <div style={{ width: '120px', height: '120px', borderRadius: '50%', background: reviewPerformance.avg >= 0 ? 'linear-gradient(135deg, #4caf50, #81c784)' : 'linear-gradient(135deg, #f44336, #ef5350)', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: '#fff', boxShadow: '0 4px 15px rgba(0,0,0,0.15)' }}>
                      <div style={{ fontSize: '28px', fontWeight: '700' }}>{reviewPerformance.avg >= 0 ? '+' : ''}{reviewPerformance.avg}</div>
                      <div style={{ fontSize: '13px', opacity: 0.9 }}>days avg</div>
                      <div style={{ fontSize: '13px', opacity: 0.8 }}>{reviewPerformance.avg >= 0 ? 'EARLY' : 'LATE'}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-around', textAlign: 'center' }}>
                    <div><div style={{ fontSize: '16px', fontWeight: '600', color: reviewPerformance.earliest >= 0 ? '#4caf50' : '#666' }}>{reviewPerformance.earliest >= 0 ? `+${reviewPerformance.earliest}` : '—'}</div><div style={{ fontSize: '13px', color: '#666' }}>Best (days early)</div></div>
                    <div><div style={{ fontSize: '16px', fontWeight: '600', color: '#f44336' }}>{reviewPerformance.latest}</div><div style={{ fontSize: '13px', color: '#666' }}>Worst (days late)</div></div>
                  </div>
                  {reviewPerformance.count === 1 && (
                    <div style={{ fontSize: '13px', color: '#888', textAlign: 'center', marginTop: '4px' }}>1 response — same value for best/worst</div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '15px', padding: '10px', background: '#f0f0f0', borderRadius: '6px', marginTop: '10px' }}>
                    <div style={{ textAlign: 'center' }}><div style={{ fontSize: '14px', fontWeight: '600', color: '#4caf50' }}>{reviewPerformance.onTimeCount}</div><div style={{ fontSize: '13px', color: '#666' }}>On Time</div></div>
                    <div style={{ textAlign: 'center' }}><div style={{ fontSize: '14px', fontWeight: '600', color: '#f44336' }}>{reviewPerformance.lateCount}</div><div style={{ fontSize: '13px', color: '#666' }}>Late</div></div>
                  </div>
                </div>
                <div ref={agingChartRef} style={{ border: '1px solid #e9ecef', borderRadius: '6px', padding: '15px', background: '#fafafa' }}>
                  <h4 style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#495057', textAlign: 'center' }}>Pending Review Aging ({totalPendingAging} pending)</h4>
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
                    <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50' }}><div style={{ fontSize: '40px', marginBottom: '10px' }}>✓</div><div>No pending submittals</div></div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Submittals Transmittal Overdue List - grid only */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.overduePriority)} onClick={() => toggleTile('overduePriority')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Submittals Transmittal Overdue List</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({overdueCount} Total Overdue)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.overduePriority ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.overduePriority && (
            <div style={tileContentStyle}>
              {overdueCount > 0 ? (
                <>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '10px' }}>
                    <button onClick={exportOverdueToExcel} title="Download as CSV" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }} onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')} onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg> Excel
                    </button>
                    <button onClick={copyOverdueToClipboard} title="Copy for Excel" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }} onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')} onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg> Copy
                    </button>
                  </div>
                  <GridComponent
                    ref={overdueGridRef}
                    dataSource={overdueList}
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
                      if (args.item.id === 'expandAll' && overdueGridRef.current?.groupModule) {
                        overdueGridRef.current.groupModule.expandAll();
                      } else if (args.item.id === 'collapseAll' && overdueGridRef.current?.groupModule) {
                        overdueGridRef.current.groupModule.collapseAll();
                      }
                    }}
                    height="auto"
                  >
                    <ColumnsDirective>
                      <ColumnDirective headerText="" width="40" textAlign="Center" allowFiltering={false} allowSorting={false} allowGrouping={false} template={props => (
                        <button onClick={() => window.open(openSubmittalUrl(props.Id), '_blank')} title="Open submittal" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666' }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
                        </button>
                      )} />
                      <ColumnDirective field="ContractSection" headerText="Contract Section" width="160" allowGrouping={true} />
                      <ColumnDirective field="SubmittalType" headerText="Submittal Type" width="140" allowGrouping={true} />
                      <ColumnDirective field="SubmittalNumber" headerText="Submittal #" width="110" allowGrouping={false} template={props => formatSubmittalNumber(props.SubmittalNumber)} />
                      <ColumnDirective field="Description" headerText="Description" width="250" clipMode="EllipsisWithTooltip" allowGrouping={false} />
                      <ColumnDirective field="Priority" headerText="Priority" width="90" allowGrouping={true} />
                      <ColumnDirective field="SubmittalStatus" headerText="Submittal Status" width="120" />
                      <ColumnDirective field="ReturnStatus" headerText="Return Status" width="100" />
                      <ColumnDirective field="reviewDueFormatted" headerText="Baseline Required Date" width="120" textAlign="Right" allowGrouping={false} template={props => (
                        <span style={{ color: '#d32f2f', fontWeight: '600' }}>{props.reviewDueFormatted}</span>
                      )} />
                      <ColumnDirective field="daysOverdue" headerText="Days Overdue" width="100" textAlign="Right" allowGrouping={false} template={props => (
                        <span style={{ color: '#d32f2f', fontWeight: '600' }}>{props.daysOverdue ? `${props.daysOverdue} days` : ''}</span>
                      )} />
                    </ColumnsDirective>
                    <GridInject services={[Filter, Sort, Resize, Group, Toolbar]} />
                  </GridComponent>
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50', fontWeight: '500' }}>No overdue submittals</div>
              )}
            </div>
          )}
        </div>

        {/* Pending Resubmittals - revisions pending transmittal */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.pendingResubmittals)} onClick={() => toggleTile('pendingResubmittals')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Pending Resubmittals</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({pendingResubmittalList.length} submittals)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.pendingResubmittals ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.pendingResubmittals && (
            <div style={tileContentStyle}>
              {pendingResubmittalList.length > 0 ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
                    <label onClick={() => setShowOnlyOverduePendingResubmittal(prev => !prev)} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
                      <div style={{ width: '36px', height: '20px', borderRadius: '10px', backgroundColor: showOnlyOverduePendingResubmittal ? '#1976d2' : '#ccc', position: 'relative', cursor: 'pointer', transition: 'background-color 0.2s' }}>
                        <div style={{ width: '16px', height: '16px', borderRadius: '50%', backgroundColor: '#fff', position: 'absolute', top: '2px', left: showOnlyOverduePendingResubmittal ? '18px' : '2px', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
                      </div>
                      <span style={{ fontSize: '13px', color: '#333' }}>Show overdue only</span>
                    </label>
                    {showOnlyOverduePendingResubmittal && (
                      <span style={{ fontSize: '12px', color: '#666' }}>({pendingResubmittalListFiltered.length} of {pendingResubmittalList.length} submittals)</span>
                    )}
                  </div>
                  {pendingResubmittalByPriorityDataFiltered.length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px', marginBottom: '20px' }}>
                      {pendingResubmittalByPriorityDataFiltered.map(item => {
                        const priorityColors = { Critical: '#b71c1c', Urgent: '#f44336', High: '#ff9800', Normal: '#2196f3', Low: '#9e9e9e' };
                        const isExpanded = expandedResubmittalPriorities[item.priority];
                        return (
                          <div key={item.priority} style={{ padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                              <span style={{ fontSize: '13px', fontWeight: '600', color: '#333' }}>{item.priority}</span>
                              <span style={{ fontSize: '20px', fontWeight: '700', color: priorityColors[item.priority] || '#666' }}>{item.count}</span>
                            </div>
                            <div style={{ height: '6px', background: '#e9ecef', borderRadius: '3px', overflow: 'hidden', marginBottom: '8px' }}>
                              <div style={{ width: `${pendingResubmittalListFiltered.length > 0 ? (item.count / pendingResubmittalListFiltered.length) * 100 : 0}%`, height: '100%', background: priorityColors[item.priority] || '#666', borderRadius: '3px' }} />
                            </div>
                            <button onClick={() => toggleResubmittalPriorityDropdown(item.priority)} style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', fontSize: '11px', color: '#666', width: '100%', justifyContent: 'flex-start' }}>
                              <span style={{ fontSize: '10px' }}>{isExpanded ? '▼' : '▶'}</span>
                              <span>Show submittals ({item.count})</span>
                            </button>
                            {isExpanded && (
                              <div style={{ marginTop: '6px', padding: '8px', background: '#fff', border: '1px solid #e0e0e0', borderRadius: '4px', maxHeight: '120px', overflowY: 'auto' }}>
                                {item.items.map(sub => (
                                  <div key={sub.Id} style={{ padding: '4px 6px', fontSize: '11px', borderBottom: '1px solid #f0f0f0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <button onClick={() => window.open(openSubmittalUrl(sub.Id), '_blank')} title="Open submittal" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: '#666', flexShrink: 0 }}>
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M19 19H5V5h7V3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z" /></svg>
                                    </button>
                                    <span style={{ fontWeight: '600', color: priorityColors[item.priority], flexShrink: 0 }}>{formatSubmittalNumber(sub.SubmittalNumber)}{sub.TransmittalNumber ? ` (${sub.TransmittalNumber})` : ''} R{sub.SubmittalRevision ?? 0}</span>
                                    <span style={{ color: '#999', fontSize: '10px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={sub.Description}>{sub.Description}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                  {pendingResubmittalListFiltered.length > 0 ? (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '10px' }}>
                        <button onClick={exportPendingResubmittalToExcel} title="Download as CSV" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }} onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')} onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg> Excel
                        </button>
                        <button onClick={copyPendingResubmittalToClipboard} title="Copy for Excel" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }} onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')} onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg> Copy
                        </button>
                      </div>
                      <GridComponent
                        ref={pendingResubmittalGridRef}
                        dataSource={pendingResubmittalListFiltered}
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
                          if (args.item.id === 'expandAll' && pendingResubmittalGridRef.current?.groupModule) {
                            pendingResubmittalGridRef.current.groupModule.expandAll();
                          } else if (args.item.id === 'collapseAll' && pendingResubmittalGridRef.current?.groupModule) {
                            pendingResubmittalGridRef.current.groupModule.collapseAll();
                          }
                        }}
                        height="auto"
                      >
                        <ColumnsDirective>
                          <ColumnDirective headerText="" width="40" textAlign="Center" allowFiltering={false} allowSorting={false} allowGrouping={false} template={props => (
                            <button onClick={() => window.open(openSubmittalUrl(props.Id), '_blank')} title="Open submittal" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666' }}>
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
                            </button>
                          )} />
                          <ColumnDirective field="ContractSection" headerText="Contract Section" width="160" allowGrouping={true} />
                          <ColumnDirective field="SubmittalType" headerText="Submittal Type" width="140" allowGrouping={true} />
                          <ColumnDirective field="SubmittalNumber" headerText="Submittal Number" width="110" allowGrouping={false} template={props => formatSubmittalNumber(props.SubmittalNumber)} />
                          <ColumnDirective field="TransmittalNumber" headerText="Transmittal Number" width="120" allowGrouping={false} />
                          <ColumnDirective field="SubmittalRevision" headerText="Revision" width="80" allowGrouping={false} />
                          <ColumnDirective field="Description" headerText="Description" width="250" clipMode="EllipsisWithTooltip" allowGrouping={false} />
                          <ColumnDirective field="Priority" headerText="Priority" width="90" allowGrouping={true} />
                          <ColumnDirective field="SubmittalStatus" headerText="Submittal Status" width="120" />
                          <ColumnDirective field="dueFormatted" headerText="Required Resubmittal Date" width="120" textAlign="Right" allowGrouping={false} template={props => (
                            <span style={{ color: props.isOverdue ? '#d32f2f' : '#333', fontWeight: props.isOverdue ? '600' : '400' }}>{props.dueFormatted}</span>
                          )} />
                          <ColumnDirective field="daysOverdue" headerText="Days Overdue" width="100" allowGrouping={false} />
                        </ColumnsDirective>
                        <GridInject services={[Filter, Sort, Resize, Group, Toolbar]} />
                      </GridComponent>
                    </>
                  ) : (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50', fontWeight: '500' }}>
                      {showOnlyOverduePendingResubmittal ? 'No overdue pending resubmittals' : 'No pending resubmittals'}
                    </div>
                  )}
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50', fontWeight: '500' }}>No pending resubmittals</div>
              )}
            </div>
          )}
        </div>

        {/* Submittals Pending Review - last dropdown (transmitted, awaiting customer response) */}
        <div style={{ marginBottom: '20px' }}>
          <div style={tileHeaderStyle(expandedTiles.pendingReview)} onClick={() => toggleTile('pendingReview')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '16px', fontWeight: '600', color: '#333' }}>Submittals Pending Review</span>
              <span style={{ fontSize: '12px', color: '#666' }}>({pendingList.length} submittals)</span>
            </div>
            <span style={{ fontSize: '14px', color: '#666' }}>{expandedTiles.pendingReview ? '▼' : '▶'}</span>
          </div>
          {expandedTiles.pendingReview && (
            <div style={tileContentStyle}>
              {pendingList.length > 0 ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
                    <label onClick={() => setShowOnlyOverduePendingReview(prev => !prev)} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
                      <div style={{ width: '36px', height: '20px', borderRadius: '10px', backgroundColor: showOnlyOverduePendingReview ? '#1976d2' : '#ccc', position: 'relative', cursor: 'pointer', transition: 'background-color 0.2s' }}>
                        <div style={{ width: '16px', height: '16px', borderRadius: '50%', backgroundColor: '#fff', position: 'absolute', top: '2px', left: showOnlyOverduePendingReview ? '18px' : '2px', transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.3)' }} />
                      </div>
                      <span style={{ fontSize: '13px', color: '#333' }}>Show only Overdue</span>
                    </label>
                    {showOnlyOverduePendingReview && (
                      <span style={{ fontSize: '12px', color: '#666' }}>({pendingListFiltered.length} of {pendingList.length} submittals)</span>
                    )}
                  </div>
                  {pendingReviewByPriorityDataFiltered.length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '15px', marginBottom: '20px' }}>
                      {pendingReviewByPriorityDataFiltered.map(item => {
                        const priorityColors = { Critical: '#b71c1c', Urgent: '#f44336', High: '#ff9800', Normal: '#2196f3', Low: '#9e9e9e' };
                        const isExpanded = expandedPriorities[item.priority];
                        return (
                          <div key={item.priority} style={{ padding: '15px', background: '#f8f9fa', border: '1px solid #e9ecef', borderRadius: '4px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                              <span style={{ fontSize: '13px', fontWeight: '600', color: '#333' }}>{item.priority}</span>
                              <span style={{ fontSize: '20px', fontWeight: '700', color: priorityColors[item.priority] || '#666' }}>{item.count}</span>
                            </div>
                            <div style={{ height: '6px', background: '#e9ecef', borderRadius: '3px', overflow: 'hidden', marginBottom: '8px' }}>
                              <div style={{ width: `${pendingListFiltered.length > 0 ? (item.count / pendingListFiltered.length) * 100 : 0}%`, height: '100%', background: priorityColors[item.priority] || '#666', borderRadius: '3px' }} />
                            </div>
                            <button onClick={() => togglePriorityDropdown(item.priority)} style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', fontSize: '11px', color: '#666', width: '100%', justifyContent: 'flex-start' }}>
                              <span style={{ fontSize: '10px' }}>{isExpanded ? '▼' : '▶'}</span>
                              <span>Show submittals ({item.count})</span>
                            </button>
                            {isExpanded && (
                              <div style={{ marginTop: '6px', padding: '8px', background: '#fff', border: '1px solid #e0e0e0', borderRadius: '4px', maxHeight: '120px', overflowY: 'auto' }}>
                                {item.items.map(sub => (
                                  <div key={sub.Id} style={{ padding: '4px 6px', fontSize: '11px', borderBottom: '1px solid #f0f0f0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <button onClick={() => window.open(openSubmittalUrl(sub.Id), '_blank')} title="Open submittal" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: '#666', flexShrink: 0 }}>
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M19 19H5V5h7V3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z" /></svg>
                                    </button>
                                    <span style={{ fontWeight: '600', color: priorityColors[item.priority], flexShrink: 0 }}>{formatSubmittalNumber(sub.SubmittalNumber)}{sub.TransmittalNumber ? ` (${sub.TransmittalNumber})` : ''}</span>
                                    <span style={{ color: '#999', fontSize: '10px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={sub.Description}>{sub.Description}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                  {pendingListFiltered.length > 0 ? (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '10px' }}>
                        <button onClick={exportPendingToExcel} title="Download as CSV" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }} onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')} onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg> Excel
                        </button>
                        <button onClick={copyPendingToClipboard} title="Copy for Excel" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: 'transparent', color: '#333', border: 'none', borderRadius: '2px', cursor: 'pointer', fontSize: '13px' }} onMouseOver={e => (e.currentTarget.style.backgroundColor = '#f0f0f0')} onMouseOut={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg> Copy
                        </button>
                      </div>
                      <GridComponent
                        ref={pendingReviewGridRef}
                        dataSource={pendingListFiltered}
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
                      if (args.item.id === 'expandAll' && pendingReviewGridRef.current?.groupModule) {
                        pendingReviewGridRef.current.groupModule.expandAll();
                      } else if (args.item.id === 'collapseAll' && pendingReviewGridRef.current?.groupModule) {
                        pendingReviewGridRef.current.groupModule.collapseAll();
                      }
                    }}
                    height="auto"
                  >
                    <ColumnsDirective>
                      <ColumnDirective headerText="" width="40" textAlign="Center" allowFiltering={false} allowSorting={false} allowGrouping={false} template={props => (
                        <button onClick={() => window.open(openSubmittalUrl(props.Id), '_blank')} title="Open submittal" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666' }}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
                        </button>
                      )} />
                      <ColumnDirective field="ContractSection" headerText="Contract Section" width="160" allowGrouping={true} />
                      <ColumnDirective field="SubmittalType" headerText="Submittal Type" width="140" allowGrouping={true} />
                      <ColumnDirective field="SubmittalNumber" headerText="Submittal Number" width="110" allowGrouping={false} template={props => formatSubmittalNumber(props.SubmittalNumber)} />
                      <ColumnDirective field="TransmittalNumber" headerText="Transmittal Number" width="120" allowGrouping={false} />
                      <ColumnDirective field="Description" headerText="Description" width="250" clipMode="EllipsisWithTooltip" allowGrouping={false} />
                      <ColumnDirective field="Priority" headerText="Priority" width="90" allowGrouping={true} />
                      <ColumnDirective field="SubmittalStatus" headerText="Submittal Status" width="120" />
                      <ColumnDirective field="ReturnStatus" headerText="Return Status" width="100" />
                      <ColumnDirective field="reviewDueFormatted" headerText="Required Review Date" width="120" textAlign="Right" allowGrouping={false} template={props => (
                        <span style={{ color: props.isOverdue ? '#d32f2f' : '#333', fontWeight: props.isOverdue ? '600' : '400' }}>{props.reviewDueFormatted}</span>
                      )} />
                      <ColumnDirective field="daysOverdue" headerText="Days Overdue" width="100" textAlign="Right" allowGrouping={false} template={props => (
                        <span style={{ color: props.daysOverdue ? '#d32f2f' : '#333', fontWeight: props.daysOverdue ? '600' : '400' }}>{props.daysOverdue ? `${props.daysOverdue} days` : ''}</span>
                      )} />
                    </ColumnsDirective>
                    <GridInject services={[Filter, Sort, Resize, Group, Toolbar]} />
                  </GridComponent>
                    </>
                  ) : showOnlyOverduePendingReview ? (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#666', fontWeight: '500' }}>No overdue submittals in pending review</div>
                  ) : null}
                </>
              ) : (
                <div style={{ textAlign: 'center', padding: '40px', color: '#4caf50', fontWeight: '500' }}>No submittals pending review</div>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

export default SubmittalKPIs;
