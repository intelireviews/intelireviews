import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection, Group, VirtualScroll } from '@syncfusion/ej2-react-grids';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import { RichTextEditorComponent, Inject as RTEInject, HtmlEditor, Toolbar as RTEToolbar, Link as RTELink, QuickToolbar as RTEQuickToolbar } from '@syncfusion/ej2-react-richtexteditor';
import { PdfDocument, PdfStandardFont, PdfFontFamily, PdfFontStyle, PdfSolidBrush, PdfColor, PdfStringFormat, PdfTextAlignment, PdfPen } from '@syncfusion/ej2-pdf-export';
import { PDFDocument as PDFLib, rgb, StandardFonts } from 'pdf-lib';
import './RFI.css';
import API_BASE_URL from '../config/api';
import { RFI_STATUSES } from '../config/constants';
import { getAuthHeaders, getAuthHeadersMultipart } from '../utils/auth';
import ApprovalWorkflowDialog from './ApprovalWorkflowDialog';
import ApprovalWorkflowPanel from './ApprovalWorkflowPanel';
import IsolatedTextarea from './IsolatedTextarea';

const API_URL = `${API_BASE_URL}/api/rfis`;
const LETTERS_URL = `${API_BASE_URL}/api/letters`;
const WORKFLOWS_API = `${API_BASE_URL}/api/workflows`;

const COST_IMPACT_OPTIONS = ['Yes', 'No', 'Unknown', '-'];
const SCHEDULE_IMPACT_OPTIONS = ['Yes', 'No', 'Unknown', '-'];
const PRIORITY_OPTIONS = ['Low', 'Normal', 'High', 'Urgent'];
const CONTRACT_SECTIONS_URL = `${API_BASE_URL}/api/contract-sections`;

function formatRFINumber(num) {
  if (!num && num !== 0) return 'New';
  return `RFI-${String(num).padStart(3, '0')}`;
}

/** Ensure value is valid HTML for Syncfusion RTE (plain text gets wrapped in <p>) */
function ensureHtmlForRte(value) {
  if (!value || !String(value).trim()) return '';
  const s = String(value).trim();
  if (s.startsWith('<') && s.includes('>')) return s; // already HTML
  return '<p>' + s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</p>';
}

function htmlToPlain(html) {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/gi, '&')              // decode &amp; first (so &amp;nbsp; becomes &nbsp;)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#160;/gi, ' ')
    .replace(/\u00A0/g, ' ')              // non-breaking space → regular space
    .replace(/\u200B/g, '')               // zero-width space → remove
    .replace(/\u200C/g, '')               // zero-width non-joiner → remove
    .replace(/\u200D/g, '')               // zero-width joiner → remove
    .replace(/\uFEFF/g, '')              // BOM/zero-width no-break → remove
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .trim();
}

// Full-screen modal rich text editor using Syncfusion RichTextEditorComponent
function SyncfusionRichTextEditorModal({ isOpen, label, value, onChange, onClose }) {
  const rteRef = useRef(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const [maximized, setMaximized] = useState(false);

  // Per Syncfusion docs: set value in created event when RTE is ready (value prop often ignored on mount)
  const handleCreated = useCallback(() => {
    if (rteRef.current) {
      const html = valueRef.current ?? '';
      rteRef.current.value = html;
    }
  }, []);

  // Fallback: re-apply if value changes or RTE init is delayed
  useEffect(() => {
    if (!isOpen || value == null) return;
    const apply = () => {
      if (rteRef.current) rteRef.current.value = valueRef.current ?? '';
    };
    const t1 = setTimeout(apply, 50);
    const t2 = setTimeout(apply, 200);
    const t3 = setTimeout(apply, 500);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [isOpen, value]);

  const toolbarSettings = {
    items: [
      'Bold', 'Italic', 'Underline', 'StrikeThrough', '|',
      'FontName', 'FontSize', 'FontColor', 'BackgroundColor', '|',
      'Formats', 'Alignments', '|',
      'OrderedList', 'UnorderedList', '|',
      'Outdent', 'Indent', '|',
      'CreateLink', '|',
      'ClearFormat', '|',
      'Undo', 'Redo'
    ]
  };

  const handleDone = () => {
    if (rteRef.current) {
      if (typeof rteRef.current.updateValue === 'function') rteRef.current.updateValue();
      const html = rteRef.current.value || '';
      onChange(html);
    }
    setMaximized(false);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="rte-modal-overlay" onClick={handleDone}>
      <div className={`rte-modal${maximized ? ' rte-modal-maximized' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="rte-modal-header">
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: '#333' }}>{label}</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <button
              onClick={() => setMaximized(prev => !prev)}
              className="rte-modal-header-btn"
              title={maximized ? 'Restore' : 'Maximize'}
            >
              {maximized ? (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                  <rect x="3" y="0" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5"/>
                  <rect x="0" y="3" width="11" height="11" rx="1.5" fill="white" stroke="currentColor" strokeWidth="1.5"/>
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                  <rect x="1" y="1" width="12" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5"/>
                </svg>
              )}
            </button>
            <button onClick={handleDone} className="rte-modal-header-btn rte-modal-close-btn">&times;</button>
          </div>
        </div>
        <div className="rte-modal-body">
          <RichTextEditorComponent
            ref={rteRef}
            value={value || ''}
            created={handleCreated}
            toolbarSettings={toolbarSettings}
            height="100%"
            placeholder={`Enter ${label.toLowerCase()}...`}
            saveInterval={0}
          >
            <RTEInject services={[HtmlEditor, RTEToolbar, RTELink, RTEQuickToolbar]} />
          </RichTextEditorComponent>
        </div>
        <div className="rte-modal-footer">
          <button className="save-btn" onClick={handleDone} style={{ padding: '8px 24px' }}>Done</button>
        </div>
      </div>
    </div>
  );
}

function RFI({ projectId = 1, currentMemberId = null, isAccountAdmin = false, hasRfisAdmin = false, initialRfiId = null, rfiUrlParams = null, onRfiOpened = null, onRfiUrlParamsConsumed = null }) {
  const gridRef = useRef(null);
  const [rfiData, setRfiData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState({ show: false, records: [] });
  
  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRFI, setSelectedRFI] = useState(null);
  const [activeTab, setActiveTab] = useState('details');
  const [editedRFI, setEditedRFI] = useState(null);
  const [saving, setSaving] = useState(false);
  const [contractSections, setContractSections] = useState([]);
  const [projectLetters, setProjectLetters] = useState([]);
  const [rfiChain, setRfiChain] = useState([]);
  const [projectUsers, setProjectUsers] = useState([]);

  // Print options modal state
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printRfiData, setPrintRfiData] = useState(null);
  const [selectedAttachments, setSelectedAttachments] = useState([]);
  const [orderedAttachments, setOrderedAttachments] = useState([]);
  const [printGenerating, setPrintGenerating] = useState(false);
  const [printFlowGenerating, setPrintFlowGenerating] = useState(false);

  // Modal maximize state
  const [modalMaximized, setModalMaximized] = useState(false);

  // Side panel rich text editor state (openKey forces RTE remount so it receives current value)
  const [editorPanel, setEditorPanel] = useState({ open: false, field: null, label: '', openKey: 0 });
  // Ref for latest inline values so Expand receives text even before React commits state
  const rteFieldsLatestRef = useRef({});

  // Workflow and history
  const [showWorkflowDialog, setShowWorkflowDialog] = useState(false);
  const [workflowRefreshTrigger, setWorkflowRefreshTrigger] = useState(0);
  const [workflow, setWorkflow] = useState(null);
  const [workflowLoading, setWorkflowLoading] = useState(false);
  const [auditTrail, setAuditTrail] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);

  const fetchAuditTrail = useCallback(async (rfiId) => {
    if (!rfiId) return;
    setAuditLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_URL}/${rfiId}/audit`, { headers });
      if (res.ok) {
        const data = await res.json();
        setAuditTrail(Array.isArray(data) ? data : []);
      } else {
        setAuditTrail([]);
      }
    } catch (err) {
      console.error('fetchAuditTrail error:', err);
      setAuditTrail([]);
    } finally {
      setAuditLoading(false);
    }
  }, []);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const initialLoadDone = useRef(false);

  const fetchRFIs = useCallback(async (silent = false) => {
    try {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      const url = projectId ? `${API_URL}?projectId=${projectId}&list=true` : `${API_URL}?list=true`;
      const response = await fetch(url, {
        headers: await getAuthHeaders(),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      setRfiData(data);
      initialLoadDone.current = true;
    } catch (err) {
      if (!silent) setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchRFIs();
    // Fetch contract sections for dropdowns, filtered by current project
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`${CONTRACT_SECTIONS_URL}?projectId=${projectId}`, { headers });
        const data = await res.json();
        const filtered = (data || []).filter(cs => cs.ProjectId === projectId);
        setContractSections(filtered);
      } catch { /* Error handled silently */ }
    })();
    // Fetch received letters for this project (for Letter Reference dropdown)
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`${LETTERS_URL}?projectId=${projectId}`, { headers });
        const data = await res.json();
        setProjectLetters((data || []).filter(l => l.IsActive !== false));
      } catch { /* Error handled silently */ }
    })();
    // Fetch users for Requested By / Answered By dropdowns
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`${API_BASE_URL}/api/users`, { headers });
        const data = await res.json();
        setProjectUsers((data || []).filter(u => u.IsActive !== false));
      } catch { /* Error handled silently */ }
    })();
    // Close modal when project changes
    setModalOpen(false);
    setSelectedRFI(null);
    setEditedRFI(null);
  }, [fetchRFIs, projectId]);

  // Auto-refresh every 30 seconds (pauses during editing, PDF generation, or any modal open)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing && !modalOpen && !printModalOpen && !printGenerating && !printFlowGenerating) {
        fetchRFIs(true);
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchRFIs, isEditing, modalOpen, printModalOpen, printGenerating, printFlowGenerating]);

  // Auto-open RFI if initialRfiId is provided (from URL parameter or notification)
  useEffect(() => {
    if (!initialRfiId || rfiData.length === 0 || modalOpen) return;
    const rfi = rfiData.find(r => r.Id === initialRfiId);
    if (!rfi) return;
    const hasWorkflowParams = rfiUrlParams?.workflowId || rfiUrlParams?.workflowStepId || rfiUrlParams?.showRejection;
    const openWithRfi = (fullRFI) => {
      setSelectedRFI(fullRFI);
      setEditedRFI({ ...fullRFI });
      setActiveTab(hasWorkflowParams ? 'responder' : 'requestor');
      setModalOpen(true);
      fetchRfiChain(fullRFI.Id);
      if (onRfiOpened) onRfiOpened();
    };
    if (rfi._lightweight) {
      (async () => {
        try {
          const headers = await getAuthHeaders();
          const res = await fetch(`${API_URL}/${rfi.Id}`, { headers });
          if (res.ok) {
            const fetched = await res.json();
            delete fetched._lightweight;
            setRfiData(prev => prev.map(r => r.Id === fetched.Id ? fetched : r));
            openWithRfi(fetched);
          }
        } catch { /* ignore */ }
      })();
    } else {
      openWithRfi(rfi);
    }
  }, [initialRfiId, rfiData, modalOpen, onRfiOpened, rfiUrlParams]);

  // When modal opens with rfiUrlParams (workflow deep link), switch to Section II - Responder
  useEffect(() => {
    if (modalOpen && selectedRFI && rfiUrlParams?.rfiId === selectedRFI.Id && (rfiUrlParams?.workflowId || rfiUrlParams?.workflowStepId || rfiUrlParams?.showRejection)) {
      setActiveTab('responder');
    }
  }, [modalOpen, selectedRFI, rfiUrlParams]);

  // Fetch workflow when modal opens with an RFI
  const fetchWorkflow = useCallback(async () => {
    if (!selectedRFI?.Id) {
      setWorkflow(null);
      return;
    }
    setWorkflowLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${WORKFLOWS_API}?entityType=RFI&entityId=${selectedRFI.Id}`, { headers });
      if (res.ok) {
        const data = await res.json();
        const active = Array.isArray(data) ? data.find(w => ['InProgress', 'Pending'].includes(w.Status)) : null;
        const latest = Array.isArray(data) && data.length > 0 ? data[0] : null;
        const target = active || latest;
        if (target) {
          const detailRes = await fetch(`${WORKFLOWS_API}/${target.Id}`, { headers });
          if (detailRes.ok) {
            setWorkflow(await detailRes.json());
          } else {
            setWorkflow(null);
          }
        } else {
          setWorkflow(null);
        }
      } else {
        setWorkflow(null);
      }
    } catch (err) {
      console.error('fetchWorkflow error:', err);
      setWorkflow(null);
    } finally {
      setWorkflowLoading(false);
    }
  }, [selectedRFI?.Id]);

  useEffect(() => {
    if (modalOpen && selectedRFI?.Id) {
      fetchWorkflow();
    } else {
      setWorkflow(null);
    }
  }, [modalOpen, selectedRFI?.Id, fetchWorkflow]);

  const filterSettings = { type: 'Excel' };
  const toolbar = [
    { text: 'Create RFI', tooltipText: 'Create New RFI', id: 'createRFI', prefixIcon: 'e-add' },
    'Delete'
  ];

  const createDropdownEdit = (dataSource, defaultVal) => ({
    create: () => document.createElement('input'),
    read: (element) => element?.ej2_instances?.[0]?.value || '',
    destroy: (element) => element?.ej2_instances?.[0]?.destroy(),
    write: (args) => {
      new DropDownList({
        dataSource: dataSource,
        value: args.rowData[args.column.field] || defaultVal,
        placeholder: `Select ${args.column.headerText}`,
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  });

  const handleRowClick = async (args) => {
    const rowData = args.rowData || args.data;
    if (!rowData) return;
    let fullRFI = rfiData.find(r => r.Id === rowData.Id) || rowData;
    if (fullRFI._lightweight) {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`${API_URL}/${fullRFI.Id}`, { headers });
        if (res.ok) {
          const fetched = await res.json();
          fullRFI = { ...fetched };
          delete fullRFI._lightweight;
          setRfiData(prev => prev.map(r => r.Id === fullRFI.Id ? fullRFI : r));
        }
      } catch (err) {
        console.error('Failed to fetch full RFI:', err);
        showNotification('Failed to load RFI details', 'error');
        return;
      }
    }
    setSelectedRFI(fullRFI);
    setEditedRFI({ ...fullRFI });
    setActiveTab('requestor');
    setModalOpen(true);
    fetchRfiChain(fullRFI.Id);
  };

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') {
      setIsEditing(true);
    }
    if (args.requestType === 'delete') {
      // Always cancel the built-in delete — we handle it via confirmation modal
      args.cancel = true;
      const records = Array.isArray(args.data) ? args.data : [args.data];
      if (!records || records.length === 0 || !records[0]) return;
      const nonDraft = records.filter(r => r.Status !== 'Draft');
      if (nonDraft.length > 0) {
        showNotification(`Cannot delete RFI #${nonDraft[0].RFINumber} — only RFIs with "Draft" status can be deleted. Current status: "${nonDraft[0].Status}"`, 'error');
        return;
      }
      setDeleteConfirm({ show: true, records });
    }
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' || args.requestType === 'cancel') {
      setIsEditing(false);
    }
  };

  const confirmDelete = async () => {
    const records = deleteConfirm.records;
    setDeleteConfirm({ show: false, records: [] });
    try {
      for (const record of records) {
        const response = await fetch(`${API_URL}/${record.Id}`, {
          method: 'DELETE',
          headers: await getAuthHeaders(),
        });
        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.error || 'Failed to delete RFI');
        }
      }
      showNotification('RFI deleted successfully.', 'success');
      await fetchRFIs();
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'createRFI') {
      // Create new RFI with default values
      const newRFI = {
        Title: '',
        Status: 'Draft',
        BallInCourt: '',
        DueDate: null,
        CostImpact: 'Unknown',
        ScheduleImpact: 'No',
        Priority: 'Normal',
        ContractSectionId: null,
        ContractSectionName: '',
        ContractParagraphName: '',
        Question: '',
        SuggestedAnswer: '',
        OfficialResponse: '',
        AnsweredBy: '',
        DateAnswered: null,
        ResponderComments: '',
        ProjectId: projectId,
        CoReviewers: [],
        Attachments: [],
        PreviousRFIId: null,
        LinkedLetterId: null
      };
      setSelectedRFI(null);
      setEditedRFI(newRFI);
      setActiveTab('requestor');
      setModalOpen(true);
    }
  };

  const fetchRfiChain = async (rfiId) => {
    if (!rfiId) { setRfiChain([]); return; }
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(`${API_URL}/chain/${rfiId}`, { headers });
      if (resp.ok) setRfiChain(await resp.json());
      else setRfiChain([]);
    } catch { setRfiChain([]); }
  };

  const closeModal = () => {
    setModalOpen(false);
    setSelectedRFI(null);
    setEditedRFI(null);
    setRfiChain([]);
    if (onRfiUrlParamsConsumed) onRfiUrlParamsConsumed();
    setModalMaximized(false);
  };

  const handleInputChange = (field, value) => {
    if (editedRFI?.Status === 'Closed') return;
    if (['Question', 'SuggestedAnswer', 'ResponderComments'].includes(field)) {
      rteFieldsLatestRef.current[field] = value;
    }
    setEditedRFI(prev => ({ ...prev, [field]: value }));
  };

  // Sync ref when editedRFI loads (e.g. opening existing RFI)
  useEffect(() => {
    if (!editedRFI) return;
    if (editedRFI.Question != null) rteFieldsLatestRef.current.Question = editedRFI.Question;
    if (editedRFI.SuggestedAnswer != null) rteFieldsLatestRef.current.SuggestedAnswer = editedRFI.SuggestedAnswer;
    if (editedRFI.ResponderComments != null) rteFieldsLatestRef.current.ResponderComments = editedRFI.ResponderComments;
  }, [editedRFI?.Id]);

  const activeStep = workflow?.Steps?.find(s => s.Status === 'InProgress');
  const showCloseRFI = !!activeStep && workflow?.Status === 'InProgress';
  const isCurrentApprover = currentMemberId != null && activeStep?.ApproverMemberId != null && currentMemberId === activeStep.ApproverMemberId;
  const canCloseRfi = showCloseRFI && (isCurrentApprover || isAccountAdmin || hasRfisAdmin);
  // Block when: loading workflow, no workflow, user can't close, or workflow not InProgress
  const isClosed = editedRFI?.Status === 'Closed' || ((workflow?.Status === 'Closed' || workflow?.Status === 'Approved') && selectedRFI?.Id);
  const responderFieldsBlocked = workflowLoading || !showCloseRFI || !canCloseRfi || isClosed;

  const handleCloseRFI = async () => {
    if (!selectedRFI?.Id || !workflow?.Id || !activeStep?.Id) return;
    const commentText = (editedRFI.ResponderComments || '').replace(/<[^>]*>/g, '').trim();
    if (!commentText) {
      showNotification('Approver comments are required when closing RFI.', 'error');
      return;
    }
    if (!(editedRFI.AnsweredBy || '').trim()) {
      showNotification('Answered By is required when closing RFI.', 'error');
      return;
    }
    if (!editedRFI.DateAnswered) {
      showNotification('Date Answered is required when closing RFI.', 'error');
      return;
    }
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      // Save RFI first to persist comments, AnsweredBy, DateAnswered
      const saveRes = await fetch(`${API_URL}/${selectedRFI.Id}`, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          Title: editedRFI.Title,
          Status: editedRFI.Status,
          BallInCourt: editedRFI.BallInCourt,
          RequestedDate: editedRFI.RequestedDate,
          DueDate: editedRFI.DueDate,
          CostImpact: editedRFI.CostImpact,
          ScheduleImpact: editedRFI.ScheduleImpact,
          Priority: editedRFI.Priority,
          ContractSectionId: editedRFI.ContractSectionId,
          Question: editedRFI.Question,
          SuggestedAnswer: editedRFI.SuggestedAnswer,
          OfficialResponse: editedRFI.OfficialResponse,
          ResponderComments: editedRFI.ResponderComments ?? null,
          AnsweredBy: editedRFI.AnsweredBy,
          DateAnswered: editedRFI.DateAnswered,
          PreviousRFIId: editedRFI.PreviousRFIId || null,
          LinkedLetterId: editedRFI.LinkedLetterId || null
        }),
      });
      if (!saveRes.ok) {
        const errData = await saveRes.json();
        throw new Error(errData.error || 'Failed to save RFI');
      }
      // Close workflow (approve step to complete)
      const res = await fetch(`${WORKFLOWS_API}/${workflow.Id}/steps/${activeStep.Id}/decide`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: 'Approved', comments: (editedRFI.ResponderComments || '').trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to close RFI');
      setWorkflow(data);
      showNotification('RFI closed successfully.', 'success');
      await fetchRFIs(true);
      const fullRes = await fetch(`${API_URL}/${selectedRFI.Id}`, { headers });
      if (fullRes.ok) {
        const fullRFI = await fullRes.json();
        setSelectedRFI(fullRFI);
        setEditedRFI({ ...fullRFI });
      }
      await fetchWorkflow();
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const rfiIdRef = useRef(null);

  // Keep ref in sync with selectedRFI.Id so async callbacks always have the latest value
  useEffect(() => {
    rfiIdRef.current = selectedRFI?.Id || editedRFI?.Id || null;
  }, [selectedRFI, editedRFI]);

  const handleAttachmentUpload = async (attachmentType) => {
    if (editedRFI?.Status === 'Closed') return;
    const currentRfiId = rfiIdRef.current;
    if (!currentRfiId) {
      showNotification('Please save the RFI first before adding attachments', 'error');
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf,image/jpeg,image/png,image/jpg';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const formData = new FormData();
      formData.append('attachmentType', attachmentType);
      formData.append('file', file);

      try {
        const headers = await getAuthHeadersMultipart();
        const response = await fetch(`${API_BASE_URL}/api/upload/rfi-attachment/${currentRfiId}`, {
          method: 'POST',
          headers,
          body: formData
        });

        const text = await response.text();
        let result;
        try {
          result = JSON.parse(text);
        } catch {
          throw new Error('Server error - please make sure the backend server is restarted');
        }

        if (!response.ok) {
          throw new Error(result.error || 'Upload failed');
        }

        const newAtt = result.attachment;
        setEditedRFI(prev => ({
          ...prev,
          Attachments: [...(prev.Attachments || []), newAtt]
        }));
        showNotification('Attachment uploaded successfully', 'success');
      } catch (err) {
        showNotification(err.message, 'error');
      }
    };
    input.click();
  };

  const handleAttachmentReplace = async (attachmentId, attachmentType) => {
    if (editedRFI?.Status === 'Closed') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf,image/jpeg,image/png,image/jpg';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      // Delete old, then upload new in its place
      try {
        await fetch(`${API_BASE_URL}/api/upload/rfi-attachment/${attachmentId}`, {
          method: 'DELETE',
          headers: await getAuthHeaders()
        });

        const formData = new FormData();
        formData.append('attachmentType', attachmentType);
        formData.append('file', file);

        const uploadHeaders = await getAuthHeadersMultipart();
        const response = await fetch(`${API_BASE_URL}/api/upload/rfi-attachment/${rfiIdRef.current}`, {
          method: 'POST',
          headers: uploadHeaders,
          body: formData
        });

        if (!response.ok) {
          let errorMsg = 'Replace failed';
          try {
            const err = await response.json();
            errorMsg = err.error || errorMsg;
          } catch { /* response wasn't JSON */ }
          throw new Error(errorMsg);
        }

        const result = await response.json();
        setEditedRFI(prev => ({
          ...prev,
          Attachments: (prev.Attachments || []).map(a => a.Id === attachmentId ? result.attachment : a)
        }));
        showNotification('Attachment replaced successfully', 'success');
      } catch (err) {
        showNotification(err.message, 'error');
      }
    };
    input.click();
  };

  const handleAttachmentView = async (attachmentId) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/upload/rfi-attachment/view/${attachmentId}`, {
        headers: await getAuthHeaders()
      });
      if (!response.ok) throw new Error('Failed to get view URL');
      const result = await response.json();
      window.open(result.url, '_blank');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const handleAttachmentDelete = async (attachmentId) => {
    if (editedRFI?.Status === 'Closed') return;
    if (!window.confirm('Are you sure you want to remove this attachment?')) return;
    try {
      const response = await fetch(`${API_BASE_URL}/api/upload/rfi-attachment/${attachmentId}`, {
        method: 'DELETE',
        headers: await getAuthHeaders()
      });
      if (!response.ok) throw new Error('Failed to delete attachment');
      setEditedRFI(prev => ({
        ...prev,
        Attachments: (prev.Attachments || []).filter(a => a.Id !== attachmentId)
      }));
      showNotification('Attachment deleted', 'success');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const [selectedAttachment, setSelectedAttachment] = useState(null);

  const renderAttachmentGrid = (type) => {
    const attachments = (editedRFI?.Attachments || []).filter(a => a.AttachmentType === type);
    const hasRfiId = !!(selectedRFI?.Id || editedRFI?.Id);
    const canModify = hasRfiId && !isClosed;
    return (
      <div className="rfi-attachments-section">
        <div className="attachments-header">
          <label>Attachments from {type}</label>
        </div>
        {canModify && (
          <div className="att-toolbar">
            <button className="att-toolbar-btn" onClick={() => handleAttachmentUpload(type)} title="Add Attachment">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>
              Add
            </button>
            <button
              className="att-toolbar-btn"
              onClick={() => {
                if (selectedAttachment && attachments.find(a => a.Id === selectedAttachment)) {
                  handleAttachmentDelete(selectedAttachment);
                  setSelectedAttachment(null);
                } else {
                  showNotification('Please select an attachment to delete', 'error');
                }
              }}
              title="Delete Selected Attachment"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
              Delete
            </button>
          </div>
        )}
        {!hasRfiId ? (
          <span className="no-data">Save the RFI first to add attachments</span>
        ) : (
          <table className="attachment-grid">
            <thead>
              <tr>
                <th className="att-col-doc">Document</th>
                <th className="att-col-name">File Name</th>
              </tr>
            </thead>
            <tbody>
              {attachments.length > 0 ? attachments.map((att) => (
                <tr
                  key={att.Id}
                  className={selectedAttachment === att.Id ? 'att-row-selected' : ''}
                  onClick={() => setSelectedAttachment(att.Id)}
                >
                  <td className="att-col-doc">
                    <div className="att-doc-icons">
                      <div onClick={(e) => { e.stopPropagation(); handleAttachmentView(att.Id); }} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="View Document">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                          <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
                          <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
                          <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">{att.FileName?.match(/\.(jpg|jpeg|png)$/i) ? 'IMG' : 'PDF'}</text>
                        </svg>
                      </div>
                      {canModify && (
                      <div onClick={(e) => { e.stopPropagation(); handleAttachmentReplace(att.Id, type); }} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="Replace Document">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                          <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
                          <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
                          <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                      </div>
                      )}
                    </div>
                  </td>
                  <td className="att-col-name" title={att.FileName}>
                    {att.FileName}
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan="2" className="att-empty">No attachments yet</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    );
  };

  const saveRFI = async (closeAfterSave = false) => {
    if (editedRFI?.Status === 'Closed') return;
    if (!editedRFI.ContractSectionId) {
      showNotification('Contract Section is required', 'error');
      setActiveTab('requestor');
      return;
    }
    if (!editedRFI.Title?.trim()) {
      showNotification('Title is required', 'error');
      setActiveTab('requestor');
      return;
    }
    if (!editedRFI.BallInCourt?.trim()) {
      showNotification('Requested By is required', 'error');
      setActiveTab('requestor');
      return;
    }
    if (!editedRFI.RequestedDate && !editedRFI.CreatedDate) {
      showNotification('Requested Date is required', 'error');
      setActiveTab('requestor');
      return;
    }
    if (!editedRFI.DueDate) {
      showNotification('Due Date is required', 'error');
      setActiveTab('requestor');
      return;
    }
    setSaving(true);
    try {
      const isNew = !selectedRFI?.Id;
      const url = isNew ? API_URL : `${API_URL}/${selectedRFI.Id}`;
      const method = isNew ? 'POST' : 'PUT';

      const response = await fetch(url, {
        method,
        headers: await getAuthHeaders(),
        body: JSON.stringify({
          Title: editedRFI.Title,
          Status: editedRFI.Status,
          BallInCourt: editedRFI.BallInCourt,
          RequestedDate: editedRFI.RequestedDate,
          DueDate: editedRFI.DueDate,
          CostImpact: editedRFI.CostImpact,
          ScheduleImpact: editedRFI.ScheduleImpact,
          Priority: editedRFI.Priority,
          ContractSectionId: editedRFI.ContractSectionId,
          Question: editedRFI.Question,
          SuggestedAnswer: editedRFI.SuggestedAnswer,
          OfficialResponse: editedRFI.OfficialResponse,
          ResponderComments: editedRFI.ResponderComments ?? null,
          AnsweredBy: editedRFI.AnsweredBy,
          DateAnswered: editedRFI.DateAnswered,
          ProjectId: projectId,
          PreviousRFIId: editedRFI.PreviousRFIId || null,
          LinkedLetterId: editedRFI.LinkedLetterId || null
        })
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to save RFI');
      }

      const savedRFI = await response.json();
      showNotification(isNew ? 'RFI created successfully' : 'RFI updated successfully', 'success');
      await fetchRFIs(true);

      if (isNew) {
        // Re-fetch full RFI data to get joined fields (ContractSectionName, etc.)
        const fullRes = await fetch(`${API_URL}/${savedRFI.Id}`, {
          headers: await getAuthHeaders()
        });
        const fullRFI = fullRes.ok ? await fullRes.json() : savedRFI;
        setSelectedRFI(fullRFI);
        setEditedRFI({ ...fullRFI });
        if (closeAfterSave) closeModal();
      } else {
        if (closeAfterSave) {
          closeModal();
        } else {
          const fullRes = await fetch(`${API_URL}/${savedRFI.Id}`, {
            headers: await getAuthHeaders()
          });
          const fullRFI = fullRes.ok ? await fullRes.json() : savedRFI;
          setEditedRFI({ ...fullRFI });
        }
      }
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const generateRfiPdf = (rfi) => {
    if (!rfi) return null;

    const pdfDoc = new PdfDocument();
    const page = pdfDoc.pages.add();
    let g = page.graphics;
    const pageWidth = page.getClientSize().width;
    const m = 20; // margin from page edge to form border
    const formWidth = pageWidth - m * 2;
    const pad = 4; // padding inside cells
    let y = m;

    // Fonts
    const headerFont = new PdfStandardFont(PdfFontFamily.Helvetica, 12, PdfFontStyle.Bold);
    const subHeaderFont = new PdfStandardFont(PdfFontFamily.Helvetica, 10, PdfFontStyle.Bold);
    const sectionHeaderFont = new PdfStandardFont(PdfFontFamily.Helvetica, 9, PdfFontStyle.Bold);
    const labelFont = new PdfStandardFont(PdfFontFamily.Helvetica, 7);
    const valueFont = new PdfStandardFont(PdfFontFamily.Helvetica, 9);
    const smallFont = new PdfStandardFont(PdfFontFamily.Helvetica, 7);
    const footerFont = new PdfStandardFont(PdfFontFamily.Helvetica, 7, PdfFontStyle.Bold);

    // Brushes & Pens
    const blackBrush = new PdfSolidBrush(new PdfColor(0, 0, 0));
    const grayBrush = new PdfSolidBrush(new PdfColor(100, 100, 100));
    const lightGrayBrush = new PdfSolidBrush(new PdfColor(210, 210, 210));
    const borderPen = new PdfPen(new PdfColor(0, 0, 0), 0.5);

    const centerFormat = new PdfStringFormat();
    centerFormat.alignment = PdfTextAlignment.Center;

    // Sanitize text: replace characters unsupported by standard PDF fonts
    // and properly convert HTML to plain text with preserved line breaks
    const sanitize = (str) => {
      if (!str) return '';
      return String(str)
        // Convert HTML block elements to newlines BEFORE stripping tags
        .replace(/<\/p>/gi, '\n\n')           // End of paragraph = double newline
        .replace(/<p[^>]*>/gi, '')            // Opening p tag (remove, newline comes from </p>)
        .replace(/<br\s*\/?>/gi, '\n')        // Line breaks
        .replace(/<\/div>/gi, '\n')           // End of div
        .replace(/<div[^>]*>/gi, '')          // Opening div tag
        .replace(/<\/li>/gi, '\n')            // List items
        .replace(/<li[^>]*>/gi, '  - ')       // List item bullets
        .replace(/<\/ul>/gi, '\n')            // End of list
        .replace(/<\/ol>/gi, '\n')            // End of ordered list
        .replace(/<[^>]*>/g, '')              // Strip remaining HTML tags
        // Handle HTML entities - decode &amp; FIRST so double-encoded entities work
        .replace(/&amp;/gi, '&')              // Ampersand entities (must be first!)
        .replace(/&nbsp;/gi, ' ')             // Non-breaking space entities
        .replace(/&lt;/gi, '<')               // Less than entities
        .replace(/&gt;/gi, '>')               // Greater than entities
        .replace(/&quot;/gi, '"')             // Quote entities
        .replace(/&#39;/gi, "'")              // Apostrophe entities
        // Run nbsp again in case it was double-encoded as &amp;nbsp;
        .replace(/&nbsp;/gi, ' ')
        // Handle special characters
        .replace(/[\u2018\u2019\u201A]/g, "'")   // smart single quotes
        .replace(/[\u201C\u201D\u201E]/g, '"')    // smart double quotes
        .replace(/\u2013/g, '-')                   // en dash
        .replace(/\u2014/g, '--')                  // em dash
        .replace(/\u2026/g, '...')                 // ellipsis
        .replace(/\u2022/g, '-')                   // bullet
        .replace(/\u00A0/g, ' ')                   // non-breaking space
        .replace(/\u2011/g, '-')                   // non-breaking hyphen
        .replace(/\u200B/g, '')                    // zero-width space
        .replace(/\u00B7/g, '-')                   // middle dot
        .replace(/[\uFFFD]/g, '')                  // replacement character
        // Remove any remaining characters outside Latin-1 range that the font can't handle
        .replace(/[^\x00-\xFF]/g, '')
        // Clean up multiple consecutive newlines (max 2)
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    };

    const fmtDate = (d) => {
      if (!d) return '';
      return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    };

    const pageH = page.getClientSize().height;
    let currentPage = page;

    // Helper: check if we need a new page, returns graphics for the current page
    const ensureSpace = (needed) => {
      if (y + needed > pageH - 20) {
        currentPage = pdfDoc.pages.add();
        g = currentPage.graphics;
        y = m;
      }
    };

    // Helper: word-wrap text into visual lines based on available width
    const wordWrapText = (text, widthPx, font) => {
      if (!text) return [''];
      const avgCharW = font.size * 0.48; // conservative estimate for Helvetica
      const charsPerLine = Math.max(1, Math.floor(widthPx / avgCharW));
      const visualLines = [];
      text.split('\n').forEach(paragraph => {
        if (paragraph.length === 0) { visualLines.push(''); return; }
        const words = paragraph.split(' ');
        let currentLine = '';
        words.forEach(word => {
          // If a single word is longer than a line, force-split it
          if (word.length > charsPerLine) {
            if (currentLine) { visualLines.push(currentLine); currentLine = ''; }
            for (let i = 0; i < word.length; i += charsPerLine) {
              visualLines.push(word.substring(i, i + charsPerLine));
            }
            return;
          }
          const testLine = currentLine ? currentLine + ' ' + word : word;
          if (testLine.length > charsPerLine && currentLine) {
            visualLines.push(currentLine);
            currentLine = word;
          } else {
            currentLine = testLine;
          }
        });
        if (currentLine) visualLines.push(currentLine);
      });
      if (visualLines.length === 0) visualLines.push('');
      return visualLines;
    };

    // Helper: draw a text field that grows with content and properly spans pages
    const drawTextField = (label, text, minH) => {
      const textContent = sanitize(text || '');
      const textWidth = formWidth - pad * 2;
      const lineHeight = valueFont.size + 3; // line spacing
      const labelH = 16; // space reserved for label row

      // Word-wrap into visual lines
      const allLines = wordWrapText(textContent, textWidth, valueFont);
      const totalTextH = allLines.length * lineHeight + labelH;
      const fieldH = Math.max(minH || 40, totalTextH);

      ensureSpace(Math.min(fieldH, 50)); // at least start the field

      // ---- Single-page case: fits entirely on current page ----
      if (y + fieldH <= pageH - 20) {
        g.drawRectangle(borderPen, m, y, formWidth, fieldH);
        g.drawString(label, labelFont, null, blackBrush, m + pad, y + 2, null);
        let lineY = y + labelH;
        allLines.forEach(line => {
          g.drawString(line, valueFont, null, blackBrush, m + pad, lineY, null);
          lineY += lineHeight;
        });
        y += fieldH;
        return;
      }

      // ---- Multi-page case: draw text page-by-page ----
      let lineIdx = 0;
      let isFirst = true;

      while (lineIdx < allLines.length) {
        if (!isFirst) {
          currentPage = pdfDoc.pages.add();
          g = currentPage.graphics;
          y = m;
        }

        const availH = pageH - 20 - y;
        const textAvailH = availH - labelH;
        const maxLines = Math.max(1, Math.floor(textAvailH / lineHeight));
        const pageLines = allLines.slice(lineIdx, lineIdx + maxLines);
        const boxH = Math.max(30, labelH + pageLines.length * lineHeight + 4);
        const finalBoxH = Math.min(boxH, availH);

        g.drawRectangle(borderPen, m, y, formWidth, finalBoxH);
        const lbl = isFirst ? label : label + ' (continued)';
        const lblBrush = isFirst ? blackBrush : grayBrush;
        g.drawString(lbl, labelFont, null, lblBrush, m + pad, y + 2, null);

        // Draw each line of text
        let lineY = y + labelH;
        pageLines.forEach(line => {
          g.drawString(line, valueFont, null, blackBrush, m + pad, lineY, null);
          lineY += lineHeight;
        });

        y += finalBoxH;
        lineIdx += maxLines;
        isFirst = false;
      }
    };

    // ---- Calculate dynamic field minimum heights to fill a full page ----
    const headerH = 40;
    const topRowH = 30;   // RFI Number | Contract Section | Paragraph
    const secBarH = 18;   // Section header bars
    const reqRowH = 30;   // Requested By | Date Requested
    const impactH = 30;   // Schedule / Cost / Priority
    const subjectH = 35;  // Subject
    const ansRowH = 30;   // Answered By | Date Answered
    const footerH = 16;

    const fixedTotal = headerH + topRowH + topRowH + secBarH + reqRowH + impactH + subjectH
      + secBarH + ansRowH + footerH + 4; // Added extra topRowH for project info row
    const usablePage = pageH - m * 2;
    const dynamicTotal = Math.max(0, usablePage - fixedTotal);

    // Distribute remaining space among 5 dynamic fields
    const dynInfoReq   = Math.max(60, Math.floor(dynamicTotal * 0.30));
    const dynSugAnswer = Math.max(40, Math.floor(dynamicTotal * 0.15));
    const dynAttReq    = Math.max(30, Math.floor(dynamicTotal * 0.10));
    const dynResponse  = Math.max(60, Math.floor(dynamicTotal * 0.30));
    const dynAttResp   = Math.max(30, Math.floor(dynamicTotal * 0.15));

    // ======== HEADER ========
    g.drawRectangle(borderPen, m, y, formWidth, headerH);
    g.drawString('INTELIPLANNING', headerFont, null, blackBrush, m, y + 4, formWidth, 14, centerFormat);
    g.drawString('RFI FORM', subHeaderFont, null, blackBrush, m, y + 18, formWidth, 12, centerFormat);
    y += headerH;

    // Shared 4-column grid positions so vertical lines align across rows
    const col1W = formWidth * 0.25;
    const col2W = formWidth * 0.25;
    const col3W = formWidth * 0.25;
    const col4W = formWidth - col1W - col2W - col3W;
    const col1X = m;
    const col2X = m + col1W;
    const col3X = m + col1W + col2W;
    const col4X = m + col1W + col2W + col3W;

    // ======== Row: Project Info (Project Number | Plant | Customer | Customer Contract Number) ========
    g.drawRectangle(borderPen, col1X, y, col1W, topRowH);
    g.drawRectangle(borderPen, col2X, y, col2W, topRowH);
    g.drawRectangle(borderPen, col3X, y, col3W, topRowH);
    g.drawRectangle(borderPen, col4X, y, col4W, topRowH);
    g.drawString('1. Project Number', labelFont, null, blackBrush, col1X + pad, y + 2, null);
    g.drawString(sanitize(rfi.ProjectNumber || ''), valueFont, null, blackBrush, col1X + pad, y + 14, null);
    g.drawString('2. Plant', labelFont, null, blackBrush, col2X + pad, y + 2, null);
    g.drawString(sanitize(rfi.ProjectPlant || ''), valueFont, null, blackBrush, col2X + pad, y + 14, null);
    g.drawString('3. Customer', labelFont, null, blackBrush, col3X + pad, y + 2, null);
    g.drawString(sanitize(rfi.ProjectCustomer || ''), valueFont, null, blackBrush, col3X + pad, y + 14, null);
    g.drawString('4. Customer Contract Number', labelFont, null, blackBrush, col4X + pad, y + 2, null);
    g.drawString(sanitize(rfi.ProjectContractNumber || ''), valueFont, null, blackBrush, col4X + pad, y + 14, null);
    y += topRowH;

    // ======== Row: RFI Number | Contract Section | Paragraph | Status ========
    g.drawRectangle(borderPen, col1X, y, col1W, topRowH);
    g.drawRectangle(borderPen, col2X, y, col2W, topRowH);
    g.drawRectangle(borderPen, col3X, y, col3W, topRowH);
    g.drawRectangle(borderPen, col4X, y, col4W, topRowH);
    g.drawString('5. RFI Number', labelFont, null, blackBrush, col1X + pad, y + 2, null);
    g.drawString(sanitize(formatRFINumber(rfi.RFINumber)), valueFont, null, blackBrush, col1X + pad, y + 14, null);
    g.drawString('6. Contract Section', labelFont, null, blackBrush, col2X + pad, y + 2, null);
    g.drawString(sanitize(rfi.ContractSectionName || ''), valueFont, null, blackBrush, col2X + pad, y + 14, null);
    g.drawString('7. Paragraph', labelFont, null, blackBrush, col3X + pad, y + 2, null);
    g.drawString(sanitize(rfi.ContractParagraphName || ''), valueFont, null, blackBrush, col3X + pad, y + 14, null);
    g.drawString('Status', labelFont, null, blackBrush, col4X + pad, y + 2, null);
    g.drawString(sanitize(rfi.Status || ''), valueFont, null, blackBrush, col4X + pad, y + 14, null);
    y += topRowH;

    // ======== SECTION I - REQUESTOR ========
    g.drawRectangle(lightGrayBrush, m + 0.5, y + 0.5, formWidth - 1, secBarH - 1);
    g.drawRectangle(borderPen, m, y, formWidth, secBarH);
    g.drawString('SECTION I - REQUESTOR', sectionHeaderFont, null, blackBrush, m, y + 3, formWidth, secBarH, centerFormat);
    y += secBarH;

    // ======== Row: Requested By | Requested Date | Due Date | Priority ========
    g.drawRectangle(borderPen, col1X, y, col1W, reqRowH);
    g.drawRectangle(borderPen, col2X, y, col2W, reqRowH);
    g.drawRectangle(borderPen, col3X, y, col3W, reqRowH);
    g.drawRectangle(borderPen, col4X, y, col4W, reqRowH);
    g.drawString('8. Requested By', labelFont, null, blackBrush, col1X + pad, y + 2, null);
    g.drawString(sanitize(rfi.BallInCourt || rfi.CreatedBy || ''), valueFont, null, blackBrush, col1X + pad, y + 14, null);
    g.drawString('9. Requested Date', labelFont, null, blackBrush, col2X + pad, y + 2, null);
    g.drawString(fmtDate(rfi.RequestedDate || rfi.CreatedDate), valueFont, null, blackBrush, col2X + pad, y + 14, null);
    g.drawString('10. Due Date', labelFont, null, blackBrush, col3X + pad, y + 2, null);
    g.drawString(fmtDate(rfi.DueDate), valueFont, null, blackBrush, col3X + pad, y + 14, null);
    g.drawString('11. Priority', labelFont, null, blackBrush, col4X + pad, y + 2, null);
    g.drawString(sanitize(rfi.Priority || ''), valueFont, null, blackBrush, col4X + pad, y + 14, null);
    y += reqRowH;

    // ======== Row: Schedule Impact | Cost Impact | Previous RFI Reference ========
    // Use shared column positions so vertical lines align with rows above
    const impCol1W = col1W;
    const impCol2W = col2W;
    const impCol3W = formWidth - impCol1W - impCol2W;
    g.drawRectangle(borderPen, col1X, y, impCol1W, impactH);
    g.drawRectangle(borderPen, col2X, y, impCol2W, impactH);
    g.drawRectangle(borderPen, col3X, y, impCol3W, impactH);

    g.drawString('12. Schedule Impact', labelFont, null, blackBrush, col1X + pad, y + 2, null);
    const schOpts = ['Yes', 'No', 'Unknown'];
    let sx = col1X + pad;
    schOpts.forEach(opt => {
      const checked = (rfi.ScheduleImpact || '').toLowerCase() === opt.toLowerCase();
      g.drawRectangle(borderPen, sx, y + 15, 8, 8);
      if (checked) {
        g.drawLine(borderPen, sx + 1, y + 16, sx + 7, y + 22);
        g.drawLine(borderPen, sx + 7, y + 16, sx + 1, y + 22);
      }
      g.drawString(opt, smallFont, null, blackBrush, sx + 11, y + 17, null);
      sx += opt.length * 5 + 22;
    });

    g.drawString('13. Cost Impact', labelFont, null, blackBrush, col2X + pad, y + 2, null);
    const costOpts = ['Yes', 'No', 'Unknown'];
    let cx = col2X + pad;
    costOpts.forEach(opt => {
      const checked = (rfi.CostImpact || '').toLowerCase() === opt.toLowerCase();
      g.drawRectangle(borderPen, cx, y + 15, 8, 8);
      if (checked) {
        g.drawLine(borderPen, cx + 1, y + 16, cx + 7, y + 22);
        g.drawLine(borderPen, cx + 7, y + 16, cx + 1, y + 22);
      }
      g.drawString(opt, smallFont, null, blackBrush, cx + 11, y + 17, null);
      cx += opt.length * 5 + 22;
    });

    const refHalfW = impCol3W / 2;
    g.drawRectangle(borderPen, col3X + refHalfW, y, refHalfW, impactH);
    g.drawString('14. Previous RFI Reference', labelFont, null, blackBrush, col3X + pad, y + 2, null);
    const prevRfiText = rfi.PreviousRFINumber ? `RFI-${String(rfi.PreviousRFINumber).padStart(3, '0')}` : '';
    g.drawString(sanitize(prevRfiText), valueFont, null, blackBrush, col3X + pad, y + 14, null);
    g.drawString('15. Letter Reference', labelFont, null, blackBrush, col3X + refHalfW + pad, y + 2, null);
    const letterRefText = rfi.LinkedLetterNumber ? `LTR-${String(rfi.LinkedLetterNumber).padStart(3, '0')}` : '';
    g.drawString(sanitize(letterRefText), valueFont, null, blackBrush, col3X + refHalfW + pad, y + 14, null);
    y += impactH;

    // ======== Subject ========
    ensureSpace(subjectH);
    g.drawRectangle(borderPen, m, y, formWidth, subjectH);
    g.drawString('16. Subject', labelFont, null, blackBrush, m + pad, y + 2, null);
    g.drawString(sanitize(rfi.Title || ''), valueFont, null, blackBrush, m + pad, y + 14, null);
    y += subjectH;

    // ======== 16. Information Requested (dynamic) ========
    drawTextField('17. Information Requested', rfi.Question, dynInfoReq);

    // ======== 17. Suggested Answer (dynamic) ========
    drawTextField('18. Suggested Answer', rfi.SuggestedAnswer, dynSugAnswer);

    // ======== 18. Attachments from Requestor ========
    let reqAttList = '';
    const reqAtts = (rfi.Attachments || []).filter(a => a.AttachmentType === 'Requestor');
    if (reqAtts.length > 0) {
      reqAtts.forEach(att => {
        reqAttList += `- ${sanitize(att.FileName)}\n`;
      });
    }
    drawTextField('19. Attachments from Requestor', reqAttList || 'None', dynAttReq);

    // ======== SECTION II - RESPONDER ========
    ensureSpace(secBarH);
    g.drawRectangle(lightGrayBrush, m + 0.5, y + 0.5, formWidth - 1, secBarH - 1);
    g.drawRectangle(borderPen, m, y, formWidth, secBarH);
    g.drawString('SECTION II - RESPONDER', sectionHeaderFont, null, blackBrush, m, y + 3, formWidth, secBarH, centerFormat);
    y += secBarH;

    // ======== 19. Response (dynamic) – uses ResponderComments; OfficialResponse kept for legacy data ========
    drawTextField('20. Response', rfi.ResponderComments || rfi.OfficialResponse || '', dynResponse);

    // ======== 20. Attachments from Responder ========
    let respAttList = '';
    const respAtts = (rfi.Attachments || []).filter(a => a.AttachmentType === 'Responder');
    if (respAtts.length > 0) {
      respAtts.forEach(att => {
        respAttList += `- ${sanitize(att.FileName)}\n`;
      });
    }
    drawTextField('21. Attachments from Responder', respAttList || 'None', dynAttResp);

    // ======== Row: Answered By | Date Answered ========
    const halfW = formWidth * 0.7;
    const halfW2 = formWidth - halfW;
    ensureSpace(ansRowH);
    g.drawRectangle(borderPen, m, y, halfW, ansRowH);
    g.drawRectangle(borderPen, m + halfW, y, halfW2, ansRowH);
    g.drawString('22. Answered By', labelFont, null, blackBrush, m + pad, y + 2, null);
    g.drawString(sanitize(rfi.AnsweredBy || ''), valueFont, null, blackBrush, m + pad, y + 14, null);
    g.drawString('23. Date Answered', labelFont, null, blackBrush, m + halfW + pad, y + 2, null);
    g.drawString(rfi.DateAnswered ? fmtDate(rfi.DateAnswered) : '', valueFont, null, blackBrush, m + halfW + pad, y + 14, null);
    y += ansRowH;

    // ======== Footer ========
    y += 4;
    ensureSpace(12);
    g.drawString('INTELIPLANNING RFI FORM', footerFont, null, blackBrush, m, y, null);
    const rightFormat = new PdfStringFormat();
    rightFormat.alignment = PdfTextAlignment.Right;
    const totalPages = pdfDoc.pages.count;
    g.drawString(`Page ${totalPages} of ${totalPages}`, smallFont, null, grayBrush, m, y, formWidth, 10, rightFormat);

    // Get raw PDF bytes using internal _docSave() which returns Uint8Array
    const pdfBytes = pdfDoc._docSave();
    pdfDoc.destroy();
    return new Blob([pdfBytes], { type: 'application/pdf' });
  };

  const openPrintModal = (rfi) => {
    if (!rfi) return;
    setPrintRfiData(rfi);
    const atts = rfi.Attachments || [];
    // Pre-select all attachments by default
    setSelectedAttachments(atts.map(a => a.Id));
    // Keep attachments in the order they were attached (by SortOrder/Id)
    const sorted = [...atts].sort((a, b) => (a.SortOrder ?? a.Id) - (b.SortOrder ?? b.Id));
    setOrderedAttachments(sorted);
    setPrintModalOpen(true);
  };

  const closePrintModal = () => {
    setPrintModalOpen(false);
    setPrintRfiData(null);
    setSelectedAttachments([]);
    setOrderedAttachments([]);
  };

  const toggleAttachmentSelection = (attId) => {
    setSelectedAttachments(prev =>
      prev.includes(attId) ? prev.filter(id => id !== attId) : [...prev, attId]
    );
  };

  const toggleAllAttachments = () => {
    const allIds = orderedAttachments.map(a => a.Id);
    if (selectedAttachments.length === allIds.length) {
      setSelectedAttachments([]);
    } else {
      setSelectedAttachments(allIds);
    }
  };

  const moveAttachment = (index, direction) => {
    const newOrder = [...orderedAttachments];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= newOrder.length) return;
    [newOrder[index], newOrder[targetIndex]] = [newOrder[targetIndex], newOrder[index]];
    setOrderedAttachments(newOrder);
  };

  const fetchAttachmentBytes = async (attId) => {
    // Download through server-side proxy (avoids CORS with Azure)
    const res = await fetch(`${API_BASE_URL}/api/upload/rfi-attachment/download/${attId}`, {
      headers: await getAuthHeaders()
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to download attachment: ${errText}`);
    }
    return await res.arrayBuffer();
  };

  const downloadBlob = (blob, filename) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  // Upload the generated RFI PDF to blob storage, save URL on the RFI record, then open via SAS URL
  const uploadRfiPdfToBlob = async (rfiId, pdfBlob, fileName) => {
    try {
      const formData = new FormData();
      formData.append('file', pdfBlob, fileName);
      const uploadHeaders = await getAuthHeadersMultipart();
      const uploadRes = await fetch(`${API_BASE_URL}/api/upload/rfi-pdf/${rfiId}`, {
        method: 'POST',
        headers: uploadHeaders,
        body: formData,
      });
      const uploadResult = await uploadRes.json();
      if (!uploadRes.ok) {
        throw new Error(uploadResult.error || 'Upload failed');
      }
      // Get a SAS URL and open in a new tab
      const viewHeaders = await getAuthHeaders();
      const viewRes = await fetch(`${API_BASE_URL}/api/upload/rfi-pdf/${rfiId}/view`, { headers: viewHeaders });
      const viewResult = await viewRes.json();
      if (viewRes.ok && viewResult.url) {
        window.open(viewResult.url, '_blank');
      } else {
        throw new Error(viewResult.error || 'Failed to get view URL');
      }
    } catch (err) {
      showNotification('PDF generated but failed to open: ' + err.message, 'error');
    }
  };

  const confirmPrint = async () => {
    if (!printRfiData) return;
    setPrintGenerating(true);
    try {
      // Use the user's custom order, filtered to only selected ones
      const selectedInOrder = orderedAttachments.filter(a => selectedAttachments.includes(a.Id));
      const rfiWithSelectedAtts = {
        ...printRfiData,
        Attachments: selectedInOrder
      };
      const pdfFileName = `${formatRFINumber(printRfiData.RFINumber)}.pdf`;

      // Generate the RFI form PDF as a blob (synchronous)
      const rfiFormBlob = generateRfiPdf(rfiWithSelectedAtts);
      if (!rfiFormBlob) {
        throw new Error('Failed to generate RFI form PDF');
      }
      if (selectedInOrder.length === 0) {
        // No attachments — upload to blob and open
        await uploadRfiPdfToBlob(printRfiData.Id, rfiFormBlob, pdfFileName);
        closePrintModal();
        return;
      }

      // Download all attachments in parallel for speed
      const downloadResults = await Promise.allSettled(
        selectedInOrder.map(async (att) => {
          const fileBytes = await fetchAttachmentBytes(att.Id);
          return { att, bytes: new Uint8Array(fileBytes) };
        })
      );

      // Merge attachment files into the PDF
      const rfiFormBytes = await rfiFormBlob.arrayBuffer();
      const mergedPdf = await PDFLib.load(new Uint8Array(rfiFormBytes), { ignoreEncryption: true });

      // Embed a font for attachment name headers
      const headerFont = await mergedPdf.embedFont(StandardFonts.HelveticaBold);
      const headerFontSize = 10;
      const headerColor = rgb(0.2, 0.2, 0.2);
      const headerBg = rgb(0.95, 0.95, 0.95);

      let mergedCount = 0;
      for (const result of downloadResults) {
        if (result.status !== 'fulfilled') {
          continue;
        }
        const { att, bytes: uint8 } = result.value;
        try {
          const fileName = (att.FileName || '').toLowerCase();
          const displayName = att.FileName || 'Attachment';

          if (fileName.endsWith('.pdf')) {
            const attachedPdf = await PDFLib.load(uint8, { ignoreEncryption: true });
            const indices = attachedPdf.getPageIndices();
            const pages = await mergedPdf.copyPages(attachedPdf, indices);
            pages.forEach((p, i) => {
              mergedPdf.addPage(p);
              if (i === 0) {
                const { width, height } = p.getSize();
                const textWidth = headerFont.widthOfTextAtSize(displayName, headerFontSize);
                const textX = (width - textWidth) / 2;
                p.drawRectangle({ x: 0, y: height - 20, width, height: 20, color: headerBg });
                p.drawText(displayName, {
                  x: textX, y: height - 15,
                  size: headerFontSize, font: headerFont, color: headerColor
                });
              }
            });
            mergedCount++;
          } else if (fileName.match(/\.(jpg|jpeg)$/)) {
            const img = await mergedPdf.embedJpg(uint8);
            const dims = img.scale(1);
            const page = mergedPdf.addPage([dims.width, dims.height + 24]);
            page.drawImage(img, { x: 0, y: 0, width: dims.width, height: dims.height });
            const textWidth = headerFont.widthOfTextAtSize(displayName, headerFontSize);
            const textX = (dims.width - textWidth) / 2;
            page.drawRectangle({ x: 0, y: dims.height, width: dims.width, height: 24, color: headerBg });
            page.drawText(displayName, {
              x: textX, y: dims.height + 7,
              size: headerFontSize, font: headerFont, color: headerColor
            });
            mergedCount++;
          } else if (fileName.endsWith('.png')) {
            const img = await mergedPdf.embedPng(uint8);
            const dims = img.scale(1);
            const page = mergedPdf.addPage([dims.width, dims.height + 24]);
            page.drawImage(img, { x: 0, y: 0, width: dims.width, height: dims.height });
            const textWidth = headerFont.widthOfTextAtSize(displayName, headerFontSize);
            const textX = (dims.width - textWidth) / 2;
            page.drawRectangle({ x: 0, y: dims.height, width: dims.width, height: 24, color: headerBg });
            page.drawText(displayName, {
              x: textX, y: dims.height + 7,
              size: headerFontSize, font: headerFont, color: headerColor
            });
            mergedCount++;
          }
        } catch (attErr) {
          // Error handled silently
        }
      }

      const finalPdfBytes = await mergedPdf.save();
      const finalBlob = new Blob([finalPdfBytes], { type: 'application/pdf' });
      // Upload merged PDF to blob storage and open
      await uploadRfiPdfToBlob(printRfiData.Id, finalBlob, pdfFileName);
      closePrintModal();
    } catch (err) {
      showNotification('Failed to generate PDF: ' + err.message, 'error');
    } finally {
      setPrintGenerating(false);
    }
  };

  const printRFI = async () => {
    if (!editedRFI?.Id) return;
    try {
      const headers = await getAuthHeaders();
      // Fetch full RFI data from API (includes project info)
      const response = await fetch(`${API_URL}/${editedRFI.Id}`, { headers });
      const fullRFI = response.ok ? await response.json() : editedRFI;
      openPrintModal(fullRFI);
    } catch (err) {
      openPrintModal(editedRFI);
    }
  };

  const printCommunicationFlowRFIs = async () => {
    if (rfiChain.length === 0) {
      showNotification('No RFIs in communication flow to print.', 'error');
      return;
    }
    setPrintFlowGenerating(true);
    try {
      const headers = await getAuthHeaders();
      const fullRfis = await Promise.all(
        rfiChain.map(async (item) => {
          const resp = await fetch(`${API_URL}/${item.Id}`, { headers });
          return resp.ok ? await resp.json() : item;
        })
      );
      const pdfBlobs = fullRfis.map((rfi) => generateRfiPdf({ ...rfi, Attachments: [] })).filter(Boolean);
      if (pdfBlobs.length === 0) {
        throw new Error('Failed to generate PDFs');
      }
      let mergedPdf = await PDFLib.load(await pdfBlobs[0].arrayBuffer(), { ignoreEncryption: true });
      for (let i = 1; i < pdfBlobs.length; i++) {
        const nextPdf = await PDFLib.load(await pdfBlobs[i].arrayBuffer(), { ignoreEncryption: true });
        const indices = nextPdf.getPageIndices();
        const pages = await mergedPdf.copyPages(nextPdf, indices);
        pages.forEach((p) => mergedPdf.addPage(p));
      }
      const mergedBytes = await mergedPdf.save();
      const blob = new Blob([mergedBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      showNotification(`Printed ${pdfBlobs.length} RFI(s) from communication flow.`, 'success');
    } catch (err) {
      showNotification('Failed to print communication flow: ' + err.message, 'error');
    } finally {
      setPrintFlowGenerating(false);
    }
  };

  const handleGridPdfClick = async (rfiRow) => {
    try {
      const headers = await getAuthHeaders();
      // Fetch full RFI data from API (includes project info)
      const response = await fetch(`${API_URL}/${rfiRow.Id}`, { headers });
      const fullRFI = response.ok ? await response.json() : rfiRow;
      openPrintModal(fullRFI);
    } catch (err) {
      openPrintModal(rfiRow);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const getStatusColor = (status) => {
    const found = RFI_STATUSES.find(s => s.name === status);
    return found?.color || '#f5a623';
  };

  const pdfIconTemplate = (props) => {
    return (
      <div
        onClick={(e) => { e.stopPropagation(); handleGridPdfClick(props); }}
        style={{ cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}
        title={`Print ${formatRFINumber(props.RFINumber)} as PDF`}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
          <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
          <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
          <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
        </svg>
      </div>
    );
  };

  const rfiNumberTemplate = (props) => (
    <span>{formatRFINumber(props.RFINumber)}</span>
  );

  const updateRfiStatus = async (rfiId, newStatus) => {
    try {
      const rfi = rfiData.find(r => r.Id === rfiId);
      if (!rfi) return;
      if (rfi.Status === 'Closed') return;
      // Optimistically update the local state to avoid flash
      setRfiData(prev => prev.map(r => r.Id === rfiId ? { ...r, Status: newStatus } : r));
      const response = await fetch(`${API_URL}/${rfiId}`, {
        method: 'PUT',
        headers: await getAuthHeaders(),
        body: JSON.stringify({
          Title: rfi.Title,
          Status: newStatus,
          BallInCourt: rfi.BallInCourt,
          RequestedDate: rfi.RequestedDate,
          DueDate: rfi.DueDate,
          CostImpact: rfi.CostImpact,
          ScheduleImpact: rfi.ScheduleImpact,
          Priority: rfi.Priority,
          ContractSectionId: rfi.ContractSectionId,
          Question: rfi.Question,
          SuggestedAnswer: rfi.SuggestedAnswer,
          OfficialResponse: rfi.OfficialResponse,
          ResponderComments: rfi.ResponderComments ?? null,
          AnsweredBy: rfi.AnsweredBy,
          DateAnswered: rfi.DateAnswered,
          PreviousRFIId: rfi.PreviousRFIId || null,
          LinkedLetterId: rfi.LinkedLetterId || null
        })
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to update status');
      }
      await fetchRFIs(true);
    } catch (err) {
      showNotification(err.message, 'error');
      await fetchRFIs(true);
    }
  };

  const iconStyle = (color) => ({
    fontSize: '18px',
    color: color || '#666',
    textShadow: '0 0 1px rgba(0,0,0,0.4)',
    WebkitTextStroke: '0.5px rgba(0,0,0,0.25)',
    lineHeight: 1,
    flexShrink: 0
  });

  const statusCircleTemplate = (props) => {
    const color = getStatusColor(props.Status);
    const statusObj = RFI_STATUSES.find(s => s.name === props.Status);

    if (statusObj?.iconClass) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}
          title={props.Status || ''}
        >
          <span
            className={`e-icons ${statusObj.iconClass}`}
            style={iconStyle(color)}
          />
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}
        title={props.Status || ''}
      >
        <div style={{
          width: '13px', height: '13px', borderRadius: '50%',
          backgroundColor: color, border: '2px solid rgba(0,0,0,0.15)',
          flexShrink: 0, boxSizing: 'border-box'
        }} />
      </div>
    );
  };

  const statusDropdownTemplate = (props) => {
    return (
      <div onClick={(e) => e.stopPropagation()}>
        <select
          value={props.Status || ''}
          onChange={(e) => updateRfiStatus(props.Id, e.target.value)}
          style={{
            border: '1px solid #ddd', background: 'white', fontSize: '12px',
            cursor: 'pointer', padding: '4px 6px', outline: 'none',
            borderRadius: '4px', color: '#333', fontWeight: 500, width: '100%'
          }}
        >
          {RFI_STATUSES.map(s => (
            <option key={s.name} value={s.name}>{s.name}</option>
          ))}
        </select>
      </div>
    );
  };

  if (loading && rfiData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading RFIs from database...</p>
        </div>
      </div>
    );
  }

  if (error && rfiData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to connect to database: {error}</p>
          <button onClick={fetchRFIs} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className='control-pane rfi-container'>
      <div className='control-section'>
        {notification && (
          <div className={`notification-banner ${notification.type}`}>
            <span>{notification.message}</span>
            <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
          </div>
        )}
        
        <GridComponent 
          ref={gridRef}
          dataSource={rfiData} 
          height='100%'
          enableVirtualization={true}
          enableVirtualMaskRow={true}
          pageSettings={{ pageSize: 50 }}
          rowHeight={36}
          allowSorting={true} 
          editSettings={{ allowDeleting: true }}
          allowFiltering={true} 
          filterSettings={filterSettings} 
          allowGrouping={true}
          groupSettings={{ showDropArea: true, showGroupedColumn: true }}
          toolbar={toolbar}
          toolbarClick={handleToolbarClick}
          actionBegin={handleActionBegin}
          actionComplete={handleActionComplete}
          allowResizing={true}
          allowSelection={true}
          selectionSettings={{ type: 'Single' }}
          recordDoubleClick={handleRowClick}
        >
          <ColumnsDirective>
            <ColumnDirective 
              field='Id' 
              headerText='ID' 
              width='60' 
              textAlign='Right' 
              isPrimaryKey={true}
              visible={false}
            />
            <ColumnDirective 
              headerText='' 
              width='40' 
              minWidth='40' 
              template={pdfIconTemplate} 
              allowEditing={false} 
              allowFiltering={false} 
              allowSorting={false} 
              allowGrouping={false}
              textAlign='Center' 
            />
            <ColumnDirective 
              field='Status' 
              headerText='Status' 
              width='70' 
              minWidth='50'
              textAlign='Center'
              template={statusCircleTemplate}
              allowGrouping={true}
              allowFiltering={true}
              allowSorting={true}
            />
            <ColumnDirective 
              field='RFINumber' 
              headerText='RFI #' 
              width='90' 
              textAlign='Left'
              template={rfiNumberTemplate}
              allowGrouping={false}
            />
            <ColumnDirective 
              field='Title' 
              headerText='Title' 
              width='280'
              allowGrouping={false}
            />
            <ColumnDirective 
              field='ContractSectionName' 
              headerText='Contract Section' 
              width='160'
            />
            <ColumnDirective 
              field='ContractParagraphName' 
              headerText='Paragraph' 
              width='160'
            />
            <ColumnDirective 
              field='CostImpact' 
              headerText='Cost Impact' 
              width='100'
            />
            <ColumnDirective 
              field='ScheduleImpact' 
              headerText='Schedule Impact' 
              width='120'
            />
            <ColumnDirective 
              field='Priority' 
              headerText='Priority' 
              width='90'
            />
            <ColumnDirective 
              field='CreatedDate' 
              headerText='Date Created' 
              width='120'
              template={(props) => { if (!props.CreatedDate) return ''; return props.CreatedDate.split('T')[0]; }}
              textAlign='Right'
              allowGrouping={false}
            />
            <ColumnDirective 
              field='DueDate' 
              headerText='Date Due' 
              width='120'
              template={(props) => { if (!props.DueDate) return ''; return props.DueDate.split('T')[0]; }}
              textAlign='Right'
              allowGrouping={false}
            />
            <ColumnDirective 
              field='DateAnswered' 
              headerText='Date Answered' 
              width='130'
              template={(props) => { if (!props.DateAnswered) return ''; return props.DateAnswered.split('T')[0]; }}
              textAlign='Right'
              allowGrouping={false}
            />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection, Group, VirtualScroll]}/>
        </GridComponent>

        {/* Delete Confirmation Modal */}
        {deleteConfirm.show && (
          <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', zIndex: 10000
          }}>
            <div style={{
              backgroundColor: '#fff', borderRadius: '8px', padding: '24px',
              width: '420px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="#e65100">
                  <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>
                </svg>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#333' }}>Confirm Deletion</h3>
              </div>
              <p style={{ margin: '0 0 8px 0', fontSize: '14px', color: '#555' }}>
                Are you sure you want to delete RFI {deleteConfirm.records.map(r => `#${r.RFINumber}`).join(', ')}?
              </p>
              <p style={{ margin: '0 0 20px 0', fontSize: '13px', color: '#d32f2f', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="#d32f2f">
                  <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>
                </svg>
                This action cannot be undone.
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button className="cancel-btn" onClick={() => setDeleteConfirm({ show: false, records: [] })}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                  Cancel
                </button>
                <button className="cancel-btn" onClick={confirmDelete}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                  </svg>
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}

        {/* RFI Detail Modal */}
        {modalOpen && editedRFI && (
          <div className="rfi-modal-overlay" onClick={closeModal}>
            <div className={`rfi-modal${modalMaximized ? ' rfi-modal-maximized' : ''}`} onClick={(e) => e.stopPropagation()}>
              <div className="rfi-modal-window-btns">
                <button
                  className="rfi-modal-maximize"
                  onClick={() => setModalMaximized(prev => !prev)}
                  title={modalMaximized ? 'Restore' : 'Maximize'}
                >
                  {modalMaximized ? (
                    /* Restore icon (overlapping squares) */
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                      <rect x="3" y="0" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5"/>
                      <rect x="0" y="3" width="11" height="11" rx="1.5" fill="white" stroke="currentColor" strokeWidth="1.5"/>
                    </svg>
                  ) : (
                    /* Maximize icon (single square) */
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                      <rect x="1" y="1" width="12" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5"/>
                    </svg>
                  )}
                </button>
                <button className="rfi-modal-close" onClick={closeModal}>&times;</button>
              </div>
              
              {notification && (
                <div className={`notification-banner modal-notification ${notification.type}`}>
                  <span>{notification.message}</span>
                  <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
                </div>
              )}

              <div className="rfi-modal-header">
                <span className="rfi-header-title">{selectedRFI?.RFINumber ? formatRFINumber(selectedRFI.RFINumber) : 'New RFI'}</span>
              </div>

              <div className="rfi-modal-tabs">
                <button 
                  className={`tab-btn ${activeTab === 'requestor' ? 'active' : ''}`}
                  onClick={() => setActiveTab('requestor')}
                >
                  Section I - Requestor
                </button>
                <button 
                  className={`tab-btn ${activeTab === 'responder' ? 'active' : ''}`}
                  onClick={() => setActiveTab('responder')}
                >
                  Section II - Responder
                </button>
                {selectedRFI?.Id && (
                  <button 
                    className={`tab-btn ${activeTab === 'workflow' ? 'active' : ''}`}
                    onClick={() => setActiveTab('workflow')}
                  >
                    Approval Workflow
                  </button>
                )}
                {selectedRFI && (
                  <button 
                    className={`tab-btn ${activeTab === 'flow' ? 'active' : ''}`}
                    onClick={() => setActiveTab('flow')}
                  >
                    Communication Flow {rfiChain.length > 1 ? <span className="tab-badge">{rfiChain.length}</span> : null}
                  </button>
                )}
                {selectedRFI?.Id && (
                  <button 
                    className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('history'); fetchAuditTrail(selectedRFI.Id); }}
                  >
                    Audit Trail
                  </button>
                )}
              </div>

              <div className="rfi-modal-content">
                {activeTab === 'requestor' && (
                  <div className="rfi-section-content">
                    {/* Row: RFI Number | Contract Section | Paragraph */}
                    <div className="rfi-field-row">
                      <div className="rfi-field" style={{ flex: '0 0 15%' }}>
                        <label>RFI Number</label>
                        <input type="text" value={selectedRFI?.RFINumber ? formatRFINumber(selectedRFI.RFINumber) : 'Auto'} disabled />
                      </div>
                      <div className="rfi-field" style={{ flex: '0 0 42%' }}>
                        <label>Contract Section <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                        <select 
                          value={editedRFI.ContractSectionName || ''}
                          onChange={(e) => {
                            if (isClosed) return;
                            const sectionName = e.target.value;
                            setEditedRFI(prev => ({
                              ...prev,
                              ContractSectionName: sectionName,
                              ContractParagraphName: '',
                              ContractSectionId: null
                            }));
                          }}
                          disabled={isClosed}
                        >
                          <option value="">Select section</option>
                          {[...new Set(contractSections.map(cs => cs.SectionName).filter(Boolean))].sort().map(name => (
                            <option key={name} value={name}>{name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="rfi-field" style={{ flex: '0 0 42%' }}>
                        <label>Paragraph <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                        <select
                          value={editedRFI.ContractSectionId || ''}
                          onChange={(e) => {
                            if (isClosed) return;
                            const csId = e.target.value ? parseInt(e.target.value) : null;
                            const matched = contractSections.find(cs => cs.Id === csId);
                            setEditedRFI(prev => ({
                              ...prev,
                              ContractSectionId: csId,
                              ContractParagraphName: matched?.ParagraphName || ''
                            }));
                          }}
                          disabled={isClosed}
                        >
                          <option value="">Select paragraph</option>
                          {contractSections
                            .filter(cs => cs.SectionName === editedRFI.ContractSectionName)
                            .sort((a, b) => (a.ParagraphName || '').localeCompare(b.ParagraphName || ''))
                            .map(cs => (
                              <option key={cs.Id} value={cs.Id}>{cs.ParagraphName}</option>
                            ))
                          }
                        </select>
                      </div>
                    </div>

                    {/* Row: Requested By | Requested Date | Due Date */}
                    <div className="rfi-field-row">
                      <div className="rfi-field">
                        <label>Requested By <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                        <input
                          type="text"
                          value={editedRFI.BallInCourt || ''}
                          onChange={(e) => handleInputChange('BallInCourt', e.target.value)}
                          placeholder="Enter name of person who requested"
                          disabled={isClosed}
                          style={{ width: '100%', padding: '6px 8px', fontSize: '13px', border: `1px solid ${!(editedRFI.BallInCourt || '').trim() ? '#e57373' : '#ccc'}`, borderRadius: '4px', boxSizing: 'border-box', ...(isClosed && { backgroundColor: '#f5f5f5', color: '#888', cursor: 'not-allowed' }) }}
                        />
                      </div>
                      <div className="rfi-field">
                        <label>Requested Date <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                        <input 
                          type="date"
                          value={editedRFI.RequestedDate ? editedRFI.RequestedDate.split('T')[0] : (editedRFI.CreatedDate ? editedRFI.CreatedDate.split('T')[0] : '')}
                          onChange={(e) => handleInputChange('RequestedDate', e.target.value)}
                          disabled={isClosed}
                          style={isClosed ? { backgroundColor: '#f5f5f5', color: '#888', cursor: 'not-allowed' } : undefined}
                        />
                      </div>
                      <div className="rfi-field">
                        <label>Due Date <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                        <input 
                          type="date"
                          value={editedRFI.DueDate ? editedRFI.DueDate.split('T')[0] : ''}
                          onChange={(e) => handleInputChange('DueDate', e.target.value)}
                          disabled={isClosed}
                          style={isClosed ? { backgroundColor: '#f5f5f5', color: '#888', cursor: 'not-allowed' } : undefined}
                        />
                      </div>
                      <div className="rfi-field">
                        <label>Priority</label>
                        <select 
                          value={editedRFI.Priority || 'Normal'}
                          onChange={(e) => handleInputChange('Priority', e.target.value)}
                          disabled={isClosed}
                        >
                          {PRIORITY_OPTIONS.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Row: Schedule Impact | Cost Impact | Previous RFI Reference */}
                    <div className="rfi-field-row">
                      <div className="rfi-field">
                        <label>Schedule Impact</label>
                        <select 
                          value={editedRFI.ScheduleImpact || 'No'}
                          onChange={(e) => handleInputChange('ScheduleImpact', e.target.value)}
                          disabled={isClosed}
                        >
                          {SCHEDULE_IMPACT_OPTIONS.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>
                      <div className="rfi-field">
                        <label>Cost Impact</label>
                        <select 
                          value={editedRFI.CostImpact || 'Unknown'}
                          onChange={(e) => handleInputChange('CostImpact', e.target.value)}
                          disabled={isClosed}
                        >
                          {COST_IMPACT_OPTIONS.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Row: Previous RFI Reference | Letter Reference */}
                    <div className="rfi-field-row">
                      <div className="rfi-field">
                        <label>Previous RFI Reference</label>
                        <select
                          value={editedRFI.PreviousRFIId || ''}
                          onChange={(e) => handleInputChange('PreviousRFIId', e.target.value ? parseInt(e.target.value) : null)}
                          disabled={isClosed}
                        >
                          <option value="">-- None --</option>
                          {rfiData
                            .filter(r => r.Id !== selectedRFI?.Id && r.Id !== editedRFI?.Id)
                            .map(r => (
                              <option key={r.Id} value={r.Id}>
                                {formatRFINumber(r.RFINumber)} - {r.Title || 'Untitled'}
                              </option>
                            ))
                          }
                        </select>
                      </div>
                      <div className="rfi-field">
                        <label>Letter Reference</label>
                        <select
                          value={editedRFI.LinkedLetterId || ''}
                          onChange={(e) => handleInputChange('LinkedLetterId', e.target.value ? parseInt(e.target.value) : null)}
                          disabled={isClosed}
                        >
                          <option value="">-- None --</option>
                          {projectLetters
                            .filter(l => l.LetterType === 'Incoming')
                            .map(l => (
                              <option key={l.Id} value={l.Id}>
                                {l.LetterNumber} - {l.Subject || 'Untitled'}
                              </option>
                            ))
                          }
                        </select>
                      </div>
                    </div>

                    {/* Subject */}
                    <div className="rfi-field">
                      <label>Subject <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <input 
                        type="text"
                        value={editedRFI.Title || ''}
                        onChange={(e) => handleInputChange('Title', e.target.value)}
                        placeholder="Enter RFI subject"
                        disabled={isClosed}
                        style={isClosed ? { backgroundColor: '#f5f5f5', color: '#888', cursor: 'not-allowed' } : undefined}
                      />
                    </div>

                    {/* Question */}
                    <div className="rfi-field">
                      <label>Information Requested</label>
                      <div className="rte-preview-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <IsolatedTextarea
                          value={htmlToPlain(editedRFI.Question || '')}
                          onChange={(v) => handleInputChange('Question', ensureHtmlForRte(v))}
                          placeholder="No content. Add text directly or click Expand to edit."
                          rows={5}
                          noResize
                          disabled={isClosed}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => !isClosed && setEditorPanel({ open: true, field: 'Question', label: 'Information Requested', openKey: Date.now() })}
                            className="rte-preview-expand-btn"
                            title="Open full editor for Information Requested"
                            disabled={isClosed}
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>
                            </svg>
                            Expand Editor
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Suggested Answer */}
                    <div className="rfi-field">
                      <label>Suggested Answer</label>
                      <div className="rte-preview-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <IsolatedTextarea
                          value={htmlToPlain(editedRFI.SuggestedAnswer || '')}
                          onChange={(v) => handleInputChange('SuggestedAnswer', ensureHtmlForRte(v))}
                          placeholder="No content. Add text directly or click Expand to edit."
                          rows={5}
                          noResize
                          disabled={isClosed}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => !isClosed && setEditorPanel({ open: true, field: 'SuggestedAnswer', label: 'Suggested Answer', openKey: Date.now() })}
                            className="rte-preview-expand-btn"
                            title="Open full editor for Suggested Answer"
                            disabled={isClosed}
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>
                            </svg>
                            Expand Editor
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Attachments from Requestor */}
                    {renderAttachmentGrid('Requestor')}
                  </div>
                )}

                {activeTab === 'responder' && (
                  <div className="rfi-section-content">
                    {/* Approver Response (unified responder field – used for PDF "20. Response" print) */}
                    <div className="rfi-field" style={{ marginBottom: '16px' }}>
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>
                        Approver Response {canCloseRfi && <span style={{ color: '#c62828', fontSize: '11px' }}>(required when closing RFI)</span>}
                      </label>
                      <div className="rte-preview-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <IsolatedTextarea
                          value={htmlToPlain(editedRFI.ResponderComments || '')}
                          onChange={(v) => handleInputChange('ResponderComments', ensureHtmlForRte(v))}
                          placeholder="No content. Add comments when closing RFI or click Expand to edit."
                          rows={3}
                          noResize
                          disabled={responderFieldsBlocked}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'nowrap' }}>
                          <span style={{ fontSize: '12px', color: '#666', flex: '1 1 auto', minWidth: 0 }}>
                            Add your decision notes. Required when closing RFI. Use Expand for rich formatting.
                          </span>
                          <button
                            onClick={() => !responderFieldsBlocked && setEditorPanel({ open: true, field: 'ResponderComments', label: 'Approver Response', openKey: Date.now() })}
                            className="rte-preview-expand-btn"
                            title="Open full editor for Approver Response"
                            disabled={responderFieldsBlocked}
                            style={{ flexShrink: 0 }}
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>
                            </svg>
                            Expand Editor
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Attachments from Responder */}
                    {renderAttachmentGrid('Responder')}

                    {/* Answered By | Date Answered */}
                    <div className="rfi-field-row" style={{ marginTop: '16px' }}>
                      <div className="rfi-field">
                        <label>Answered By {canCloseRfi && <span style={{ color: '#c62828', fontSize: '11px' }}>(required when closing RFI)</span>}</label>
                        <input
                          type="text"
                          value={editedRFI.AnsweredBy || ''}
                          onChange={(e) => handleInputChange('AnsweredBy', e.target.value)}
                          placeholder="Enter name of person who answered"
                          disabled={responderFieldsBlocked}
                          style={{ width: '100%', padding: '6px 8px', fontSize: '13px', border: `1px solid ${canCloseRfi && !(editedRFI.AnsweredBy || '').trim() ? '#e57373' : '#ccc'}`, borderRadius: '4px', boxSizing: 'border-box', ...(responderFieldsBlocked && { backgroundColor: '#f5f5f5', color: '#888', cursor: 'not-allowed' }) }}
                        />
                      </div>
                      <div className="rfi-field">
                        <label>Date Answered {canCloseRfi && <span style={{ color: '#c62828', fontSize: '11px' }}>(required when closing RFI)</span>}</label>
                        <input 
                          type="date"
                          value={editedRFI.DateAnswered ? editedRFI.DateAnswered.split('T')[0] : ''}
                          onChange={(e) => handleInputChange('DateAnswered', e.target.value || null)}
                          disabled={responderFieldsBlocked}
                          style={{
                            ...(responderFieldsBlocked && { backgroundColor: '#f5f5f5', color: '#888', cursor: 'not-allowed' }),
                            ...(!responderFieldsBlocked && canCloseRfi && !editedRFI.DateAnswered && { border: '1px solid #e57373' }),
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'workflow' && selectedRFI?.Id && (
                  <div className="rfi-section-content">
                    <ApprovalWorkflowPanel
                      projectId={projectId}
                      entityType="RFI"
                      entityId={selectedRFI.Id}
                      refreshTrigger={workflowRefreshTrigger}
                      onStatusChange={(newStatus) => {
                        const rfiStatus = (newStatus === 'Closed' || newStatus === 'Approved') ? 'Closed' : newStatus;
                        setEditedRFI(prev => prev ? { ...prev, Status: rfiStatus } : null);
                        fetchRFIs();
                        fetchWorkflow();
                        setWorkflowRefreshTrigger(t => t + 1);
                      }}
                    />
                  </div>
                )}

                {activeTab === 'workflow' && !selectedRFI?.Id && (
                  <div style={{ padding: '24px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                    Save the RFI first to use the approval workflow.
                  </div>
                )}

                {activeTab === 'history' && selectedRFI?.Id && (
                  <div style={{ padding: '0' }}>
                    <div style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: '10px 14px', background: '#f8f9fa', borderRadius: '6px', marginBottom: '12px',
                      border: '1px solid #e0e0e0',
                    }}>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: '#333' }}>
                        Audit Trail
                        <span style={{ marginLeft: '8px', fontSize: '11px', fontWeight: 400, color: '#999' }}>
                          ({auditTrail.length} {auditTrail.length === 1 ? 'entry' : 'entries'})
                        </span>
                      </div>
                      <button
                        onClick={() => fetchAuditTrail(selectedRFI.Id)}
                        style={{
                          padding: '4px 10px', fontSize: '11px', borderRadius: '4px', cursor: 'pointer',
                          border: '1px solid #ccc', background: '#fff', color: '#555', fontWeight: 500,
                        }}
                      >
                        Refresh
                      </button>
                    </div>

                    {auditLoading && (
                      <div style={{ padding: '20px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                        Loading audit trail...
                      </div>
                    )}

                    {!auditLoading && auditTrail.length === 0 && (
                      <div style={{ padding: '20px', textAlign: 'center', color: '#999', fontSize: '13px', fontStyle: 'italic' }}>
                        No audit entries recorded yet.
                      </div>
                    )}

                    {!auditLoading && auditTrail.length > 0 && (
                      <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
                        {auditTrail.map((entry, idx) => {
                          const actionColors = {
                            Created: '#388e3c', Updated: '#1976d2', Submitted: '#1565c0',
                            Approved: '#388e3c', Rejected: '#c62828', Deleted: '#d32f2f',
                            WorkflowStarted: '#1565c0', WorkflowApproved: '#388e3c',
                            WorkflowRejected: '#c62828', WorkflowCancelled: '#757575',
                            StepApproved: '#388e3c', StepRejected: '#c62828',
                          };
                          const actionColor = actionColors[entry.Action] || '#555';
                          return (
                            <div key={entry.Id} style={{
                              padding: '10px 14px',
                              borderBottom: idx < auditTrail.length - 1 ? '1px solid #f0f0f0' : 'none',
                              fontSize: '13px',
                            }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                                <span style={{
                                  fontSize: '11px', fontWeight: 600, padding: '2px 8px',
                                  borderRadius: '10px', color: '#fff', background: actionColor,
                                  textTransform: 'uppercase', letterSpacing: '0.3px',
                                }}>
                                  {entry.Action}
                                </span>
                                {entry.Source === 'Workflow' && (
                                  <span style={{
                                    fontSize: '10px', padding: '1px 5px', borderRadius: '3px',
                                    background: '#e3f2fd', color: '#1565c0', fontWeight: 500,
                                  }}>
                                    Workflow
                                  </span>
                                )}
                                <span style={{ fontSize: '12px', color: '#555', fontWeight: 500 }}>
                                  {entry.PerformedBy}
                                </span>
                                <span style={{ fontSize: '11px', color: '#aaa', marginLeft: 'auto' }}>
                                  {new Date(entry.CreatedDate).toLocaleString()}
                                </span>
                              </div>
                              {entry.Details && (
                                <div style={{ fontSize: '12px', color: '#666', marginTop: '2px', lineHeight: '1.4' }}>
                                  {entry.Details}
                                </div>
                              )}
                              {entry.FieldChanges && entry.FieldChanges.length > 0 && (
                                <div style={{ marginTop: '6px' }}>
                                  <table style={{ width: '100%', fontSize: '11px', borderCollapse: 'collapse' }}>
                                    <thead>
                                      <tr style={{ background: '#f5f7fa' }}>
                                        <th style={{ padding: '4px 8px', textAlign: 'left', fontWeight: 600, color: '#555', borderBottom: '1px solid #e0e0e0' }}>Field</th>
                                        <th style={{ padding: '4px 8px', textAlign: 'left', fontWeight: 600, color: '#555', borderBottom: '1px solid #e0e0e0' }}>From</th>
                                        <th style={{ padding: '4px 8px', textAlign: 'left', fontWeight: 600, color: '#555', borderBottom: '1px solid #e0e0e0' }}>To</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {entry.FieldChanges.map((fc, i) => (
                                        <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#fafbfc' }}>
                                          <td style={{ padding: '3px 8px', color: '#333', fontWeight: 500 }}>{fc.field}</td>
                                          <td style={{ padding: '3px 8px', color: '#c62828', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{String(fc.from)}</td>
                                          <td style={{ padding: '3px 8px', color: '#388e3c', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{String(fc.to)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'flow' && (
                  <div className="rfi-section-content">
                    <div className="letter-flow-log">
                      {(() => {
                        const fmtDate = (d) => {
                          if (!d) return '—';
                          const dt = new Date(d);
                          return dt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
                        };
                        if (rfiChain.length === 0) {
                          return <p style={{ color: '#888', textAlign: 'center', padding: '40px 0' }}>No linked RFIs found.</p>;
                        }
                        return rfiChain.map((item, idx) => {
                          const isLast = idx === rfiChain.length - 1;
                          const isCurrent = item.Id === editedRFI?.Id;
                          const rfiDue = item.DueDate ? new Date(item.DueDate) : null;
                          const rfiAnswered = item.DateAnswered ? new Date(item.DateAnswered) : null;
                          const rfiLate = rfiDue && rfiAnswered && rfiAnswered > rfiDue;
                          const rfiOverdue = rfiDue && !rfiAnswered && new Date() > rfiDue;

                          return (
                            <div key={item.Id} className={`flow-item ${isLast ? 'current' : ''}`}>
                              <div className="flow-connector">
                                <div className="flow-dot rfi" />
                                {!isLast && <div className="flow-line" />}
                              </div>
                              <div
                                className={`flow-card ${isCurrent ? 'flow-card-active' : ''}`}
                                onDoubleClick={() => {
                                  if (!isCurrent) {
                                    const target = rfiData.find(r => r.Id === item.Id);
                                    if (target) {
                                      setSelectedRFI(target);
                                      setEditedRFI({ ...target });
                                      fetchRfiChain(target.Id);
                                    }
                                  }
                                }}
                                style={{ cursor: !isCurrent ? 'pointer' : undefined }}
                                title={!isCurrent ? 'Double-click to open this RFI' : ''}
                              >
                                <div className="flow-card-header" style={{ paddingBottom: '6px', borderBottom: '1px solid #eee' }}>
                                  <span className="flow-type-badge rfi">
                                    {item.ProjectCompanyName || 'RFI'}
                                  </span>
                                  <span className="flow-number">RFI-{String(item.RFINumber).padStart(3, '0')}</span>
                                  <span className="flow-status">{item.Status}</span>
                                  {isLast && <span className="flow-current-tag">Latest</span>}
                                </div>
                                <div className="flow-card-dates">
                                  <span className="flow-date"><strong>Transmittal Date:</strong> {fmtDate(item.RequestedDate)}</span>
                                  <span className="flow-date"><strong>Response Due Date:</strong> {fmtDate(item.DueDate)}</span>
                                  <span className={`flow-date ${rfiLate ? 'late' : ''} ${rfiOverdue ? 'overdue' : ''}`}>
                                    <strong>Response Received Date:</strong> {fmtDate(item.DateAnswered)}
                                    {rfiLate && <span className="flow-late-flag" title="Response was received after the due date"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg> Late</span>}
                                    {rfiOverdue && <span className="flow-overdue-flag" title="Response is overdue"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg> Overdue</span>}
                                  </span>
                                </div>
                                <div className="flow-card-body">
                                  <span className="flow-subject">{item.Title || 'No subject'}</span>
                                </div>
                                {item.LinkedLetterNumber && (
                                  <div className="flow-card-ref" style={{ fontSize: '11px', color: '#666', padding: '4px 12px 8px' }}>
                                    Linked Letter: LTR-{String(item.LinkedLetterNumber).padStart(3, '0')}
                                  </div>
                                )}
                                {item.PdfUrl && (
                                  <div className="flow-card-doc" onClick={(e) => { e.stopPropagation(); window.open(item.PdfUrl, '_blank'); }} title="View RFI Document">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                                      <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
                                      <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
                                      <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
                                    </svg>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </div>
                )}
              </div>

              {/* Tracking: Last modified by / when — visible on both tabs */}
              {selectedRFI?.Id && (
                <div style={{ padding: '0 20px 12px 20px' }}>
                  <div className="rfi-field-row">
                    <div className="rfi-field">
                      <label style={{ fontSize: '11px', color: '#888' }}>Last Modified By</label>
                      <input type="text" value={editedRFI.ModifiedBy || ''} disabled style={{ fontSize: '12px', color: '#888', background: '#f5f5f5' }} />
                    </div>
                    <div className="rfi-field">
                      <label style={{ fontSize: '11px', color: '#888' }}>Last Modified Date</label>
                      <input type="text" value={editedRFI.ModifiedDate ? formatDate(editedRFI.ModifiedDate) : ''} disabled style={{ fontSize: '12px', color: '#888', background: '#f5f5f5' }} />
                    </div>
                  </div>
                </div>
              )}

              <div className="rfi-modal-footer">
                {selectedRFI?.Id && (editedRFI?.Status === 'Draft' && !(workflow && ['InProgress', 'Pending'].includes(workflow?.Status))) && (
                  <div className="ecr-workflow-group" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <button type="button" className="save-btn" onClick={() => setShowWorkflowDialog(true)} disabled={saving}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <line x1="22" y1="2" x2="11" y2="13"></line>
                        <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                      </svg>
                      Start Workflow
                    </button>
                  </div>
                )}
                {selectedRFI?.Id && activeTab !== 'flow' && (
                  <button className="print-btn" onClick={printRFI} title="Print RFI as PDF">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M19 8H5C3.34 8 2 9.34 2 11V17H6V21H18V17H22V11C22 9.34 20.66 8 19 8ZM16 19H8V14H16V19ZM19 12C18.45 12 18 11.55 18 11C18 10.45 18.45 10 19 10C19.55 10 20 10.45 20 11C20 11.55 19.55 12 19 12ZM18 3H6V7H18V3Z"/>
                    </svg>
                    Print PDF
                  </button>
                )}
                {selectedRFI?.Id && activeTab === 'flow' && (
                  <button
                    className="print-btn"
                    onClick={printCommunicationFlowRFIs}
                    disabled={printFlowGenerating || rfiChain.length === 0}
                    title="Print all RFIs in communication flow (excluding attachments)"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M19 8H5C3.34 8 2 9.34 2 11V17H6V21H18V17H22V11C22 9.34 20.66 8 19 8ZM16 19H8V14H16V19ZM19 12C18.45 12 18 11.55 18 11C18 10.45 18.45 10 19 10C19.55 10 20 10.45 20 11C20 11.55 19.55 12 19 12ZM18 3H6V7H18V3Z"/>
                    </svg>
                    {printFlowGenerating ? 'Generating...' : 'Print Communication Flow RFIs'}
                  </button>
                )}
                {canCloseRfi && activeTab === 'responder' && (
                  <div className="ecr-workflow-group" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <button type="button" className="save-btn ecr-btn-approve" onClick={handleCloseRFI} disabled={saving}>
                      {saving ? '...' : (
                        <>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polyline points="20 6 9 17 4 12"></polyline>
                          </svg>
                          Close RFI
                        </>
                      )}
                    </button>
                  </div>
                )}
                <div style={{ flex: 1 }}></div>
                <button className="cancel-btn" onClick={closeModal}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                  Cancel
                </button>
                <button 
                  className="save-btn" 
                  onClick={() => saveRFI(false)}
                  disabled={saving || isClosed}
                >
                  {saving ? (
                    'Saving...'
                  ) : (
                    <>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M17 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm2 16H5V5h11.17L19 7.83V19zm-7-7c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zM6 6h9v4H6z"/>
                      </svg>
                      {selectedRFI?.Id ? 'Save' : 'Create'}
                    </>
                  )}
                </button>
                {selectedRFI?.Id && (
                  <button 
                    className="save-btn" 
                    onClick={() => saveRFI(true)}
                    disabled={saving || isClosed}
                  >
                    {saving ? (
                      'Saving...'
                    ) : (
                      <>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M17 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm2 16H5V5h11.17L19 7.83V19zm-7-7c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zM6 6h9v4H6z"/>
                        </svg>
                        Save and Close
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Rich Text Full Editor Modal */}
        {editorPanel.open && editedRFI && (
          <SyncfusionRichTextEditorModal
            key={`rte-${editorPanel.field}-${editorPanel.openKey || 0}`}
            isOpen={editorPanel.open}
            label={editorPanel.label}
            value={ensureHtmlForRte(rteFieldsLatestRef.current[editorPanel.field] ?? editedRFI[editorPanel.field] ?? '')}
            onChange={(val) => handleInputChange(editorPanel.field, val)}
            onClose={() => setEditorPanel({ open: false, field: null, label: '' })}
          />
        )}

        {/* Print Options Modal */}
        {printModalOpen && printRfiData && (() => {
          const reqAtts = orderedAttachments.filter(a => a.AttachmentType === 'Requestor');
          const resAtts = orderedAttachments.filter(a => a.AttachmentType === 'Responder');
          const renderAttRow = (att) => {
            const globalIdx = orderedAttachments.findIndex(a => a.Id === att.Id);
            return (
              <div key={att.Id} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '5px 0', borderBottom: '1px solid #f5f5f5' }}>
                <input
                  type="checkbox"
                  checked={selectedAttachments.includes(att.Id)}
                  onChange={() => toggleAttachmentSelection(att.Id)}
                  style={{ width: '15px', height: '15px', accentColor: '#1976d2', flexShrink: 0 }}
                />
                <svg width="14" height="14" viewBox="0 0 24 24" fill="#666" style={{ flexShrink: 0 }}>
                  <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2ZM16 18H8V16H16V18ZM16 14H8V12H16V14ZM13 9V3.5L18.5 9H13Z"/>
                </svg>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '13px' }}>
                  {att.FileName}
                </span>
                <button
                  onClick={() => moveAttachment(globalIdx, -1)}
                  disabled={globalIdx === 0}
                  title="Move up"
                  style={{
                    border: 'none', background: 'none', cursor: globalIdx === 0 ? 'default' : 'pointer',
                    opacity: globalIdx === 0 ? 0.25 : 0.7, padding: '2px', lineHeight: 1, fontSize: '16px', color: '#333'
                  }}
                >&#9650;</button>
                <button
                  onClick={() => moveAttachment(globalIdx, 1)}
                  disabled={globalIdx === orderedAttachments.length - 1}
                  title="Move down"
                  style={{
                    border: 'none', background: 'none', cursor: globalIdx === orderedAttachments.length - 1 ? 'default' : 'pointer',
                    opacity: globalIdx === orderedAttachments.length - 1 ? 0.25 : 0.7, padding: '2px', lineHeight: 1, fontSize: '16px', color: '#333'
                  }}
                >&#9660;</button>
              </div>
            );
          };
          return (
          <div className="rfi-modal-overlay" style={{ zIndex: 1100 }} onClick={closePrintModal}>
            <div className="rfi-modal rfi-modal-compact" onClick={(e) => e.stopPropagation()}>
              <div className="rfi-modal-window-btns">
                <button className="rfi-modal-close" onClick={closePrintModal}>&times;</button>
              </div>
              <div className="rfi-modal-header">
                <h2 style={{ margin: 0, fontSize: '16px' }}>
                  Print {formatRFINumber(printRfiData.RFINumber)} — Include Attachments
                </h2>
              </div>
              <div style={{ padding: '16px 20px' }}>
                {orderedAttachments.length === 0 ? (
                  <p style={{ color: '#888', margin: '8px 0' }}>No attachments available for this RFI.</p>
                ) : (
                  <>
                    <div style={{ marginBottom: '12px', paddingBottom: '8px', borderBottom: '1px solid #eee', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '13px' }}>
                        <input
                          type="checkbox"
                          checked={selectedAttachments.length === orderedAttachments.length}
                          onChange={toggleAllAttachments}
                          style={{ width: '16px', height: '16px', accentColor: '#1976d2' }}
                        />
                        Select All ({orderedAttachments.length})
                      </label>
                      <span style={{ fontSize: '11px', color: '#999' }}>Use arrows to reorder</span>
                    </div>

                    {/* Requestor Attachments */}
                    {reqAtts.length > 0 && (
                      <div style={{ marginBottom: '12px' }}>
                        <div style={{
                          fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px',
                          color: '#1976d2', padding: '6px 0 4px', borderBottom: '2px solid #1976d2', marginBottom: '4px'
                        }}>
                          Requestor Attachments ({reqAtts.length})
                        </div>
                        {reqAtts.map(renderAttRow)}
                      </div>
                    )}

                    {/* Responder Attachments */}
                    {resAtts.length > 0 && (
                      <div>
                        <div style={{
                          fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px',
                          color: '#e65100', padding: '6px 0 4px', borderBottom: '2px solid #e65100', marginBottom: '4px'
                        }}>
                          Responder Attachments ({resAtts.length})
                        </div>
                        {resAtts.map(renderAttRow)}
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="rfi-modal-footer">
                <div style={{ flex: 1 }}></div>
                <button className="cancel-btn" onClick={closePrintModal} disabled={printGenerating}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                  Cancel
                </button>
                <button className="save-btn" onClick={confirmPrint} disabled={printGenerating}>
                  {printGenerating ? (
                    <span>Generating PDF...</span>
                  ) : (
                    <>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M19 8H5C3.34 8 2 9.34 2 11V17H6V21H18V17H22V11C22 9.34 20.66 8 19 8ZM16 19H8V14H16V19ZM19 12C18.45 12 18 11.55 18 11C18 10.45 18.45 10 19 10C19.55 10 20 10.45 20 11C20 11.55 19.55 12 19 12ZM18 3H6V7H18V3Z"/>
                      </svg>
                      Print PDF
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
          );
        })()}
      </div>

      <ApprovalWorkflowDialog
        isOpen={showWorkflowDialog}
        onClose={() => setShowWorkflowDialog(false)}
        projectId={projectId}
        entityType="RFI"
        entityId={selectedRFI?.Id}
        entityLabel={selectedRFI ? formatRFINumber(selectedRFI.RFINumber) : ''}
        onWorkflowStarted={() => {
          setEditedRFI(prev => prev ? { ...prev, Status: 'Under Review' } : null);
          fetchRFIs();
          fetchWorkflow();
          setWorkflowRefreshTrigger(t => t + 1);
          setActiveTab('workflow');
          showNotification('Approval workflow started. Approvers have been notified.', 'success');
        }}
      />
    </div>
  );
}

export default RFI;
