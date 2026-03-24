import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection, Group, VirtualScroll } from '@syncfusion/ej2-react-grids';
import { TreeGridComponent, ColumnsDirective as TreeColumnsDirective, ColumnDirective as TreeColumnDirective, Inject as TreeInject, Sort as TreeSort, Filter as TreeFilter, Resize as TreeResize, Selection as TreeSelection } from '@syncfusion/ej2-react-treegrid';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import { RichTextEditorComponent, Inject as RTEInject, HtmlEditor, Toolbar as RTEToolbar, Link as RTELink, QuickToolbar as RTEQuickToolbar } from '@syncfusion/ej2-react-richtexteditor';
import { sanitizeHtml } from '../utils/sanitize';
import ApprovalWorkflowDialog from './ApprovalWorkflowDialog';
import ApprovalWorkflowPanel from './ApprovalWorkflowPanel';
import WorkflowHistoryPanel from './WorkflowHistoryPanel';
import DocumentApprovalModal from './DocumentApprovalModal';
import DocumentAssignUserModal from './DocumentAssignUserModal';
import PDFViewer from './PDFViewer';
import UserAvatar from './UserAvatar';
import './RFI.css';
import './Documents.css';
import API_BASE_URL from '../config/api';
import { getAuthHeaders, getAuthHeadersMultipart } from '../utils/auth';

const DOCUMENTS_API = `${API_BASE_URL}/api/documents`;
const DOCUMENT_TYPES_API = `${API_BASE_URL}/api/document-types`;
const GROUPS_API = `${API_BASE_URL}/api/groups`;
const SUBMITTALS_API = `${API_BASE_URL}/api/submittals`;
const SUBMITTAL_DOCS_API = `${API_BASE_URL}/api/submittal-documents`;
const SUBMITTAL_STATUSES_API = `${API_BASE_URL}/api/submittal-workflow-status`;
const RETURN_STATUSES_API = `${API_BASE_URL}/api/submittal-statuses`;
const DOC_STATUS_API = `${API_BASE_URL}/api/document-status`;
const ECRS_API = `${API_BASE_URL}/api/ecrs`;
const WORKFLOWS_API = `${API_BASE_URL}/api/workflows`;

const DOC_ICON_OPTIONS = [
  { value: 'draft', label: 'Draft', iconClass: 'e-edit' },
  { value: 'waiting', label: 'Waiting', iconClass: 'e-clock' },
  { value: 'review', label: 'Under Review', iconClass: 'e-description' },
  { value: 'check', label: 'Closed', iconClass: 'e-circle-check' },
];

const SUBMITTAL_ICON_OPTIONS = [
  { value: 'check', label: 'Check', iconClass: 'e-circle-check' },
  { value: 'warning', label: 'Warning', iconClass: 'e-warning' },
  { value: 'error', label: 'Error', iconClass: 'e-circle-close' },
  { value: 'clock', label: 'Clock', iconClass: 'e-clock' },
];

function RichTextPreview({ value, label, onExpand }) {
  const isEmpty = !value || value.replace(/<[^>]*>/g, '').trim() === '';
  return (
    <div className="rte-preview-wrapper">
      <div className="rte-preview-box">
        {isEmpty ? (
          <span className="rte-preview-empty">No content. Click Expand to edit.</span>
        ) : (
          <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(value) }} />
        )}
      </div>
      <button onClick={onExpand} className="rte-preview-expand-btn" title={`Open full editor for ${label}`}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
          <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>
        </svg>
        Expand Editor
      </button>
    </div>
  );
}

function RichTextEditorModal({ isOpen, label, value, onChange, onClose }) {
  const rteRef = useRef(null);
  const [maximized, setMaximized] = useState(false);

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
            <button onClick={() => setMaximized(prev => !prev)} className="rte-modal-header-btn" title={maximized ? 'Restore' : 'Maximize'}>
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

const REVISION_CAUSE_OPTIONS = ['Internal', 'Customer', 'Vendor'];
const REVISION_DOC_TYPE_OPTIONS = ['Change Order', 'RFI', 'Customer Letter', 'NCR'];
const EFFECT_ANALYSIS_OPTIONS = ['Scrap and Replace', 'Modify', 'Use As-Is'];
const PROJECT_PHASE_OPTIONS = ['In Design', 'In Construction', 'In Installation', 'Installed'];
const YES_NO_OPTIONS = ['Yes', 'No'];
const PRIORITY_OPTIONS = ['Low', 'Normal', 'High', 'Urgent'];

/** Returns { PriceChange, ScheduleChange } to pre-fill per approved matrix, or null when effect is incomplete. */
function getCommercialFromEffect(phase, itemsUnderConstruction, itemsManufactured, itemsDelivered) {
  if (phase === 'In Design') {
    return { PriceChange: 'No', ScheduleChange: 'No' };
  }
  const a = itemsUnderConstruction || '';
  const b = itemsManufactured || '';
  const c = itemsDelivered || '';
  const hasScrap = [a, b, c].some(v => v === 'Scrap and Replace');
  const hasModify = [a, b, c].some(v => v === 'Modify');
  const allUseAsIs = [a, b, c].every(v => v === 'Use As-Is');
  // In Construction: Scrap → Yes/Yes; Use As-Is or Modify → No/No; else incomplete
  if (phase === 'In Construction') {
    if (hasScrap) return { PriceChange: 'Yes', ScheduleChange: 'Yes' };
    if (allUseAsIs || hasModify) return { PriceChange: 'No', ScheduleChange: 'No' };
    return null;
  }
  // In Installation and Installed (same logic): Use As-Is → No/No; Scrap or Modify → Yes/Yes
  if (phase === 'In Installation' || phase === 'Installed') {
    if (allUseAsIs) return { PriceChange: 'No', ScheduleChange: 'No' };
    if (hasScrap || hasModify) return { PriceChange: 'Yes', ScheduleChange: 'Yes' };
    return null;
  }
  return null;
}

/** No longer used for mandatory commercial; all scenarios auto-fill per matrix. Kept for any legacy callers. */
function isModifyNoScrap() {
  return false;
}

const DEFAULT_REVISION_FORM = {
  RevisionType: 'drawingCorrection',
  RevisionCause: '',
  RevisionDocType: '',
  RevisionDocNumber: '',
  RevisionHours: 0,
  RevisionDescription: '',
  ItemsUnderConstruction: '',
  ItemsManufactured: '',
  ItemsDelivered: '',
  ProjectPhase: '',
  PriceChange: '',
  ScheduleChange: '',
  RevisionPriority: 'Normal'
};

/** Defaults for create mode (Released doc): all fields locked, valid so Create Revision passes validation */
/** Non–document-linkable EVA task types: fixed catalog values (server normalizes the same). */
const EVA_PLACEHOLDER_GROUP_NUMBER = '00000';
const EVA_NON_LINKABLE_DOC_NUMBER = '000';

const DEFAULT_CREATE_REVISION_FORM = {
  ...DEFAULT_REVISION_FORM,
  ProjectPhase: 'In Design',
  ItemsUnderConstruction: 'Use As-Is',
  ItemsManufactured: 'Use As-Is',
  ItemsDelivered: 'Use As-Is',
  PriceChange: 'No',
  ScheduleChange: 'No',
  RevisionPriority: 'Normal'
};

function Documents({ projectId, documentNumberPrefix: projectDocumentNumberPrefix, documentUrlParams, onClearDocumentUrlParams, onNavigateToEcr, onOpenPdfViewer }) {
  const [showSubmittalModal, setShowSubmittalModal] = useState(false);
  const [selectedDocuments, setSelectedDocuments] = useState([]);
  const [selectedSubmittalItem, setSelectedSubmittalItem] = useState(null);
  const [documentTypes, setDocumentTypes] = useState([]);
  const [groups, setGroups] = useState([]);
  const [notification, setNotification] = useState(null);
  const [showReleaseModal, setShowReleaseModal] = useState(false);
  const [releaseRecord, setReleaseRecord] = useState(null);
  const [releaseModalHasPendingPdf, setReleaseModalHasPendingPdf] = useState(false);
  const [releaseModalTab, setReleaseModalTab] = useState('current');
  const [showApprovalWorkflowDialog, setShowApprovalWorkflowDialog] = useState(false);
  const [documentForApprovalWorkflow, setDocumentForApprovalWorkflow] = useState(null);
  const [openDocumentApprovalModal, setOpenDocumentApprovalModal] = useState(null);
  const [viewRejectionModal, setViewRejectionModal] = useState(null);
  const [rejectionMarkupJson, setRejectionMarkupJson] = useState(null);
  const [submittalStatusColors, setSubmittalStatusColors] = useState({});
  const [returnStatusColors, setReturnStatusColors] = useState({});
  const [docStatusIcons, setDocStatusIcons] = useState({});
  const [submittalStatusIcons, setSubmittalStatusIcons] = useState({});
  const [returnStatusIcons, setReturnStatusIcons] = useState({});
  const [submittalsData, setSubmittalItemsData] = useState([]);
  const [showObsolete, setShowObsolete] = useState(false);
  const [showTaskColumns, setShowTaskColumns] = useState(true);
  const [showTasks, setShowTasks] = useState(true);
  const [showRevisionModal, setShowRevisionModal] = useState(false);
  const [revisionModalMode, setRevisionModalMode] = useState(null);
  const [revisionRecord, setRevisionRecord] = useState(null);
  const [revisionFormData, setRevisionFormData] = useState({ ...DEFAULT_REVISION_FORM });
  const [revisionEditorOpen, setRevisionEditorOpen] = useState(false);
  const [showEcrChooser, setShowEcrChooser] = useState(false);
  const [ecrChooserDoc, setEcrChooserDoc] = useState(null);
  const [gridSelectionSummary, setGridSelectionSummary] = useState({ count: 0, singleStatus: null, hasInProgress: false, hasAssigned: false, hasEva: false, hasNonLinkableTask: false, singleDocTypeId: null });
  const isEditingRef = useRef(false);
  const toolbarRef = useRef(null);
  const [showAssignUserModal, setShowAssignUserModal] = useState(false);
  const [documentsForAssignUser, setDocumentsForAssignUser] = useState([]);
  const [documentData, setDocumentData] = useState([]);
  const evaLookupProjectId = useMemo(() => {
    if (projectId != null && projectId !== '') {
      const n = Number(projectId);
      return Number.isNaN(n) ? null : n;
    }
    if (!documentData?.length) return null;
    const ids = [...new Set(documentData.map((d) => d.ProjectId).filter((id) => id != null))];
    return ids.length === 1 ? Number(ids[0]) : null;
  }, [projectId, documentData]);
  const [isLoadingDocuments, setIsLoadingDocuments] = useState(true);
  const [revisionEditableStatusIds, setRevisionEditableStatusIds] = useState([]);
  const gridRef = useRef(null);
  const gridWrapRef = useRef(null);
  const [gridHeight, setGridHeight] = useState('100%');
  const groupsRef = useRef([]);
  const documentTypesRef = useRef([]);
  const evaLookupsRef = useRef({ taskTypes: [], wbsItems: [] });
  const editControlsRef = useRef({ group: null, docNumber: null, docType: null });
  /** Which project Id the EVA cache was loaded for; null if empty or invalidated. */
  const evaLookupsForProjectIdRef = useRef(null);
  /** Latest resolved EVA lookup project (for discarding stale effect fetches after project change). */
  const evaLookupProjectIdRef = useRef(evaLookupProjectId);
  const scrollPositionRef = useRef(null);
  const initialLoadRef = useRef(true);
  const prevDataSignatureRef = useRef(null);
  const collapsedGroupsRef = useRef([]);
  const openedApprovalFromUrlRef = useRef(null);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  // Normalize document status for comparison (trim, collapse spaces)
  const normalizeDocStatus = (s) => (s || '').trim().replace(/\s+/g, ' ');

  // Update toolbar-driving selection summary from grid selection (rowSelected, rowDeselected, dataBound)
  const updateGridSelectionSummary = useCallback(() => {
    if (!gridRef.current) return;
    if (isEditingRef.current) return;
    const selected = gridRef.current.getSelectedRecords() || [];
    const count = selected.length;
    const singleStatus = count === 1 && selected[0]
      ? normalizeDocStatus(selected[0].DocumentStatus)
      : null;
    const hasInProgress = selected.some(r => normalizeDocStatus(r.DocumentStatus) === 'In Progress');
    const hasAssigned = selected.some(r => r.ResourceMemberId != null && r.ResourceMemberId > 0);
    const hasEva = selected.some(r =>
      (r.TaskTypeId != null && r.TaskTypeId !== '') || (r.WBSId != null && r.WBSId !== '')
    );
    const hasNonLinkableTask = selected.some(r => r.DocTypeId === 'TASK');
    const singleDocTypeId = count === 1 && selected[0] ? selected[0].DocTypeId : null;
    setGridSelectionSummary({ count, singleStatus, hasInProgress, hasAssigned, hasEva, hasNonLinkableTask, singleDocTypeId });
  }, []);

  // Save current grid visual state (scroll position + collapsed groups)
  const saveGridState = useCallback(() => {
    if (!gridRef.current) return;
    const content = gridRef.current.getContent();
    if (content) {
      scrollPositionRef.current = content.scrollTop;
    }
    const collapsed = [];
    const captionRows = gridRef.current.element?.querySelectorAll('.e-groupcaptionrow');
    if (captionRows) {
      captionRows.forEach(row => {
        if (row.querySelector('.e-recordpluscollapse')) {
          const cell = row.querySelector('.e-groupcaption');
          if (cell) collapsed.push(cell.textContent.trim());
        }
      });
    }
    collapsedGroupsRef.current = collapsed;
  }, []);

  const fetchDocuments = useCallback(async (options = {}) => {
    const { silent } = options;
    try {
      if (!silent) setIsLoadingDocuments(true);
      const url = projectId ? `${DOCUMENTS_API}?projectId=${projectId}` : DOCUMENTS_API;
      const headers = await getAuthHeaders();
      const response = await fetch(url, { headers });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();

      // Lightweight change detection: compare count + latest ModifiedDate
      let maxModified = '';
      for (let i = 0; i < data.length; i++) {
        const md = data[i].ModifiedDate || '';
        if (md > maxModified) maxModified = md;
      }
      const signature = `${data.length}|${maxModified}`;
      if (prevDataSignatureRef.current === signature) return;

      if (!silent) saveGridState();
      prevDataSignatureRef.current = signature;
      setDocumentData(data);
    } catch (err) {
      showNotification('Failed to load documents: ' + err.message, 'error');
    } finally {
      if (!silent) setIsLoadingDocuments(false);
    }
  }, [projectId, saveGridState]);

  // Force-reload after mutations: invalidate signature so fresh data is always applied
  const reloadDocuments = useCallback(async (opts) => {
    prevDataSignatureRef.current = null;
    await fetchDocuments(opts);
  }, [fetchDocuments]);

  const refreshDocumentInGrid = useCallback(async (docId) => {
    if (!docId) return;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${DOCUMENTS_API}/${docId}/full`, { headers });
      if (!res.ok) return;
      const updatedDoc = await res.json();
      // Merge document-level fields only; preserve SubmittalItemId, SubmittalNumber, SubmittalStatus per row
      const submittalFields = ['SubmittalItemId', 'SubmittalNumber', 'SubmittalStatus', 'SubmittalStatusColor', 'SubmittalStatusIcon', 'SubmittalReturnStatus', 'SubmittalReturnStatusColor', 'SubmittalReturnStatusIcon'];
      const docFields = Object.keys(updatedDoc).filter(k => !submittalFields.includes(k));
      const patch = {};
      for (const k of docFields) patch[k] = updatedDoc[k];

      setDocumentData(prev => {
        const next = prev.map(d => (d.Id === docId ? { ...d, ...patch } : d));
        let maxMod = '';
        for (const d of next) {
          const md = d.ModifiedDate || '';
          if (md > maxMod) maxMod = md;
        }
        prevDataSignatureRef.current = `${next.length}|${maxMod}`;
        return next;
      });

      requestAnimationFrame(() => {
        gridRef.current?.refresh?.();
      });
    } catch (_) { /* best-effort */ }
  }, []);

  const refreshMultipleDocsInGrid = useCallback(async (docIds) => {
    if (!docIds?.length) return;
    try {
      const headers = await getAuthHeaders();
      const results = await Promise.all(
        docIds.map(id =>
          fetch(`${DOCUMENTS_API}/${id}/full`, { headers }).then(r => r.ok ? r.json() : null)
        )
      );
      const updates = results.filter(Boolean);
      if (!updates.length) return;

      const submittalFields = ['SubmittalItemId', 'SubmittalNumber', 'SubmittalStatus', 'SubmittalStatusColor', 'SubmittalStatusIcon', 'SubmittalReturnStatus', 'SubmittalReturnStatusColor', 'SubmittalReturnStatusIcon'];
      const updateMap = new Map();
      for (const doc of updates) {
        const docFields = Object.keys(doc).filter(k => !submittalFields.includes(k));
        const patch = {};
        for (const k of docFields) patch[k] = doc[k];
        updateMap.set(doc.Id, patch);
      }

      setDocumentData(prev => {
        const next = prev.map(d => {
          const patch = updateMap.get(d.Id);
          return patch ? { ...d, ...patch } : d;
        });
        let maxMod = '';
        for (const d of next) {
          const md = d.ModifiedDate || '';
          if (md > maxMod) maxMod = md;
        }
        prevDataSignatureRef.current = `${next.length}|${maxMod}`;
        return next;
      });

      setTimeout(() => gridRef.current?.refresh?.(), 0);
    } catch (_) { /* best-effort */ }
  }, []);

  const fetchSubmittals = useCallback(async () => {
    try {
      const url = projectId ? `${SUBMITTALS_API}?projectId=${projectId}` : SUBMITTALS_API;
      const headers = await getAuthHeaders();
      const response = await fetch(url, { headers });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      setSubmittalItemsData(data);
    } catch (err) {
      // Error handled silently
    }
  }, [projectId]);

  const fetchEvaLookups = useCallback(async () => {
    if (!evaLookupProjectId) {
      evaLookupsRef.current = { taskTypes: [], wbsItems: [] };
      evaLookupsForProjectIdRef.current = null;
      evaLookupProjectIdRef.current = null;
      return;
    }
    const pid = evaLookupProjectId;
    evaLookupProjectIdRef.current = pid;
    if (Number(evaLookupsForProjectIdRef.current) === Number(pid) && evaLookupsRef.current.taskTypes.length > 0) {
      return;
    }
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${DOCUMENTS_API}/eva-lookups?projectId=${pid}`, { headers });
      if (pid !== evaLookupProjectIdRef.current) return;
      if (response.ok) {
        const data = await response.json();
        if (pid !== evaLookupProjectIdRef.current) return;
        evaLookupsRef.current = {
          taskTypes: data.taskTypes || [],
          wbsItems: data.wbsItems || []
        };
        evaLookupsForProjectIdRef.current = Number(pid);
      }
    } catch (err) {
      if (process.env.NODE_ENV === 'development') {
        console.warn('fetchEvaLookups failed:', err);
      }
    }
  }, [evaLookupProjectId]);

  useEffect(() => {
    fetchEvaLookups();
  }, [fetchEvaLookups]);

  useEffect(() => {
    fetchDocuments();
    fetchSubmittals();
    const loadLookups = async () => {
      const headers = await getAuthHeaders();
      fetch(DOCUMENT_TYPES_API, { headers })
        .then(res => res.json())
        .then(data => { setDocumentTypes(data); documentTypesRef.current = data.map(dt => dt.Type); })
        .catch(() => { /* Error handled silently */ });
      fetch(`${GROUPS_API}?projectId=${projectId || 1}`, { headers })
        .then(res => res.json())
        .then(data => {
          const arr = Array.isArray(data) ? data : [];
          setGroups(arr);
          groupsRef.current = arr;
        })
        .catch(() => { groupsRef.current = []; /* Error handled silently */ });
      fetch(SUBMITTAL_STATUSES_API, { headers })
        .then(res => res.json())
        .then(data => {
          const colorMap = {};
          const iconMap = {};
          data.forEach(s => { colorMap[s.StatusName] = s.Color; if (s.Icon) iconMap[s.StatusName] = s.Icon; });
          setSubmittalStatusColors(colorMap);
          setSubmittalStatusIcons(iconMap);
        })
        .catch(() => { /* Error handled silently */ });
      fetch(`${RETURN_STATUSES_API}?projectId=${projectId || 1}`, { headers })
        .then(res => res.json())
        .then(data => {
          const colorMap = {};
          const iconMap = {};
          data.forEach(s => { colorMap[s.StatusName] = s.Color; if (s.Icon) iconMap[s.StatusName] = s.Icon; });
          setReturnStatusColors(colorMap);
          setReturnStatusIcons(iconMap);
        })
        .catch(() => { /* Error handled silently */ });
      fetch(DOC_STATUS_API, { headers })
        .then(res => res.json())
        .then(data => {
          const iconMap = {};
          data.forEach(s => { if (s.Icon) iconMap[s.StatusName] = s.Icon; });
          setDocStatusIcons(iconMap);
          const editableIds = (data || [])
            .filter(s => (s.StatusName || '').trim().toLowerCase() === 'in revision' || (s.StatusName || '').trim().toLowerCase() === 'in progress')
            .map(s => Number(s.Id))
            .filter(n => !Number.isNaN(n));
          setRevisionEditableStatusIds(editableIds);
        })
        .catch(() => { /* Error handled silently */ });
    };
    loadLookups();
  }, [fetchDocuments, fetchSubmittals, projectId]);

  // Open approval workflow modal from URL (e.g. from notification/action item link)
  useEffect(() => {
    const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
    const approveDoc = params.get('approveDoc');
    if (!approveDoc) return;
    const docId = parseInt(approveDoc, 10);
    if (Number.isNaN(docId)) return;
    const urlKey = `${approveDoc}-${params.get('workflowId') || ''}-${params.get('workflowStepId') || ''}`;
    if (openedApprovalFromUrlRef.current === urlKey) return;
    openedApprovalFromUrlRef.current = urlKey;
    const doc = documentData.find((d) => Number(d.Id) === docId);
    if (doc) {
      setReleaseModalHasPendingPdf(false);
      setReleaseModalTab(doc.DocumentStatus === 'Released' ? 'history' : 'current');
      setReleaseRecord(doc);
      setShowReleaseModal(true);
    }
  }, [documentData, projectId]);

  // Open approval workflow modal from App navigation (notification or action item)
  useEffect(() => {
    if (!documentUrlParams || !documentUrlParams.approveDoc) return;
    const docId = parseInt(documentUrlParams.approveDoc, 10);
    if (Number.isNaN(docId)) return;
    const doc = documentData.find((d) => Number(d.Id) === docId);
    if (doc) {
      setReleaseModalHasPendingPdf(false);
      setReleaseModalTab(doc.DocumentStatus === 'Released' ? 'history' : 'current');
      setReleaseRecord(doc);
      setShowReleaseModal(true);
      if (onClearDocumentUrlParams) onClearDocumentUrlParams();
    }
  }, [documentUrlParams, documentData, projectId, onClearDocumentUrlParams]);

  // Fetch rejection markup when viewing rejection feedback modal
  useEffect(() => {
    if (!viewRejectionModal?.documentId) {
      setRejectionMarkupJson(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const listRes = await fetch(`${WORKFLOWS_API}?entityType=Document&entityId=${viewRejectionModal.documentId}`, { headers });
        if (!listRes.ok || cancelled) return;
        const list = await listRes.json();
        const workflows = Array.isArray(list) ? list : [];
        const rejected = workflows.find((w) => w.Status === 'Rejected');
        const wf = rejected || workflows[0];
        if (!wf || cancelled) return;
        const detailRes = await fetch(`${WORKFLOWS_API}/${wf.Id}`, { headers });
        if (!detailRes.ok || cancelled) return;
        const detail = await detailRes.json();
        const steps = detail.Steps || [];
        const lastRejected = [...steps].reverse().find((s) => s.Status === 'Rejected' && s.RejectionMarkupJson);
        if (cancelled) return;
        setRejectionMarkupJson(lastRejected?.RejectionMarkupJson ?? null);
      } catch (_) {
        if (!cancelled) setRejectionMarkupJson(null);
      }
    })();
    return () => { cancelled = true; };
  }, [viewRejectionModal?.documentId]);

  const filteredDocuments = useMemo(() => {
    let data = documentData;
    if (!showObsolete) {
      data = data.filter(d => d.DocumentStatus !== 'Obsolete' && d.DocumentStatus !== 'Cancelled');
    }
    if (!showTasks) {
      data = data.filter(d => d.DocTypeId !== 'TASK');
    }
    return data;
  }, [documentData, showObsolete, showTasks]);

  useEffect(() => {
    const el = gridWrapRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.clientHeight;
      if (h > 100) setGridHeight(h + 'px');
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [gridKey, setGridKey] = useState(0);
  const prevShowTaskColumnsRef = useRef(showTaskColumns);
  const prevShowObsoleteRef = useRef(showObsolete);
  const prevShowTasksRef = useRef(showTasks);
  useEffect(() => {
    let changed = false;
    if (prevShowTaskColumnsRef.current !== showTaskColumns) {
      prevShowTaskColumnsRef.current = showTaskColumns;
      changed = true;
    }
    if (prevShowObsoleteRef.current !== showObsolete) {
      prevShowObsoleteRef.current = showObsolete;
      changed = true;
    }
    if (prevShowTasksRef.current !== showTasks) {
      prevShowTasksRef.current = showTasks;
      changed = true;
    }
    if (changed) {
      setGridKey(k => k + 1);
    }
  }, [showTaskColumns, showObsolete, showTasks]);

  // Resolve document Id from a grid row (handles Id/id and lookup by DocNumber+RevInternal when grid omits Id)
  const resolveDocumentId = useCallback((row, dataSource) => {
    const id = row?.Id ?? row?.id;
    const num = id != null ? Number(id) : NaN;
    if (Number.isInteger(num) && num > 0) return num;
    if (!dataSource || !Array.isArray(dataSource)) return null;
    const match = dataSource.find(
      d => String(d?.DocNumber) === String(row?.DocNumber)
        && String(d?.RevInternal || '') === String(row?.RevInternal || '')
        && (row?.GroupNumber == null || row?.GroupId == null || String(d?.GroupNumber) === String(row?.GroupNumber) || d?.GroupId === row?.GroupId)
    );
    const resolved = match?.Id ?? match?.id;
    const n = resolved != null ? Number(resolved) : NaN;
    return Number.isInteger(n) && n > 0 ? n : null;
  }, []);

  const iconStyle = (color) => ({
    fontSize: '18px',
    color: color || '#666',
    textShadow: '0 0 1px rgba(0,0,0,0.4)',
    WebkitTextStroke: '0.5px rgba(0,0,0,0.25)',
    lineHeight: 1,
    flexShrink: 0
  });

  // Combined status template: 3 icons or colored circles (Doc | Submittal | Return)
  const statusTemplate = (props) => {
    const docColor = props.DocumentStatusColor || null;
    const subColor = props.SubmittalStatusColor || submittalStatusColors[props.SubmittalStatus] || null;
    const retColor = props.SubmittalReturnStatusColor || returnStatusColors[props.SubmittalReturnStatus] || null;

    const statusIndicator = (color, iconValue, iconOptions, label, value) => {
      if (!color && !iconValue) return null;
      const opt = iconValue ? iconOptions.find(o => o.value === iconValue) : null;
      if (opt) {
        return (
          <span
            className={`e-icons ${opt.iconClass}`}
            style={iconStyle(color)}
            title={`${label}: ${value || 'None'}`}
          />
        );
      }
      if (!color) return null;
      return (
        <div 
          title={`${label}: ${value || 'None'}`}
          style={{ 
            width: '13px', height: '13px', borderRadius: '50%',
            backgroundColor: color, border: '2px solid rgba(0,0,0,0.15)',
            flexShrink: 0, boxSizing: 'border-box'
          }} 
        />
      );
    };

    const docIcon = props.DocumentStatusIcon || docStatusIcons[props.DocumentStatus] || null;
    const subIcon = props.SubmittalStatusIcon || submittalStatusIcons[props.SubmittalStatus] || null;
    const retIcon = props.SubmittalReturnStatusIcon || returnStatusIcons[props.SubmittalReturnStatus] || null;

    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {statusIndicator(docColor, docIcon, DOC_ICON_OPTIONS, 'Doc Status', props.DocumentStatus)}
        {statusIndicator(subColor, subIcon, SUBMITTAL_ICON_OPTIONS, 'Submittal Status', props.SubmittalStatus)}
        {statusIndicator(retColor, retIcon, SUBMITTAL_ICON_OPTIONS, 'Return Status', props.SubmittalReturnStatus)}
      </div>
    );
  };

  // Submittal assignment template - show submittal number from the JOIN
  const submittalTemplate = (props) => {
    if (props.SubmittalNumber) {
      return <span title={`Submittal Item ID: ${props.SubmittalItemId}`}>{props.SubmittalNumber}</span>;
    }
    return <span style={{ color: '#999', fontStyle: 'italic' }}>Not Assigned</span>;
  };

  const openDocInBrowser = async (docId) => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${API_BASE_URL}/api/upload/document/${docId}/view`, { headers });
      const result = await response.json();
      if (response.ok && result.url) window.open(result.url, '_blank');
      else showNotification(result.error || 'Failed to get document URL', 'error');
    } catch (err) {
      showNotification('Failed to view document: ' + err.message, 'error');
    }
  };

  const openDocInAppViewer = (docId, docTitle) => {
    if (onOpenPdfViewer) onOpenPdfViewer(docId, docTitle);
    else openDocInBrowser(docId);
  };

  // PDF icon template — red PDF icon opens in browser, blue viewer icon opens in-app viewer
  const pdfIconTemplate = (props) => {
    if (!props.ReleaseDocLink) return null;
    const docTitle = [props.DocNumber, props.DocTitle].filter(Boolean).join(' — ');
    const handleBrowserClick = (e) => {
      e.stopPropagation();
      openDocInBrowser(props.Id);
    };
    const handleInAppClick = (e) => {
      e.stopPropagation();
      openDocInAppViewer(props.Id, docTitle);
    };
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '4px', height: '100%' }}>
        <div onClick={handleBrowserClick} style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }} title="View in Browser">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ color: '#d32f2f' }}>
            <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
            <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
            <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
          </svg>
        </div>
        {onOpenPdfViewer && (
          <div onClick={handleInAppClick} style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }} title="Open in App Viewer">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" style={{ color: '#1565c0' }}>
              <rect x="2" y="3" width="20" height="18" rx="2" stroke="currentColor" strokeWidth="2" fill="none"/>
              <path d="M8 7h8M8 11h8M8 15h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </div>
        )}
      </div>
    );
  };

  // Submittal link icon template - opens submittal in new tab
  const submittalLinkTemplate = (props) => {
    if (!props.SubmittalItemId) return null;
    const handleClick = (e) => {
      e.stopPropagation();
      // Open in new browser tab with submittalId parameter
      const url = `${window.location.origin}${window.location.pathname}?submittalId=${props.SubmittalItemId}`;
      window.open(url, '_blank');
    };
    return (
      <div onClick={handleClick} style={{ cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }} title={props.SubmittalNumber ? `Open Submittal ${props.SubmittalNumber} in new tab` : 'Open submittal in new tab'}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1976d2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
          <polyline points="15 3 21 3 21 9"/>
          <line x1="10" y1="14" x2="21" y2="3"/>
        </svg>
      </div>
    );
  };

  // Resource column template - UserAvatar or Assign button; both clickable to open assign modal
  const resourceTemplate = (props) => {
    const hasResource = props.ResourceMemberId != null && props.ResourceMemberId > 0;
    const onAssignClick = (e) => {
      e.stopPropagation();
      const selectedRecords = gridRef.current?.getSelectedRecords?.() || [];
      const ids = selectedRecords.length > 0
        ? selectedRecords.map(d => d.Id).filter(Boolean)
        : (props.Id ? [props.Id] : []);
      if (ids.length > 0) {
        setDocumentsForAssignUser(ids);
        setShowAssignUserModal(true);
      }
    };
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '2px 0' }}>
        {hasResource ? (
          <button
            type="button"
            onClick={onAssignClick}
            style={{
              display: 'flex', alignItems: 'center', padding: 0, margin: 0,
              border: 'none', background: 'transparent', cursor: 'pointer',
              textAlign: 'left',
            }}
            title={`${props.ResourceDisplayName || props.ResourceEmail || 'Resource'} — Click to change`}
          >
            <UserAvatar
              memberId={props.ResourceMemberId}
              displayName={props.ResourceDisplayName}
              email={props.ResourceEmail}
              size={28}
              title={props.ResourceDisplayName || props.ResourceEmail}
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={onAssignClick}
            style={{
              padding: '4px 8px', fontSize: '11px', cursor: 'pointer', borderRadius: '4px',
              border: '1px solid #1976d2', background: '#fff', color: '#1976d2',
              display: 'flex', alignItems: 'center', gap: '4px',
            }}
            title="Assign user"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
              <circle cx="8.5" cy="7" r="4"/>
              <line x1="20" y1="8" x2="20" y2="14"/>
              <line x1="23" y1="11" x2="17" y2="11"/>
            </svg>
            Assign
          </button>
        )}
      </div>
    );
  };

  // Release document handlers — all releases go through approval: upload to pending then Submit for Approval
  const handleReleaseDocUpload = async (file) => {
    if (!file || !releaseRecord) return;
    if (file.type !== 'application/pdf') {
      showNotification('Please select a PDF file.', 'error');
      return;
    }
    try {
      showNotification(`Uploading "${file.name}" for approval...`, 'info');
      const formData = new FormData();
      formData.append('file', file);
      formData.append('submitForApproval', 'true');
      const uploadHeaders = await getAuthHeadersMultipart();
      const response = await fetch(`${API_BASE_URL}/api/upload/document/${releaseRecord.Id}`, {
        method: 'POST', headers: uploadHeaders, body: formData
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Upload failed');
      // Update modal state immediately so Submit for Approval enables (don't rely only on refetch)
      const hasPending = !!(result.submitForApproval && result.url);
      if (hasPending) {
        setReleaseModalHasPendingPdf(true);
        setReleaseRecord(prev => ({
          ...prev,
          PendingApprovalDocLink: result.url,
          PendingApprovalVersionId: result.versionId || null,
          DocumentStatus: 'Pending Approval',
          DocumentStatusId: prev.DocumentStatusId,
        }));
      }
      // Refetch and merge so we never lose PendingApprovalDocLink if API is slow
      try {
        const headers = await getAuthHeaders();
        const docRes = await fetch(`${DOCUMENTS_API}/${releaseRecord.Id}`, { headers });
        if (docRes.ok) {
          const doc = await docRes.json();
          setReleaseRecord(prev => ({
            ...doc,
            PendingApprovalDocLink: doc.PendingApprovalDocLink ?? prev.PendingApprovalDocLink,
            PendingApprovalVersionId: doc.PendingApprovalVersionId ?? prev.PendingApprovalVersionId,
          }));
        }
      } catch (_) { /* ignore */ }
    } catch (error) {
      showNotification('Failed to upload: ' + error.message, 'error');
    }
  };

  const handleReleaseDocView = async () => {
    if (!releaseRecord) return;
    openDocInBrowser(releaseRecord.Id);
  };

  const handleReleaseDocDelete = async () => {
    if (!releaseRecord) return;
    try {
      const deleteHeaders = await getAuthHeaders();
      const response = await fetch(`${API_BASE_URL}/api/upload/document/${releaseRecord.Id}`, {
        method: 'DELETE', headers: deleteHeaders
      });
      if (!response.ok) throw new Error('Failed to delete document');
      showNotification('Release PDF deleted.', 'success');
      setReleaseRecord(prev => ({ ...prev, ReleaseDocLink: null, DocumentStatus: 'In Progress' }));
      await refreshDocumentInGrid(releaseRecord.Id);
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const handleCloseReleaseModal = async () => {
    const docId = releaseRecord?.Id;
    const needsCleanup = releaseModalHasPendingPdf && docId;
    setShowReleaseModal(false);
    setReleaseRecord(null);
    setReleaseModalHasPendingPdf(false);
    setShowApprovalWorkflowDialog(false);
    setDocumentForApprovalWorkflow(null);
    if (needsCleanup) {
      try {
        const deleteHeaders = await getAuthHeaders();
        await fetch(`${API_BASE_URL}/api/upload/document/${docId}/pending`, {
          method: 'DELETE', headers: deleteHeaders
        });
      } catch (_) { /* best-effort cleanup */ }
    }
    if (docId) refreshDocumentInGrid(docId);
  };

  const handleRemovePendingPdf = async () => {
    if (!releaseRecord) return;
    try {
      const deleteHeaders = await getAuthHeaders();
      const response = await fetch(`${API_BASE_URL}/api/upload/document/${releaseRecord.Id}/pending`, {
        method: 'DELETE', headers: deleteHeaders
      });
      if (!response.ok) throw new Error('Failed to remove pending PDF');
      setReleaseModalHasPendingPdf(false);
      setReleaseRecord(prev => ({
        ...prev,
        PendingApprovalDocLink: null,
        PendingApprovalVersionId: null,
        DocumentStatus: prev.ReleaseDocLink ? prev.DocumentStatus : 'In Progress',
      }));
      showNotification('Pending PDF removed.', 'success');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const handleReleaseDocViewPending = async () => {
    if (!releaseRecord?.Id) return;
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${API_BASE_URL}/api/upload/document/${releaseRecord.Id}/pending/download`, { headers });
      if (!response.ok) throw new Error('Failed to load PDF');
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showNotification(err.message || 'Failed to open PDF', 'error');
    }
  };

  const closeRevisionModal = (skipRefresh) => {
    const docId = revisionRecord?.Id;
    setShowRevisionModal(false);
    setRevisionModalMode(null);
    setRevisionRecord(null);
    setRevisionFormData({ ...DEFAULT_REVISION_FORM });
    setRevisionEditorOpen(false);
    if (!skipRefresh && docId) refreshDocumentInGrid(docId);
  };

  // "Revise" toolbar button -- Released → create new revision; In Revision → edit revision metadata
  const handleReviseDocument = () => {
    if (!gridRef.current) return;
    const selectedRecords = gridRef.current.getSelectedRecords() || [];
    if (selectedRecords.length === 0) {
      showNotification('Please select a document to revise.', 'error');
      return;
    }
    if (selectedRecords.length > 1) {
      showNotification('Please select only one document to revise.', 'error');
      return;
    }
    const doc = selectedRecords[0];
    if (!doc || doc.Id == null) {
      showNotification('Please select a valid document row.', 'error');
      return;
    }
    if (doc.DocTypeId === 'TASK') {
      showNotification('Non-linkable task type documents cannot be revised.', 'error');
      return;
    }
    const status = (doc.DocumentStatus || '').trim().replace(/\s+/g, ' ');
    const isReleased = status === 'Released';
    const docStatusId = doc.DocumentStatusId != null ? Number(doc.DocumentStatusId) : null;
    const isInRevisionById = revisionEditableStatusIds.length > 0 && docStatusId != null && !Number.isNaN(docStatusId) && revisionEditableStatusIds.indexOf(docStatusId) !== -1;
    const isInRevisionByName = status === 'In Revision' || status === 'InRevision' || status.toLowerCase() === 'in revision';
    const isInRevision = isInRevisionById || (revisionEditableStatusIds.length === 0 && isInRevisionByName);
    if (!isReleased && !isInRevision) {
      showNotification('Revise is only available for Released or In Revision documents. Current status: ' + (status || 'Unknown'), 'error');
      return;
    }
    setRevisionRecord(doc);
    if (isReleased) {
      setRevisionFormData({ ...DEFAULT_CREATE_REVISION_FORM });
      setRevisionModalMode('create');
    } else {
      setRevisionFormData({
        RevisionType: doc.RevisionType || 'drawingCorrection',
        RevisionCause: doc.RevisionCause || '',
        RevisionDocType: doc.RevisionDocType || '',
        RevisionDocNumber: doc.RevisionDocNumber || '',
        RevisionHours: doc.RevisionHours ?? 0,
        RevisionDescription: doc.RevisionDescription || '',
        ItemsUnderConstruction: doc.ItemsUnderConstruction || '',
        ItemsManufactured: doc.ItemsManufactured || '',
        ItemsDelivered: doc.ItemsDelivered || '',
        ProjectPhase: doc.ProjectPhase || '',
        PriceChange: doc.PriceChange || '',
        ScheduleChange: doc.ScheduleChange || '',
        RevisionPriority: doc.RevisionPriority || 'Normal'
      });
      setRevisionModalMode('edit');
    }
    setShowRevisionModal(true);
  };

  const validateRevisionForm = (requireRevisionCause = false) => {
    const missing = [];
    if (!revisionFormData.ProjectPhase) missing.push('Project Phase');
    if (requireRevisionCause && !revisionFormData.RevisionCause) missing.push('Revision Cause');
    if (!revisionFormData.ItemsUnderConstruction) missing.push('Items Under Construction');
    if (!revisionFormData.ItemsManufactured) missing.push('Items Manufactured');
    if (!revisionFormData.ItemsDelivered) missing.push('Items Delivered');
    if (missing.length > 0) {
      showNotification(`Required fields missing: ${missing.join(', ')}.`, 'error');
      return false;
    }
    return true;
  };

  // Build revision payload with derived Price/Schedule and default Priority (commercial UI removed)
  const getRevisionPayload = () => {
    const payload = { ...revisionFormData, RevisionPriority: revisionFormData.RevisionPriority || 'Normal' };
    const commercial = getCommercialFromEffect(
      revisionFormData.ProjectPhase,
      revisionFormData.ItemsUnderConstruction,
      revisionFormData.ItemsManufactured,
      revisionFormData.ItemsDelivered
    );
    if (commercial) Object.assign(payload, commercial);
    return payload;
  };

  // "Create Revision" -- POST /revise with metadata body (create mode only)
  const handleCreateRevision = async () => {
    if (!revisionRecord) return;
    if (!validateRevisionForm(false)) return;
    const doc = revisionRecord;
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${DOCUMENTS_API}/${doc.Id}/revise`, {
        method: 'POST', headers,
        body: JSON.stringify(getRevisionPayload())
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to revise document');
      let msg = `Revision created: ${doc.DocNumber} Rev ${result.newDocument.RevInternal} (In Revision)`;
      if (result.submittalAction) {
        if (result.submittalAction.type === 'new_revision') {
          msg += `\nNew submittal revision (Rev ${result.submittalAction.newRevision}) created.`;
        } else if (result.submittalAction.type === 'swapped') {
          msg += `\nDocument swapped in submittal.` + (result.submittalAction.demoted ? ' Submittal status reset to Pending.' : '');
        }
      }
      showNotification(msg, 'success');
      await reloadDocuments();
      // Reopen modal in Edit mode for the new document
      const newDocRecord = {
        ...result.newDocument,
        DocumentStatus: 'In Revision',
        ...(revisionRecord?.DocumentNumberPrefix != null && { DocumentNumberPrefix: revisionRecord.DocumentNumberPrefix })
      };
      setRevisionRecord(newDocRecord);
      setRevisionModalMode('edit');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  // "Save" / "Save & Close" -- PATCH /revision-metadata (edit mode only)
  const handleRevisionSave = async (closeAfterSave = false) => {
    if (!revisionRecord) return;
    if (!validateRevisionForm(true)) return;
    const doc = revisionRecord;
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${DOCUMENTS_API}/${doc.Id}/revision-metadata`, {
        method: 'PATCH', headers,
        body: JSON.stringify(getRevisionPayload())
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to save revision metadata');
      showNotification('Revision metadata saved.', 'success');
      await refreshDocumentInGrid(doc.Id);
      if (closeAfterSave) closeRevisionModal(true);
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  // "Cancel Revision" -- POST /cancel-revision (edit mode only, inside modal)
  const handleRevisionCancelRevision = async () => {
    if (!revisionRecord) return;
    const doc = revisionRecord;
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${DOCUMENTS_API}/${doc.Id}/cancel-revision`, {
        method: 'POST', headers
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to cancel revision');
      let msg = `Revision ${doc.DocNumber} Rev ${doc.RevInternal} cancelled.`;
      if (result.rollbackAction) {
        if (result.rollbackAction.type === 'submittal_revision_deleted') {
          msg += ' Auto-created submittal revision deleted.';
        } else if (result.rollbackAction.type === 'swapped_back') {
          msg += ` Previous document restored.` + (result.rollbackAction.restoredSubmittalStatus ? ` Submittal status restored to ${result.rollbackAction.restoredSubmittalStatus}.` : '');
        } else if (result.rollbackAction.type === 'previous_restored') {
          msg += ' Previous revision restored to Released.';
        }
      }
      showNotification(msg, 'success');
      await reloadDocuments();
      closeRevisionModal(true);
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const handleEngChangeRequest = () => {
    const pid = projectId != null ? Number(projectId) : null;
    if (!pid || !Number.isInteger(pid) || pid < 1) {
      showNotification('Please select a project first.', 'error');
      return;
    }
    const selectedRecords = gridRef.current.getSelectedRecords() || [];
    const dataSource = filteredDocuments;
    // Resolve document Id from each row (grid may return Id, id, or we lookup by DocNumber/RevInternal/GroupNumber)
    const validDocs = selectedRecords
      .map(row => {
        const id = resolveDocumentId(row, dataSource);
        if (id == null) return null;
        return { ...row, Id: id };
      })
      .filter(Boolean);
    if (validDocs.length === 0) {
      showNotification(
        selectedRecords.length === 0
          ? 'Please select one or more documents for the engineering change request.'
          : 'DocumentId is required and must be a positive integer. Please select document rows only (not group headers).',
        'error'
      );
      return;
    }
    setEcrChooserDoc(validDocs);
    setShowEcrChooser(true);
  };

  const handleEcrCreateNew = async () => {
    if (!ecrChooserDoc) return;
    const docs = Array.isArray(ecrChooserDoc) ? ecrChooserDoc : [ecrChooserDoc];
    const pid = projectId != null ? Number(projectId) : null;
    const docIds = docs
      .map(d => {
        const id = d?.Id ?? d?.id;
        const n = id != null ? Number(id) : NaN;
        return Number.isInteger(n) && n > 0 ? n : null;
      })
      .filter(Boolean);
    if (!pid || !Number.isInteger(pid) || pid < 1) {
      showNotification('Project is required. Please select a project and try again.', 'error');
      return;
    }
    if (docIds.length === 0) {
      showNotification('DocumentId is required and must be a positive integer. Please select document rows only (not group headers).', 'error');
      return;
    }
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(ECRS_API, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ProjectId: pid,
          DocumentIds: docIds,
          RequestDate: new Date().toISOString().split('T')[0],
          Status: 'Draft'
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to create ECR');
      setShowEcrChooser(false);
      setEcrChooserDoc(null);
      if (onNavigateToEcr) onNavigateToEcr(docs[0].Id, result.Id);
    } catch (err) {
      showNotification(err.message || 'Failed to create engineering change request.', 'error');
    }
  };

  const handleEcrViewAll = () => {
    if (!ecrChooserDoc) return;
    const docs = Array.isArray(ecrChooserDoc) ? ecrChooserDoc : [ecrChooserDoc];
    const firstId = docs.length > 0 ? docs[0].Id : null;
    setShowEcrChooser(false);
    setEcrChooserDoc(null);
    if (onNavigateToEcr) onNavigateToEcr(firstId, null);
  };

  const filterSettings = { type: 'Excel' };
  const groupSettings = { columns: ['GroupNumber'], showDropArea: true, showGroupedColumn: false };

  // Dynamic toolbar: stabilized via ref to prevent re-render during edit mode (Fix 1)
  const toolbar = useMemo(() => {
    const { count, singleStatus, hasInProgress, hasAssigned, hasNonLinkableTask } = gridSelectionSummary;
    const showRelease = count === 1 && ['In Progress', 'Pending Approval', 'Released'].includes(singleStatus) && !hasNonLinkableTask;
    const hideDelete = count === 1 && singleStatus && ['Released', 'Obsolete', 'Cancelled'].includes(singleStatus);
    const showRevise = count >= 1 && !hasInProgress && !hasNonLinkableTask;
    const showEcr = count >= 1 && !hasInProgress && !hasNonLinkableTask;
    const showSubmittal = !hasNonLinkableTask;
    const items = [
      'Add',
      'Edit',
      ...(hideDelete ? [] : ['Delete']),
      'Update',
      'Cancel',
      ...(showRelease ? [{ text: 'Approval Workflow', tooltipText: 'Upload PDF and submit for approval workflow', id: 'releaseDocument', prefixIcon: 'e-circle-check' }] : []),
      ...(showRevise ? [{ text: 'Revise', tooltipText: 'Create revision (Released) or edit revision metadata (In Revision)', id: 'reviseDocument', prefixIcon: 'e-edit' }] : []),
      ...(showEcr ? [{ text: 'Eng. Change Request', tooltipText: 'Create an engineering change request for the selected document', id: 'engChangeRequest', prefixIcon: 'e-edit' }] : []),
      { text: 'Assign Resource', id: 'assignUser' },
      ...(hasAssigned ? [{ text: 'Remove Resource', id: 'removeUser' }] : []),
      ...(showSubmittal ? [{ text: 'Assign Submittal', id: 'assignSubmittal' }] : []),
      ...(showSubmittal ? [{ text: 'Remove Submittal', id: 'removeSubmittal' }] : []),
      ...(count === 1 && hasNonLinkableTask ? [{ text: 'Copy Task', tooltipText: 'Duplicate this task document', id: 'copyTask', prefixIcon: 'e-copy' }] : []),
      { text: 'Expand All', tooltipText: 'Expand All Groups', id: 'expandAll', prefixIcon: 'e-expand' },
      { text: 'Collapse All', tooltipText: 'Collapse All Groups', id: 'collapseAll', prefixIcon: 'e-collapse-2' }
    ];
    toolbarRef.current = items;
    return items;
  }, [gridSelectionSummary]);

  const editSettings = {
    allowEditing: true,
    allowAdding: true,
    allowDeleting: true,
    mode: 'Normal',
    allowEditOnDblClick: true,
  };

  /** Non-document-linkable task types → fixed group 00000, doc # 000, document type TASK */
  const isNonLinkableEvaTaskType = (t) => {
    if (!t) return false;
    const v = t.DocumentLinkable;
    if (v === true || v === 1) return false;
    if (typeof v === 'string') {
      const s = v.trim().toLowerCase();
      if (s === 'yes' || s === 'true' || s === '1') return false;
      if (s === 'no' || s === 'false' || s === '0' || s === '') return true;
    }
    return !(v === true || v === 1);
  };

  const findEvaTaskTypeById = (taskTypeId) => {
    if (taskTypeId == null || taskTypeId === '') return null;
    const list = evaLookupsRef.current.taskTypes || [];
    return list.find(x => x.Id === taskTypeId || String(x.Id) === String(taskTypeId)) ?? null;
  };

  const isEvaAutoDocFieldsRow = (rowData) => {
    if (rowData?.TaskTypeId == null || rowData.TaskTypeId === '') return false;
    return isNonLinkableEvaTaskType(findEvaTaskTypeById(rowData.TaskTypeId));
  };

  const groupEdit = {
    create: () => document.createElement('input'),
    read: (el) => {
      if (el?.ej2_instances?.[0]) {
        const id = el.ej2_instances[0].value;
        const list = Array.isArray(groupsRef.current) ? groupsRef.current : [];
        const match = list.find(g => g.Id === id);
        return match ? match.GroupNumber : null;
      }
      return null;
    },
    destroy: (el) => { editControlsRef.current.group = null; if (el?.ej2_instances?.[0]) el.ej2_instances[0].destroy(); },
    write: (args) => {
      const list = Array.isArray(groupsRef.current) ? groupsRef.current : [];
      const g000 = list.find(g => String(g.GroupNumber) === EVA_PLACEHOLDER_GROUP_NUMBER);
      const locked = isEvaAutoDocFieldsRow(args.rowData);
      if (locked && g000) {
        if (args.rowData) {
          args.rowData.GroupId = g000.Id;
          args.rowData.GroupNumber = g000.GroupNumber;
        }
      }
      const ds = list.map(g => ({ Id: g.Id, GroupNumber: g.GroupNumber }));
      ds.unshift({ Id: null, GroupNumber: '(None)' });
      const ddl = new DropDownList({
        dataSource: ds,
        fields: { text: 'GroupNumber', value: 'Id' },
        value: (locked && g000) ? g000.Id : (args.rowData.GroupId || null),
        placeholder: 'Select Group',
        floatLabelType: 'Never',
        popupHeight: '300px',
        enabled: !locked,
        change: (e) => {
          if (args.rowData) {
            args.rowData.GroupId = e.value;
            const match = list.find(g => g.Id === e.value);
            args.rowData.GroupNumber = match ? match.GroupNumber : null;
          }
        }
      });
      ddl.appendTo(args.element);
      editControlsRef.current.group = ddl;
    }
  };

  const docNumberEdit = {
    create: () => document.createElement('input'),
    read: (el) => el?.value ?? '',
    destroy: (el) => { editControlsRef.current.docNumber = null; },
    write: (args) => {
      const el = args.element;
      el.className = 'e-input e-field docnum-edit-input';
      el.type = 'text';
      const locked = isEvaAutoDocFieldsRow(args.rowData);
      el.value = locked ? EVA_NON_LINKABLE_DOC_NUMBER : (args.rowData.DocNumber || '');
      if (locked) {
        el.readOnly = true;
        el.title = 'Document number is fixed to 000 when the EVA task type is not document-linkable.';
        el.style.background = 'var(--doc-eva-locked-bg, #f0f0f0)';
        if (args.rowData) args.rowData.DocNumber = EVA_NON_LINKABLE_DOC_NUMBER;
      }
      el.addEventListener('input', () => {
        if (args.rowData) args.rowData.DocNumber = el.value;
      });
      editControlsRef.current.docNumber = el;
    }
  };

  const docTypeEdit = {
    create: () => document.createElement('input'),
    read: (el) => el?.ej2_instances?.[0]?.value ?? '',
    destroy: (el) => { editControlsRef.current.docType = null; if (el?.ej2_instances?.[0]) el.ej2_instances[0].destroy(); },
    write: (args) => {
      const locked = isEvaAutoDocFieldsRow(args.rowData);
      if (locked && args.rowData) args.rowData.DocTypeId = 'TASK';
      const allTypes = documentTypesRef.current || [];
      const ddl = new DropDownList({
        dataSource: locked ? ['TASK'] : allTypes,
        value: locked ? 'TASK' : (args.rowData[args.column.field] || ''),
        placeholder: locked ? 'TASK' : 'Select Document Type',
        floatLabelType: 'Never',
        popupHeight: '300px',
        enabled: !locked,
        change: (e) => {
          if (args.rowData) args.rowData.DocTypeId = e.value;
        }
      });
      ddl.appendTo(args.element);
      editControlsRef.current.docType = ddl;
    }
  };

  const applyNonLinkableFieldLock = (lock) => {
    const g000 = (groupsRef.current || []).find(g => String(g.GroupNumber) === EVA_PLACEHOLDER_GROUP_NUMBER);
    const { group, docNumber, docType } = editControlsRef.current;
    if (group) {
      if (lock && g000) { group.value = g000.Id; group.dataBind(); }
      else if (!lock) { group.value = null; group.dataBind(); }
      group.enabled = !lock;
    }
    if (docNumber) {
      docNumber.value = lock ? EVA_NON_LINKABLE_DOC_NUMBER : '';
      docNumber.readOnly = lock;
      docNumber.style.background = lock ? 'var(--doc-eva-locked-bg, #f0f0f0)' : '';
    }
    if (docType) {
      const allTypes = documentTypesRef.current || [];
      if (lock) { docType.dataSource = ['TASK']; docType.value = 'TASK'; docType.dataBind(); }
      else { docType.dataSource = allTypes; docType.value = null; docType.dataBind(); }
      docType.enabled = !lock;
    }
  };

  const setEditRowNonLinkableFields = (lock) => {
    applyNonLinkableFieldLock(lock);
    setTimeout(() => applyNonLinkableFieldLock(lock), 50);
  };

  const taskTypeEdit = {
    create: () => document.createElement('input'),
    read: (el) => {
      if (el?.ej2_instances?.[0]) return el.ej2_instances[0].value;
      return null;
    },
    destroy: (el) => { if (el?.ej2_instances?.[0]) el.ej2_instances[0].destroy(); },
    write: async (args) => {
      const rowPid = args.rowData?.ProjectId != null ? Number(args.rowData.ProjectId) : null;
      const pid = rowPid && !Number.isNaN(rowPid) ? rowPid : evaLookupProjectId;
      const docStatus = normalizeDocStatus(args.rowData?.DocumentStatus);
      const isLocked = docStatus && docStatus !== 'In Progress';

      let list = [];
      if (pid != null && !Number.isNaN(Number(pid))) {
        if (Number(evaLookupsForProjectIdRef.current) === Number(pid) && evaLookupsRef.current.taskTypes.length > 0) {
          list = evaLookupsRef.current.taskTypes;
        } else {
          try {
            const h = await getAuthHeaders();
            const r = await fetch(`${DOCUMENTS_API}/eva-lookups?projectId=${pid}`, { headers: h });
            if (r.ok) {
              const data = await r.json();
              evaLookupsRef.current = { taskTypes: data.taskTypes || [], wbsItems: data.wbsItems || [] };
              evaLookupsForProjectIdRef.current = Number(pid);
              list = evaLookupsRef.current.taskTypes;
            }
          } catch (_) { /* use empty list */ }
        }
      }

      const ds = list.map(t => ({ Id: t.Id, Name: t.Name || '', DocumentLinkable: t.DocumentLinkable }));
      ds.unshift({ Id: null, Name: '(None)', DocumentLinkable: null });
      new DropDownList({
        dataSource: ds,
        fields: { text: 'Name', value: 'Id' },
        value: args.rowData.TaskTypeId ?? null,
        placeholder: 'Task type',
        floatLabelType: 'Never',
        popupHeight: '300px',
        allowFiltering: true,
        filterType: 'Contains',
        enabled: !isLocked,
        change: (e) => {
          if (!args.rowData) return;
          const prevValue = args.rowData.TaskTypeId;
          const m = findEvaTaskTypeById(e.value);
          const isNonLink = isNonLinkableEvaTaskType(m);

          if (isNonLink && args.rowData.Id) {
            const hasSubmittals = documentData.some(d => d.Id === args.rowData.Id && d.SubmittalItemId != null);
            if (hasSubmittals) {
              showNotification('Cannot change to a non-linkable task type while submittals are assigned to this document.', 'error');
              const inst = args.element?.ej2_instances?.[0];
              if (inst) { inst.value = prevValue; inst.dataBind(); }
              return;
            }
          }

          args.rowData.TaskTypeId = e.value;
          args.rowData.TaskTypeName = m ? m.Name : null;
          if (isNonLink) {
            const g = (groupsRef.current || []).find(x => String(x.GroupNumber) === EVA_PLACEHOLDER_GROUP_NUMBER);
            if (g) { args.rowData.GroupId = g.Id; args.rowData.GroupNumber = g.GroupNumber; }
            args.rowData.DocNumber = EVA_NON_LINKABLE_DOC_NUMBER;
            args.rowData.DocTypeId = 'TASK';
            setEditRowNonLinkableFields(true);
          } else {
            args.rowData.GroupId = null; args.rowData.GroupNumber = null;
            args.rowData.DocNumber = ''; args.rowData.DocTypeId = '';
            setEditRowNonLinkableFields(false);
          }
        }
      }).appendTo(args.element);
    }
  };

  const wbsEdit = {
    create: () => document.createElement('input'),
    read: (el) => {
      if (el?.ej2_instances?.[0]) return el.ej2_instances[0].value;
      return null;
    },
    destroy: (el) => { if (el?.ej2_instances?.[0]) el.ej2_instances[0].destroy(); },
    write: async (args) => {
      const rowPid = args.rowData?.ProjectId != null ? Number(args.rowData.ProjectId) : null;
      const pid = rowPid && !Number.isNaN(rowPid) ? rowPid : evaLookupProjectId;

      let list = [];
      if (pid != null && !Number.isNaN(Number(pid))) {
        if (Number(evaLookupsForProjectIdRef.current) === Number(pid) && evaLookupsRef.current.wbsItems.length > 0) {
          list = evaLookupsRef.current.wbsItems;
        } else {
          try {
            const h = await getAuthHeaders();
            const r = await fetch(`${DOCUMENTS_API}/eva-lookups?projectId=${pid}`, { headers: h });
            if (r.ok) {
              const data = await r.json();
              evaLookupsRef.current = { taskTypes: data.taskTypes || [], wbsItems: data.wbsItems || [] };
              evaLookupsForProjectIdRef.current = Number(pid);
              list = evaLookupsRef.current.wbsItems;
            }
          } catch (_) { /* use empty list */ }
        }
      }

      const ds = list.map(w => ({
        WBSId: w.WBSId,
        Label: [w.WBSNumber, w.Description].filter(Boolean).join(' — ') || String(w.WBSId)
      }));
      ds.unshift({ WBSId: null, Label: '(None)' });
      new DropDownList({
        dataSource: ds,
        fields: { text: 'Label', value: 'WBSId' },
        value: args.rowData.WBSId ?? null,
        placeholder: 'WBS',
        floatLabelType: 'Never',
        popupHeight: '300px',
        allowFiltering: true,
        filterType: 'Contains',
        change: (e) => {
          if (args.rowData) {
            args.rowData.WBSId = e.value;
            const m = (evaLookupsRef.current.wbsItems || []).find(x => x.WBSId === e.value);
            args.rowData.WBSNumber = m ? m.WBSNumber : null;
          }
        }
      }).appendTo(args.element);
    }
  };

  // PlannedHours template with override indicator
  const plannedHoursTemplate = (props) => {
    const isOverridden = props.HoursOverridden === true || props.HoursOverridden === 1;
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
        {props.PlannedHours != null ? parseFloat(props.PlannedHours).toFixed(2) : '0.00'}
        {isOverridden && (
          <span title="Hours manually overridden" style={{ fontSize: '10px', color: '#ff9800', fontWeight: 'bold' }}>&#9873;</span>
        )}
      </span>
    );
  };

  const taskTypeTemplate = (props) => {
    if (!props.TaskTypeId) return <span style={{ color: '#999', fontStyle: 'italic' }}>—</span>;
    if (props.TaskTypeName) return <span>{props.TaskTypeName}</span>;
    const m = findEvaTaskTypeById(props.TaskTypeId);
    return <span>{m ? m.Name : `#${props.TaskTypeId}`}</span>;
  };

  const wbsTemplate = (props) => {
    if (!props.WBSId) return <span style={{ color: '#999', fontStyle: 'italic' }}>—</span>;
    if (props.WBSNumber) return <span>{props.WBSNumber}</span>;
    const m = (evaLookupsRef.current.wbsItems || []).find(w => w.WBSId === props.WBSId || String(w.WBSId) === String(props.WBSId));
    return <span>{m ? m.WBSNumber : `#${props.WBSId}`}</span>;
  };

  const submittalFilterSettings = { type: 'Excel' };

  // Build tree data for submittal items modal
  // Only show Pending submittals - documents cannot be assigned to Transmitted, Released, or Obsolete submittals
  const submittalTreeData = useMemo(() => {
    const specGroups = {};
    // Only include submittals with Pending status
    const assignableSubmittals = submittalsData.filter(item => item.SubmittalStatus === 'Pending');
    assignableSubmittals.forEach(item => {
      const spec = item.ContractSection || item.SubmittalType || 'Unassigned';
      if (!specGroups[spec]) specGroups[spec] = [];
      specGroups[spec].push(item);
    });

    const result = [];
    let specId = -1;
    Object.keys(specGroups).sort().forEach(spec => {
      const items = specGroups[spec];
      const parentId = specId;
      const statusCounts = {};
      items.forEach(i => { statusCounts[i.SubmittalStatus] = (statusCounts[i.SubmittalStatus] || 0) + 1; });
      const statusSummary = Object.entries(statusCounts).map(([s, c]) => `${c} ${s}`).join(', ');

      result.push({
        TreeId: parentId, ParentId: null, Id: null,
        ItemNumber: '', SubmittalNumber: '',
        Description: spec, Status: statusSummary, Priority: '',
        Category: `${items.length} item${items.length > 1 ? 's' : ''}`,
        IsParent: true
      });

      items.forEach(item => {
        result.push({
          TreeId: item.Id, ParentId: parentId,
          Id: item.Id,
          ItemNumber: item.ItemNumber,
          SubmittalNumber: item.SubmittalNumber,
          Description: item.Description,
          Status: item.SubmittalStatus,
          Priority: item.Priority,
          Category: item.SubmittalType,
          IsParent: false
        });
      });
      specId--;
    });
    return result;
  }, [submittalsData]);

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' || args.requestType === 'cancel' || args.requestType === 'delete') {
      isEditingRef.current = false;
      setTimeout(() => updateGridSelectionSummary(), 0);
    }
    if (args.requestType === 'delete') {
      try {
        const deletedRecords = args.data;
        for (const record of deletedRecords) {
          const headers = await getAuthHeaders();
          const response = await fetch(`${DOCUMENTS_API}/${record.Id}`, {
            method: 'DELETE', headers,
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to delete document');
          }
        }
        await reloadDocuments();
      } catch (err) {
        showNotification(err.message, 'error');
        await reloadDocuments();
      }
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'releaseDocument') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length === 0) {
        showNotification('Please select a document to release.', 'error');
        return;
      }
      if (selectedRecords.length > 1) {
        showNotification('Please select only one document to release.', 'error');
        return;
      }
      const doc = selectedRecords[0];
      if (doc.DocTypeId === 'TASK') {
        showNotification('Non-linkable task type documents cannot be released.', 'error');
        return;
      }
      if (doc.DocumentStatus === 'Obsolete' || doc.DocumentStatus === 'Cancelled') {
        showNotification(`Cannot release a ${doc.DocumentStatus} document.`, 'error');
        return;
      }
      setReleaseModalHasPendingPdf(false);
      setReleaseModalTab(doc.DocumentStatus === 'Released' ? 'history' : 'current');
      setReleaseRecord(doc);
      setShowReleaseModal(true);
    } else if (args.item.id === 'reviseDocument') {
      handleReviseDocument();
    } else if (args.item.id === 'engChangeRequest') {
      const selEcr = gridRef.current?.getSelectedRecords() || [];
      if (selEcr.some(d => d.DocTypeId === 'TASK')) {
        showNotification('Cannot create an Engineering Change Request for non-linkable task type documents.', 'error');
        return;
      }
      handleEngChangeRequest();
    } else if (args.item.id === 'copyTask') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length !== 1) {
        showNotification('Please select exactly one task document to copy.', 'error');
        return;
      }
      const src = selectedRecords[0];
      if (src.DocTypeId !== 'TASK') {
        showNotification('Copy is only available for task-type documents.', 'error');
        return;
      }
      try {
        const headers = await getAuthHeaders();
        const payload = {
          ProjectId: src.ProjectId || projectId || 1,
          DocNumber: src.DocNumber || '000',
          DocTitle: (src.DocTitle || '') + ' COPY',
          RevInternal: 'A',
          GroupId: src.GroupId,
          DocTypeId: 'TASK',
          TaskTypeId: src.TaskTypeId,
          WBSId: src.WBSId,
          BaselinePlannedHours: src.BaselinePlannedHours || 0,
          PlannedHours: src.PlannedHours || 0,
          HoursOverridden: src.HoursOverridden || 0,
          BaselineStartDate: src.BaselineStartDate || null,
          BaselineFinishDate: src.BaselineFinishDate || null,
          CurrentStartDate: src.CurrentStartDate || null,
          CurrentFinishDate: src.CurrentFinishDate || null,
        };
        const response = await fetch(DOCUMENTS_API, {
          method: 'POST', headers, body: JSON.stringify(payload),
        });
        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.error || 'Failed to copy task document');
        }
        const created = await response.json();
        showNotification('Task copied. Edit the title now.', 'success');
        await reloadDocuments({ silent: true });
        setGridKey(k => k + 1);
        setTimeout(() => {
          if (!gridRef.current) return;
          const newId = created.Id || created.id;
          const rowIdx = gridRef.current.currentViewData?.findIndex(r => r.Id === newId);
          if (rowIdx >= 0) {
            gridRef.current.selectRow(rowIdx);
            gridRef.current.startEdit();
          }
        }, 300);
      } catch (err) {
        showNotification(err.message, 'error');
      }
    } else if (args.item.id === 'expandAll') {
      if (gridRef.current.currentViewData && gridRef.current.currentViewData.length > 0) {
        gridRef.current.groupModule.expandAll();
      }
    } else if (args.item.id === 'collapseAll') {
      if (gridRef.current.currentViewData && gridRef.current.currentViewData.length > 0) {
        gridRef.current.groupModule.collapseAll();
      }
    } else if (args.item.id === 'assignUser') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const ids = selectedRecords.map(d => d.Id).filter(Boolean);
        if (ids.length > 0) {
          setDocumentsForAssignUser(ids);
          setShowAssignUserModal(true);
        } else {
          showNotification('Please select valid document(s) to assign user.', 'error');
        }
      } else {
        showNotification('Please select one or more documents to assign a resource.', 'error');
      }
    } else if (args.item.id === 'removeUser') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const docsWithResource = selectedRecords.filter(d => d.ResourceMemberId != null && d.ResourceMemberId > 0);
        if (docsWithResource.length === 0) {
          showNotification('Selected document(s) do not have a resource assigned.', 'error');
          return;
        }
        try {
          const headers = await getAuthHeaders();
          let successCount = 0;
          let errorCount = 0;
          for (const doc of docsWithResource) {
            try {
              const response = await fetch(`${DOCUMENTS_API}/${doc.Id}`, {
                method: 'PATCH',
                headers: { ...headers, 'Content-Type': 'application/json' },
                body: JSON.stringify({ resourceMemberId: null }),
              });
              if (!response.ok) { errorCount++; } else { successCount++; }
            } catch { errorCount++; }
          }
          if (successCount > 0) {
            showNotification(`Resource removed from ${successCount} document${successCount > 1 ? 's' : ''}.`, 'success');
          }
          if (errorCount > 0) {
            showNotification(`Failed to remove resource from ${errorCount} document(s).`, 'error');
          }
          await reloadDocuments({ silent: true });
          setGridKey(k => k + 1);
        } catch (err) {
          showNotification(err.message, 'error');
        }
      } else {
        showNotification('Please select one or more documents to remove resource assignment.', 'error');
      }
    } else if (args.item.id === 'assignSubmittal') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.some(d => d.DocTypeId === 'TASK')) {
        showNotification('Cannot assign submittals to non-linkable task type documents.', 'error');
        return;
      }
      if (selectedRecords.length > 0) {
        setSelectedDocuments(selectedRecords);
        setShowSubmittalModal(true);
      } else {
        showNotification('Please select one or more documents to assign to submittal.', 'error');
      }
    } else if (args.item.id === 'removeSubmittal') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        // Filter documents that have submittal assignments
        const docsWithSubmittals = selectedRecords.filter(d => d.SubmittalItemId);
        if (docsWithSubmittals.length === 0) {
          showNotification('Selected document(s) are not assigned to any submittal.', 'error');
          return;
        }
        try {
          const headers = await getAuthHeaders();
          let successCount = 0;
          let errorCount = 0;
          for (const doc of docsWithSubmittals) {
            try {
              const response = await fetch(`${SUBMITTAL_DOCS_API}/unlink/${doc.SubmittalItemId}/${doc.Id}`, {
                method: 'DELETE', headers,
              });
              if (!response.ok) {
                errorCount++;
              } else {
                successCount++;
              }
            } catch (err) {
              errorCount++;
            }
          }
          if (successCount > 0) {
            showNotification(`${successCount} document${successCount > 1 ? 's' : ''} removed from submittal assignment.`, 'success');
          }
          if (errorCount > 0) {
            showNotification(`Failed to remove ${errorCount} document(s).`, 'error');
          }
          await reloadDocuments({ silent: true });
          setGridKey(k => k + 1);
        } catch (err) {
          showNotification(err.message, 'error');
        }
      } else {
        showNotification('Please select one or more documents to remove from submittal.', 'error');
      }
    }
  };

  const handleSubmittalSelection = (args) => {
    if (args.data && !args.data.IsParent && args.data.Id) {
      setSelectedSubmittalItem(args.data);
    } else {
      setSelectedSubmittalItem(null);
    }
  };

  const handleSaveAssignment = async () => {
    if (selectedSubmittalItem && selectedSubmittalItem.Id) {
      if (selectedDocuments.length === 0) {
        showNotification('No documents selected.', 'error');
        return;
      }
      try {
        const headers = await getAuthHeaders();
        let successCount = 0;
        let errorCount = 0;
        const errors = [];
        
        for (const doc of selectedDocuments) {
          try {
            const response = await fetch(SUBMITTAL_DOCS_API, {
              method: 'POST', headers,
              body: JSON.stringify({
                SubmittalItemId: selectedSubmittalItem.Id,
                DocumentId: doc.Id
              }),
            });
            if (!response.ok) {
              const err = await response.json();
              errors.push(`${doc.DocNumber}: ${err.error || 'Failed'}`);
              errorCount++;
            } else {
              successCount++;
            }
          } catch (err) {
            errors.push(`${doc.DocNumber}: ${err.message}`);
            errorCount++;
          }
        }
        
        if (successCount > 0 && errorCount === 0) {
          showNotification(`${successCount} document${successCount > 1 ? 's' : ''} assigned to ${selectedSubmittalItem.SubmittalNumber}.`, 'success');
        } else if (successCount > 0 && errorCount > 0) {
          showNotification(`${successCount} assigned, ${errorCount} failed: ${errors.join('; ')}`, 'warning');
        } else {
          showNotification(`Failed to assign: ${errors.join('; ')}`, 'error');
        }
        
        await reloadDocuments({ silent: true });
        setGridKey(k => k + 1);
        closeModal();
      } catch (err) {
        showNotification(err.message, 'error');
      }
    } else {
      showNotification('Please select a submittal item first.', 'error');
    }
  };

  const closeModal = useCallback(() => {
    setShowSubmittalModal(false);
    setSelectedDocuments([]);
    setSelectedSubmittalItem(null);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && showSubmittalModal) closeModal();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [showSubmittalModal, closeModal]);

  const handleOverlayClick = (e) => {
    if (e.target.classList.contains('submittal-modal-overlay')) closeModal();
  };

  // Handle data bound: fix spinner, restore scroll/groups, fix template rendering
  const handleDataBound = useCallback(() => {
    if (!gridRef.current) return;
    gridRef.current.hideSpinner();
    updateGridSelectionSummary();

    // On first data load, hide any lingering spinner after virtualization settles
    if (initialLoadRef.current) {
      initialLoadRef.current = false;
      setTimeout(() => {
        if (gridRef.current) {
          gridRef.current.hideSpinner();
        }
      }, 100);
    }

    // Restore collapsed groups after data refresh
    if (collapsedGroupsRef.current.length > 0) {
      const savedCollapsed = [...collapsedGroupsRef.current];
      collapsedGroupsRef.current = [];
      setTimeout(() => {
        if (!gridRef.current?.element) return;
        const captionRows = gridRef.current.element.querySelectorAll('.e-groupcaptionrow');
        captionRows.forEach(row => {
          const expandIcon = row.querySelector('.e-recordplusexpand');
          if (expandIcon) {
            const cell = row.querySelector('.e-groupcaption');
            if (cell && savedCollapsed.includes(cell.textContent.trim())) {
              gridRef.current.groupModule.expandCollapseRows(expandIcon);
            }
          }
        });
        gridRef.current.hideSpinner();
      }, 100);
    }

    // Restore scroll position after data refresh
    if (scrollPositionRef.current !== null) {
      const savedScroll = scrollPositionRef.current;
      scrollPositionRef.current = null;
      setTimeout(() => {
        const content = gridRef.current?.getContent();
        if (content) {
          content.scrollTop = savedScroll;
        }
      }, 150);
    }
  }, [updateGridSelectionSummary]);

  /** Ensure row data matches non–linkable EVA rules before POST/PUT (covers Id type mismatch + stale lookups). */
  const ensureNonLinkableEvaRowFields = async (row) => {
    const tid = row.TaskTypeId ?? row.taskTypeId;
    if (tid == null || tid === '') return;
    let tt = findEvaTaskTypeById(tid);
    const pid = row.ProjectId ?? projectId;
    if (!tt && pid) {
      try {
        const headers = await getAuthHeaders();
        const r = await fetch(`${DOCUMENTS_API}/eva-lookups?projectId=${pid}`, { headers });
        if (r.ok) {
          const data = await r.json();
          const npid = Number(pid);
          evaLookupsRef.current = {
            taskTypes: data.taskTypes || [],
            wbsItems: data.wbsItems || []
          };
          if (!Number.isNaN(npid)) evaLookupsForProjectIdRef.current = npid;
          tt = findEvaTaskTypeById(tid);
        }
      } catch (_) { /* ignore */ }
    }
    if (!isNonLinkableEvaTaskType(tt)) return;
    const g = (groupsRef.current || []).find(x => String(x.GroupNumber) === EVA_PLACEHOLDER_GROUP_NUMBER);
    if (g) {
      row.GroupId = g.Id;
      row.GroupNumber = g.GroupNumber;
    }
    row.DocNumber = EVA_NON_LINKABLE_DOC_NUMBER;
    row.DocTypeId = 'TASK';
  };

  const handleActionBegin = async (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') {
      isEditingRef.current = true;
    }
    if (args.requestType === 'beginEdit') {
      const selectedRecords = gridRef.current?.getSelectedRecords() || [];
      if (selectedRecords.length > 1) {
        args.cancel = true;
        isEditingRef.current = false;
        showNotification('Please select only one document to edit.', 'error');
        return;
      }
    }
    // Prevent deletion of Obsolete documents - use Cancel Revision instead
    if (args.requestType === 'delete') {
      const recordsToDelete = args.data || [];
      const obsoleteRecords = recordsToDelete.filter(r => r.DocumentStatus === 'Obsolete');
      if (obsoleteRecords.length > 0) {
        args.cancel = true;
        showNotification('Cannot delete Obsolete documents. Use "Cancel Revision" on the newer revision to restore the previous document.', 'error');
        return;
      }
    }
    // Intercept save to handle API errors before grid closes edit form
    if (args.requestType === 'save') {
      args.cancel = true; // Cancel default behavior - we'll handle it manually
      const d = args.data;
      try {
        await ensureNonLinkableEvaRowFields(d);
        const headers = await getAuthHeaders();
        if (args.action === 'add') {
          d.ProjectId = projectId || 1;
          const response = await fetch(DOCUMENTS_API, {
            method: 'POST', headers, body: JSON.stringify(d),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create document');
          }
          gridRef.current?.closeEdit();
          await reloadDocuments();
        } else if (args.action === 'edit') {
          const status = d.DocumentStatus;
          let savedDoc = null;
          // Released/Obsolete/Cancelled: use PATCH for budget/date fields only (always editable)
          if (status === 'Released' || status === 'Obsolete' || status === 'Cancelled') {
            const budgetPayload = {
              resourceMemberId: d.ResourceMemberId ?? d.resourceMemberId,
              TaskTypeId: d.TaskTypeId ?? d.taskTypeId ?? null,
              WBSId: d.WBSId ?? d.wbsId ?? null,
              GroupId: d.GroupId ?? d.groupId,
              BaselinePlannedHours: d.BaselinePlannedHours,
              PlannedHours: d.PlannedHours,
              HoursOverridden: d.HoursOverridden,
              BaselineStartDate: d.BaselineStartDate || null,
              BaselineFinishDate: d.BaselineFinishDate || null,
              CurrentStartDate: d.CurrentStartDate || null,
              CurrentFinishDate: d.CurrentFinishDate || null,
            };
            const response = await fetch(`${DOCUMENTS_API}/${d.Id}`, {
              method: 'PATCH', headers, body: JSON.stringify(budgetPayload),
            });
            if (!response.ok) {
              const err = await response.json();
              throw new Error(err.error || 'Failed to update document');
            }
            savedDoc = await response.json();
          } else {
            const response = await fetch(`${DOCUMENTS_API}/${d.Id}`, {
              method: 'PUT', headers, body: JSON.stringify(d),
            });
            if (!response.ok) {
              const err = await response.json();
              throw new Error(err.error || 'Failed to update document');
            }
            savedDoc = await response.json();
          }
          gridRef.current?.closeEdit();
          // Full reload to ensure Resource, EVA fields, and dates refresh correctly
          await reloadDocuments({ silent: true });
        }
        isEditingRef.current = false;
        setTimeout(() => updateGridSelectionSummary(), 0);
        showNotification(args.action === 'add' ? 'Document created successfully' : 'Document updated successfully', 'success');
      } catch (err) {
        showNotification(err.message, 'error');
      }
    }
  };

  return (
    <div className="control-pane">
      <div className="documents-page">
        <div className="documents-main control-section">
        {notification && (
          <div className={`notification-banner ${notification.type}`}>
            <span>{notification.message}</span>
            <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
          </div>
        )}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '20px',
          padding: '6px 12px', backgroundColor: '#f8f9fa',
          borderBottom: '1px solid #e0e0e0', fontSize: '13px', color: '#555'
        }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
            <div
              onClick={() => setShowObsolete(prev => !prev)}
              style={{
                width: '36px', height: '20px', borderRadius: '10px',
                backgroundColor: showObsolete ? '#1976d2' : '#ccc',
                position: 'relative', cursor: 'pointer',
                transition: 'background-color 0.2s'
              }}
            >
              <div style={{
                width: '16px', height: '16px', borderRadius: '50%',
                backgroundColor: '#fff', position: 'absolute',
                top: '2px', left: showObsolete ? '18px' : '2px',
                transition: 'left 0.2s',
                boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
              }} />
            </div>
            <span>Show Obsolete & Cancelled</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
            <div
              onClick={() => setShowTaskColumns(prev => !prev)}
              style={{
                width: '36px', height: '20px', borderRadius: '10px',
                backgroundColor: showTaskColumns ? '#1976d2' : '#ccc',
                position: 'relative', cursor: 'pointer',
                transition: 'background-color 0.2s'
              }}
            >
              <div style={{
                width: '16px', height: '16px', borderRadius: '50%',
                backgroundColor: '#fff', position: 'absolute',
                top: '2px', left: showTaskColumns ? '18px' : '2px',
                transition: 'left 0.2s',
                boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
              }} />
            </div>
            <span>Show EVA columns</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}>
            <div
              onClick={() => setShowTasks(prev => !prev)}
              style={{
                width: '36px', height: '20px', borderRadius: '10px',
                backgroundColor: showTasks ? '#1976d2' : '#ccc',
                position: 'relative', cursor: 'pointer',
                transition: 'background-color 0.2s'
              }}
            >
              <div style={{
                width: '16px', height: '16px', borderRadius: '50%',
                backgroundColor: '#fff', position: 'absolute',
                top: '2px', left: showTasks ? '18px' : '2px',
                transition: 'left 0.2s',
                boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
              }} />
            </div>
            <span>Show Tasks</span>
          </label>
        </div>
        {isLoadingDocuments && documentData.length === 0 && (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            position: 'absolute', inset: 0, zIndex: 10,
            backgroundColor: 'rgba(255,255,255,0.85)'
          }}>
            <div style={{ textAlign: 'center', color: '#666' }}>
              <div className="e-spinner-pane" style={{ position: 'relative', display: 'inline-block', width: 36, height: 36 }}>
                <svg viewBox="0 0 36 36" width="36" height="36" style={{ animation: 'spin 1s linear infinite' }}>
                  <circle cx="18" cy="18" r="14" fill="none" stroke="#1976d2" strokeWidth="3" strokeDasharray="60 30" />
                </svg>
              </div>
              <div style={{ marginTop: 8, fontSize: 14 }}>Loading documents...</div>
            </div>
          </div>
        )}
        <div ref={gridWrapRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <GridComponent 
          key={gridKey}
          ref={gridRef}
          id="documentGrid"
          dataSource={filteredDocuments} 
          height={gridHeight}
          enableVirtualization={true}
          enableVirtualMaskRow={true}
          pageSettings={{ pageSize: 50 }}
          rowHeight={36}
          allowSorting={true}
          sortSettings={{ columns: [
            { field: 'GroupNumber', direction: 'Ascending' },
            { field: 'DocNumber', direction: 'Ascending' },
            { field: 'RevInternal', direction: 'Ascending' },
            { field: 'DocTypeId', direction: 'Ascending' }
          ]}}
          editSettings={editSettings} 
          allowFiltering={true} 
          filterSettings={filterSettings} 
          allowGrouping={true}
          groupSettings={groupSettings}
          toolbar={toolbar}
          allowResizing={true}
          toolbarClick={handleToolbarClick}
          actionComplete={handleActionComplete}
          actionBegin={handleActionBegin}
          dataBound={handleDataBound}
          rowSelected={updateGridSelectionSummary}
          rowDeselected={updateGridSelectionSummary}
          selectionSettings={{ type: 'Multiple', enableSimpleMultiRowSelection: false }}
        >
          <ColumnsDirective>
            <ColumnDirective field='Id' headerText='ID' width='60' textAlign='Right' isPrimaryKey={true} visible={false} />
            <ColumnDirective field='ResourceMemberId' headerText='Resource' width='80' minWidth='60' template={resourceTemplate} allowEditing={false} allowFiltering={false} allowSorting={false} visible={showTaskColumns} />
            <ColumnDirective field='TaskTypeId' headerText='Task Type' width='160' minWidth='140' editType='dropdownedit' edit={taskTypeEdit} template={taskTypeTemplate} visible={showTaskColumns} />
            <ColumnDirective field='WBSId' headerText='WBS' width='130' minWidth='110' editType='dropdownedit' edit={wbsEdit} template={wbsTemplate} visible={showTaskColumns} />
            <ColumnDirective field='BaselinePlannedHours' headerText='Baseline Planned Hrs' width='130' minWidth='130' textAlign='Right' editType='numericedit' validationRules={{ min: 0 }} format='N2' visible={showTaskColumns} />
            <ColumnDirective field='PlannedHours' headerText='Current Planned Hrs' width='130' minWidth='130' textAlign='Right' editType='numericedit' validationRules={{ required: true, min: 0 }} format='N2' template={plannedHoursTemplate} visible={showTaskColumns} />
            <ColumnDirective field='BaselineStartDate' headerText='Baseline Start' width='110' minWidth='110' type='date' format='yMd' textAlign='Right' editType='datepickeredit' visible={showTaskColumns} />
            <ColumnDirective field='BaselineFinishDate' headerText='Baseline Finish' width='110' minWidth='110' type='date' format='yMd' textAlign='Right' editType='datepickeredit' visible={showTaskColumns} />
            <ColumnDirective field='CurrentStartDate' headerText='Current Start' width='110' minWidth='110' type='date' format='yMd' textAlign='Right' editType='datepickeredit' visible={showTaskColumns} />
            <ColumnDirective field='CurrentFinishDate' headerText='Current Finish' width='110' minWidth='110' type='date' format='yMd' textAlign='Right' editType='datepickeredit' visible={showTaskColumns} />
            <ColumnDirective field='ReleaseDocLink' headerText='Document' width='70' minWidth='70' template={pdfIconTemplate} allowEditing={false} allowFiltering={false} allowSorting={false} textAlign='Center' />
            <ColumnDirective field='SubmittalItemId' headerText='Submittal' width='70' minWidth='70' template={submittalLinkTemplate} allowEditing={false} allowFiltering={false} allowSorting={false} textAlign='Center' />
            <ColumnDirective field='DocumentStatus' headerText='Status' width='90' minWidth='90' template={statusTemplate} allowEditing={false} />
            <ColumnDirective field='SubmittalStatus' visible={false} />
            <ColumnDirective field='SubmittalReturnStatus' visible={false} />
            <ColumnDirective field='SubmittalNumber' visible={false} />
            <ColumnDirective field='GroupNumber' headerText='Group' width='100' minWidth='100' editType='dropdownedit'
              edit={groupEdit}
            />
            <ColumnDirective field='GroupId' visible={false} />
            <ColumnDirective field='DocNumber' headerText='Document Number' width='150' minWidth='150' edit={docNumberEdit} validationRules={{ required: true, minLength: 3 }} />
            <ColumnDirective field='DocTypeId' headerText='Document Type' width='140' minWidth='140' editType='dropdownedit'
              edit={docTypeEdit}
            />
            <ColumnDirective field='RevInternal' headerText='Revision' width='80' minWidth='80' allowEditing={false} />
            <ColumnDirective field='DocTitle' headerText='Document Title' width='250' minWidth='250' validationRules={{ required: true, minLength: 5 }} />
            <ColumnDirective field='HoursOverridden' visible={false} />
            <ColumnDirective field='DateReleased' headerText='Date Released' width='130' minWidth='130' type='date' format='yMd' textAlign='Right' allowEditing={false} />
            <ColumnDirective field='DateRevised' headerText='Date Revised' width='130' minWidth='130' type='date' format='yMd' textAlign='Right' allowEditing={false} />
            <ColumnDirective field='ReleasedBy' headerText='Released By' width='120' minWidth='120' allowEditing={false} />
            <ColumnDirective field='RevisedBy' headerText='Revised By' width='120' minWidth='120' allowEditing={false} />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection, Group, VirtualScroll]} />
        </GridComponent>
        </div>
        </div>
      </div>

      {/* Assign User Modal */}
      <DocumentAssignUserModal
        isOpen={showAssignUserModal}
        onClose={() => { setShowAssignUserModal(false); setDocumentsForAssignUser([]); }}
        projectId={projectId}
        documentIds={documentsForAssignUser}
        onAssigned={() => {
          showNotification(`Resource assigned to ${documentsForAssignUser.length} document${documentsForAssignUser.length > 1 ? 's' : ''}.`, 'success');
          reloadDocuments({ silent: true }).then(() => setGridKey(k => k + 1));
        }}
      />

      {/* Submittal Assignment Modal */}
      {showSubmittalModal && (
        <div className="submittal-modal-overlay" onClick={handleOverlayClick}>
          <div className="submittal-modal">
            {notification && (
              <div className={`notification-banner ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                <span>{notification.message}</span>
                <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
              </div>
            )}
            <div className="submittal-modal-header">
              <div className="submittal-modal-header-content">
                <h3>Assign Document{selectedDocuments.length > 1 ? 's' : ''} to Submittal Item</h3>
                <div style={{ maxHeight: '60px', overflowY: 'auto', fontSize: '13px' }}>
                  {selectedDocuments.length === 1 ? (
                    <p style={{ margin: 0 }}><strong>Document:</strong> {selectedDocuments[0]?.DocNumber} - {selectedDocuments[0]?.DocTitle}</p>
                  ) : (
                    <p style={{ margin: 0 }}><strong>{selectedDocuments.length} Documents:</strong> {selectedDocuments.map(d => d.DocNumber).join(', ')}</p>
                  )}
                </div>
              </div>
              <button className="submittal-modal-close" onClick={closeModal} title="Close (Esc)">&times;</button>
            </div>
            <div className="submittal-modal-body">
              <TreeGridComponent
                dataSource={submittalTreeData}
                idMapping='TreeId'
                parentIdMapping='ParentId'
                treeColumnIndex={0}
                height="100%"
                allowSorting={true}
                allowFiltering={true}
                filterSettings={submittalFilterSettings}
                allowResizing={true}
                selectionSettings={{ type: 'Single' }}
                rowSelected={handleSubmittalSelection}
                enableCollapseAll={false}
              >
                <TreeColumnsDirective>
                  <TreeColumnDirective field='Description' headerText='Contract Section / Description' width='300' clipMode='EllipsisWithTooltip' />
                  <TreeColumnDirective field='SubmittalNumber' headerText='Submittal #' width='120' />
                  <TreeColumnDirective field='ItemNumber' headerText='Item #' width='80' />
                  <TreeColumnDirective field='Status' headerText='Status' width='110' />
                  <TreeColumnDirective field='Priority' headerText='Priority' width='90' />
                  <TreeColumnDirective field='Category' headerText='Type' width='160' />
                </TreeColumnsDirective>
                <TreeInject services={[TreeSort, TreeFilter, TreeResize, TreeSelection]} />
              </TreeGridComponent>
            </div>
            <div className="submittal-modal-footer">
              <div className="submittal-modal-selection-info">
                {selectedSubmittalItem 
                  ? <span>Selected: <strong>{selectedSubmittalItem.SubmittalNumber}</strong> - {selectedSubmittalItem.Description}</span>
                  : <span>Select a submittal item from the grid above</span>
                }
              </div>
              <div className="submittal-modal-actions">
                <button className="btn-cancel" onClick={closeModal}>Cancel</button>
                <button className="btn-save" onClick={handleSaveAssignment} disabled={!selectedSubmittalItem}>Save Assignment</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Approval Workflow Modal - higher z-index so it appears above Edit Revision modal when opened from it */}
      {showReleaseModal && releaseRecord && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 10100,
          display: 'flex', justifyContent: 'center', alignItems: 'center'
          }} onClick={handleCloseReleaseModal}>
          <div style={{
            backgroundColor: '#fff', borderRadius: '8px', padding: '0',
            width: '620px',
            maxWidth: '95vw',
            maxHeight: '92vh',
            overflow: 'auto',
            boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
          }} onClick={(e) => e.stopPropagation()}>
            {notification && (
              <div className={`notification-banner ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                <span>{notification.message}</span>
                <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
              </div>
            )}
            <div style={{ padding: '24px' }}>
            <h3 style={{ margin: '0 0 20px 0', fontSize: '18px', color: '#333', borderBottom: '1px solid #eee', paddingBottom: '12px' }}>
              Approval Workflow
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '14px', color: '#555' }}>
              <strong>{releaseRecord.DocNumber}</strong> — {releaseRecord.DocTitle}
            </p>
            {releaseRecord.DocumentStatus !== 'Released' && (
            <div style={{ 
              border: '1px solid #ccc', borderRadius: '4px', padding: '10px 12px',
              display: 'flex', alignItems: 'center', gap: '10px',
              backgroundColor: '#fafafa', marginBottom: '16px'
            }}>
              {(releaseRecord.PendingApprovalDocLink || releaseModalHasPendingPdf) ? (
                <>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" style={{ color: '#FFA500', flexShrink: 0 }}>
                    <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
                    <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
                    <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
                  </svg>
                  <span style={{ fontSize: '13px', color: '#333', fontWeight: '500', flex: 1 }}>Pending PDF — choose approvers below</span>
                  <div onClick={handleReleaseDocViewPending} style={{ cursor: 'pointer', padding: '4px' }} title="View PDF">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#1976d2' }}>
                      <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" fill="currentColor"/>
                    </svg>
                  </div>
                  {(releaseRecord.DocumentStatus || '').trim() === 'Pending Approval' && (
                    <div
                      onClick={() => setOpenDocumentApprovalModal({
                        documentId: releaseRecord.Id,
                        projectId: releaseRecord.ProjectId ?? projectId,
                        docNumber: releaseRecord.DocNumber,
                        docTitle: releaseRecord.DocTitle,
                        fullScreenOnly: true,
                      })}
                      style={{ cursor: 'pointer', padding: '4px' }}
                      title="Review & Annotate PDF"
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#7b1fa2' }}>
                        <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z" fill="currentColor" opacity="0.3"/>
                        <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" fill="currentColor"/>
                      </svg>
                    </div>
                  )}
                  <div onClick={() => document.getElementById('release-doc-upload')?.click()} style={{ cursor: 'pointer', padding: '4px' }} title="Replace PDF">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#616161' }}>
                      <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
                      <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
                      <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </div>
                  <div onClick={handleRemovePendingPdf} style={{ cursor: 'pointer', padding: '4px' }} title="Remove PDF">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#d32f2f' }}>
                      <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" fill="currentColor"/>
                    </svg>
                  </div>
                </>
              ) : releaseRecord.ReleaseDocLink ? (
                <>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" style={{ color: '#d32f2f', flexShrink: 0 }}>
                    <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
                    <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
                    <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
                  </svg>
                  <span style={{ fontSize: '13px', color: '#333', fontWeight: '500', flex: 1 }}>Release PDF Attached</span>
                  <div onClick={handleReleaseDocView} style={{ cursor: 'pointer', padding: '4px' }} title="View PDF">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#1976d2' }}>
                      <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" fill="currentColor"/>
                    </svg>
                  </div>
                  <div onClick={() => document.getElementById('release-doc-upload')?.click()} style={{ cursor: 'pointer', padding: '4px' }} title="Replace PDF">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#616161' }}>
                      <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
                      <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
                      <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </div>
                  <div onClick={handleReleaseDocDelete} style={{ cursor: 'pointer', padding: '4px' }} title="Remove PDF">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#d32f2f' }}>
                      <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" fill="currentColor"/>
                    </svg>
                  </div>
                </>
              ) : (
                <>
                  <span style={{ fontSize: '13px', color: '#999', flex: 1 }}>Upload a PDF to submit for approval</span>
                  <div onClick={() => document.getElementById('release-doc-upload')?.click()} style={{ cursor: 'pointer', padding: '4px' }} title="Upload PDF">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                      <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
                      <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
                      <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </div>
                </>
              )}
              <input type="file" id="release-doc-upload" accept=".pdf,application/pdf" style={{ display: 'none' }}
                onChange={(e) => { const file = e.target.files?.[0]; if (file) handleReleaseDocUpload(file); e.target.value = ''; }}
              />
            </div>
            )}

            {/* Tab bar: Current / History */}
            <div style={{ display: 'flex', gap: 0, borderBottom: '2px solid #e0e0e0', marginBottom: '14px' }}>
              {(releaseRecord.DocumentStatus === 'Released' ? ['history'] : ['current', 'history']).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setReleaseModalTab(tab)}
                  style={{
                    padding: '8px 18px', fontSize: '13px', fontWeight: releaseModalTab === tab ? 600 : 400,
                    color: releaseModalTab === tab ? '#1976d2' : '#666',
                    background: 'none', border: 'none', cursor: 'pointer',
                    borderBottom: releaseModalTab === tab ? '2px solid #1976d2' : '2px solid transparent',
                    marginBottom: '-2px',
                  }}
                >
                  {tab === 'current' ? 'Current' : 'History'}
                </button>
              ))}
            </div>

            {releaseModalTab === 'current' && (
              <>
                {(releaseRecord.DocumentStatus || '').trim() === 'Pending Approval' && !releaseModalHasPendingPdf ? (
                  <ApprovalWorkflowPanel
                    projectId={releaseRecord.ProjectId != null ? releaseRecord.ProjectId : projectId}
                    entityType="Document"
                    entityId={releaseRecord.Id}
                    onStatusChange={(newStatus) => {
                      const docId = releaseRecord.Id;
                      refreshDocumentInGrid(docId);
                      if (newStatus === 'Rejected') {
                        setShowReleaseModal(false);
                        setReleaseRecord(null);
                        showNotification('Document approval was rejected. Status reverted.', 'info');
                        return;
                      }
                      getAuthHeaders().then(headers =>
                        fetch(`${DOCUMENTS_API}/${docId}`, { headers })
                          .then(res => res.ok ? res.json() : null)
                          .then(doc => { if (doc) setReleaseRecord(doc); })
                          .catch(() => {})
                      );
                    }}
                    onOpenReview={(wfId) => setOpenDocumentApprovalModal({
                      documentId: releaseRecord.Id,
                      workflowId: wfId,
                      projectId: releaseRecord.ProjectId ?? projectId,
                      docNumber: releaseRecord.DocNumber,
                      docTitle: releaseRecord.DocTitle,
                      fullScreenOnly: true,
                    })}
                  />
                ) : (
                  <ApprovalWorkflowDialog
                    isOpen={true}
                    embedded={true}
                    onClose={() => {}}
                    projectId={releaseRecord.ProjectId != null ? releaseRecord.ProjectId : projectId}
                    entityType="Document"
                    entityId={releaseRecord.Id}
                    entityLabel={`Document ${releaseRecord.DocNumber} — ${releaseRecord.DocTitle}`}
                    submitDisabled={!releaseRecord.PendingApprovalDocLink && !releaseModalHasPendingPdf}
                    submitDisabledMessage={(!releaseRecord.PendingApprovalDocLink && !releaseModalHasPendingPdf) ? 'Upload a PDF above first, then select approvers and submit.' : null}
                    onWorkflowStarted={() => {
                      const docId = releaseRecord.Id;
                      setShowReleaseModal(false);
                      setReleaseRecord(null);
                      setReleaseModalHasPendingPdf(false);
                      setShowApprovalWorkflowDialog(false);
                      setDocumentForApprovalWorkflow(null);
                      closeRevisionModal(true);
                      refreshDocumentInGrid(docId);
                      showNotification('Document submitted for approval.', 'success');
                    }}
                  />
                )}
              </>
            )}

            {releaseModalTab === 'history' && (
              <WorkflowHistoryPanel
                entityType="Document"
                entityId={releaseRecord.Id}
                onViewMarkups={(wfId) => setOpenDocumentApprovalModal({
                  documentId: releaseRecord.Id,
                  workflowId: wfId,
                  projectId: releaseRecord.ProjectId ?? projectId,
                  docNumber: releaseRecord.DocNumber,
                  docTitle: releaseRecord.DocTitle,
                  fullScreenOnly: true,
                })}
              />
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', borderTop: '1px solid #eee', paddingTop: '16px' }}>
              <button onClick={handleCloseReleaseModal}
                style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #ccc', backgroundColor: '#f5f5f5', color: '#333' }}>
                Close
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* Document approval modal (approver: view PDF, approve/reject) */}
      {openDocumentApprovalModal && (
        <DocumentApprovalModal
          documentId={openDocumentApprovalModal.documentId}
          workflowId={openDocumentApprovalModal.workflowId}
          workflowStepId={openDocumentApprovalModal.workflowStepId}
          projectId={openDocumentApprovalModal.projectId}
          docNumber={openDocumentApprovalModal.docNumber}
          docTitle={openDocumentApprovalModal.docTitle}
          fullScreenOnly={openDocumentApprovalModal.fullScreenOnly}
          onClose={() => {
            const docId = openDocumentApprovalModal.documentId;
            setOpenDocumentApprovalModal(null);
            openedApprovalFromUrlRef.current = null;
            refreshDocumentInGrid(docId);
            if (typeof window !== 'undefined' && window.history.replaceState) {
              const u = new URL(window.location.href);
              u.searchParams.delete('approveDoc');
              u.searchParams.delete('workflowId');
              u.searchParams.delete('workflowStepId');
              window.history.replaceState({}, '', u.pathname + u.search);
            }
          }}
          onDecisionComplete={() => {
            const docId = openDocumentApprovalModal.documentId;
            setOpenDocumentApprovalModal(null);
            openedApprovalFromUrlRef.current = null;
            refreshDocumentInGrid(docId);
            if (typeof window !== 'undefined' && window.history.replaceState) {
              const u = new URL(window.location.href);
              u.searchParams.delete('approveDoc');
              u.searchParams.delete('workflowId');
              u.searchParams.delete('workflowStepId');
              window.history.replaceState({}, '', u.pathname + u.search);
            }
          }}
        />
      )}

      {/* View rejection feedback: pending PDF with approver markup overlaid */}
      {viewRejectionModal && (
        <div
          className="rfi-modal-overlay"
          style={{ zIndex: 10200 }}
          onClick={(e) => { if (e.target === e.currentTarget) { const docId = viewRejectionModal.documentId; setViewRejectionModal(null); refreshDocumentInGrid(docId); } }}
        >
          <div
            className="rfi-modal-content"
            style={{ maxWidth: '900px', width: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #eee' }}>
              <h3 style={{ margin: 0, fontSize: '18px', color: '#333' }}>
                Rejection feedback — {viewRejectionModal.docNumber} {viewRejectionModal.docTitle ? `— ${viewRejectionModal.docTitle}` : ''}
              </h3>
              <button type="button" onClick={() => { const docId = viewRejectionModal.documentId; setViewRejectionModal(null); refreshDocumentInGrid(docId); openedApprovalFromUrlRef.current = null; if (typeof window !== 'undefined' && window.history.replaceState) { const u = new URL(window.location.href); u.searchParams.delete('approveDoc'); u.searchParams.delete('showRejection'); window.history.replaceState({}, '', u.pathname + u.search); } }} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', fontSize: '20px', color: '#666' }} aria-label="Close">&times;</button>
            </div>
            <div style={{ flex: 1, minHeight: '400px' }}>
              <PDFViewer
                documentId={viewRejectionModal.documentId}
                documentTitle={viewRejectionModal.docTitle}
                usePending={true}
                showBackButton={false}
                initialAnnotationJson={rejectionMarkupJson}
              />
            </div>
            <div style={{ padding: '12px 20px', borderTop: '1px solid #eee' }}>
              <button type="button" onClick={() => { const docId = viewRejectionModal.documentId; setViewRejectionModal(null); refreshDocumentInGrid(docId); openedApprovalFromUrlRef.current = null; if (typeof window !== 'undefined' && window.history.replaceState) { const u = new URL(window.location.href); u.searchParams.delete('approveDoc'); u.searchParams.delete('showRejection'); window.history.replaceState({}, '', u.pathname + u.search); } }} style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #ccc', background: '#f5f5f5', color: '#333' }}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Revision Form Modal */}
      {showRevisionModal && revisionRecord && (() => {
        const docStatusId = revisionRecord.DocumentStatusId != null ? Number(revisionRecord.DocumentStatusId) : null;
        const isInRevisionById = revisionEditableStatusIds.length > 0 && docStatusId != null && !Number.isNaN(docStatusId) && revisionEditableStatusIds.indexOf(docStatusId) !== -1;
        const docStatus = (revisionRecord.DocumentStatus || '').trim().replace(/\s+/g, ' ');
        const isInRevisionByName = docStatus === 'In Revision' || docStatus === 'InRevision' || docStatus.toLowerCase() === 'in revision';
        const isInRevision = isInRevisionById || (revisionEditableStatusIds.length === 0 && isInRevisionByName);
        // Lock all fields when Released (create mode); in edit mode lock when document is not In Revision (by status ID)
        const isRevisionFormLocked = revisionModalMode === 'create' || (revisionModalMode === 'edit' && !isInRevision);
        return (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 10000,
          display: 'flex', justifyContent: 'center', alignItems: 'flex-start',
          paddingTop: '40px', overflowY: 'auto'
        }} onClick={closeRevisionModal}>
          <div style={{
            backgroundColor: '#fff', borderRadius: '8px', padding: '0',
            width: '920px', maxWidth: '95vw', boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
            marginBottom: '40px'
          }} onClick={(e) => e.stopPropagation()}>
            {notification && (
              <div className={`notification-banner ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                <span>{notification.message}</span>
                <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
              </div>
            )}
            {/* Header */}
            <div style={{ padding: '16px 24px', borderBottom: '1px solid #e0e0e0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '18px', color: '#333' }}>
                {revisionModalMode === 'create' ? 'Create Revision' : 'Edit Revision'} &mdash; {[revisionRecord.DocumentNumberPrefix ?? projectDocumentNumberPrefix, revisionRecord.DocNumber, revisionRecord.DocTypeId, revisionRecord.RevInternal].filter(Boolean).join(' - ')}
              </h3>
              <button type="button" className="rfi-modal-close" onClick={closeRevisionModal} aria-label="Close">&times;</button>
            </div>

            {/* Form Body */}
            <div style={{ padding: '20px 24px' }}>
              {/* Revision Type toggle + Project Phase */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '6px' }}>Revision Type</label>
                <div className="revision-type-toggle">
                  <button type="button"
                    disabled={isRevisionFormLocked}
                    className={revisionFormData.RevisionType === 'drawingCorrection' ? 'active' : ''}
                    onClick={() => !isRevisionFormLocked && setRevisionFormData(prev => ({ ...prev, RevisionType: 'drawingCorrection' }))}>
                    Drawing Correction
                  </button>
                  <button type="button"
                    disabled={isRevisionFormLocked}
                    className={revisionFormData.RevisionType === 'projectModification' ? 'active' : ''}
                    onClick={() => !isRevisionFormLocked && setRevisionFormData(prev => ({ ...prev, RevisionType: 'projectModification' }))}>
                    Project Modification
                  </button>
                </div>
                <div style={{ marginTop: '12px' }}>
                  <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Project Phase <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                  <select value={revisionFormData.ProjectPhase}
                    disabled={isRevisionFormLocked}
                    onChange={(e) => {
                      const phase = e.target.value;
                      setRevisionFormData(prev => {
                        const next = { ...prev, ProjectPhase: phase };
                        if (phase === 'In Design') {
                          next.ItemsUnderConstruction = 'Use As-Is';
                          next.ItemsManufactured = 'Use As-Is';
                          next.ItemsDelivered = 'Use As-Is';
                          next.PriceChange = 'No';
                          next.ScheduleChange = 'No';
                          return next;
                        }
                        const commercial = getCommercialFromEffect(phase, prev.ItemsUnderConstruction, prev.ItemsManufactured, prev.ItemsDelivered);
                        if (commercial) Object.assign(next, commercial);
                        return next;
                      });
                    }}
                    style={{ width: '100%', maxWidth: '280px', padding: '6px 8px', fontSize: '13px', border: '1px solid #ddd', borderRadius: '4px', ...(isRevisionFormLocked && { background: '#f5f5f5', cursor: 'not-allowed' }) }}>
                    <option value="">-- Select --</option>
                    {PROJECT_PHASE_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
              </div>

              {/* Top row: Revision Cause, Document Type, Document Number, Hours */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 120px', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Revision Cause{revisionModalMode === 'edit' && <span style={{ color: '#c62828', fontSize: '11px' }}> (required)</span>}</label>
                  <select value={revisionFormData.RevisionCause}
                    disabled={isRevisionFormLocked}
                    onChange={(e) => setRevisionFormData(prev => ({ ...prev, RevisionCause: e.target.value }))}
                    style={{ width: '100%', padding: '6px 8px', fontSize: '13px', border: `1px solid ${revisionModalMode === 'edit' && !revisionFormData.RevisionCause ? '#e57373' : '#ccc'}`, borderRadius: '4px', ...(isRevisionFormLocked && { background: '#f5f5f5', cursor: 'not-allowed' }) }}>
                    <option value="">-- Select --</option>
                    {REVISION_CAUSE_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Document Type</label>
                  <select value={revisionFormData.RevisionDocType}
                    disabled={isRevisionFormLocked}
                    onChange={(e) => setRevisionFormData(prev => ({ ...prev, RevisionDocType: e.target.value }))}
                    style={{ width: '100%', padding: '6px 8px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', ...(isRevisionFormLocked && { background: '#f5f5f5', cursor: 'not-allowed' }) }}>
                    <option value="">-- Select --</option>
                    {REVISION_DOC_TYPE_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Document Number</label>
                  <input type="text" value={revisionFormData.RevisionDocNumber}
                    readOnly={isRevisionFormLocked}
                    onChange={(e) => setRevisionFormData(prev => ({ ...prev, RevisionDocNumber: e.target.value }))}
                    placeholder="NC or design request #"
                    style={{ width: '100%', padding: '6px 8px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box', ...(isRevisionFormLocked && { background: '#f5f5f5', cursor: 'not-allowed' }) }} />
                </div>
                <div>
                  <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Hours</label>
                  <input type="number" min="0" value={revisionFormData.RevisionHours}
                    readOnly={isRevisionFormLocked}
                    onChange={(e) => setRevisionFormData(prev => ({ ...prev, RevisionHours: parseFloat(e.target.value) || 0 }))}
                    style={{ width: '100%', padding: '6px 8px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box', ...(isRevisionFormLocked && { background: '#f5f5f5', cursor: 'not-allowed' }) }} />
                </div>
              </div>

              {/* Middle: Description */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Description (optional)</label>
                <RichTextPreview
                  value={revisionFormData.RevisionDescription}
                  label="Revision Description"
                  onExpand={isRevisionFormLocked ? undefined : () => setRevisionEditorOpen(true)}
                />
              </div>

              {/* Effect Analysis (mandatory); Price/Schedule derived from phase + effect, not shown */}
              <div style={{ borderTop: '1px solid #eee', paddingTop: '16px' }}>
                <div>
                  <h4 style={{ margin: '0 0 10px 0', fontSize: '13px', fontWeight: 700, color: '#333' }}>Effect Analysis <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div>
                      <label style={{ fontSize: '12px', color: '#555', display: 'block', marginBottom: '2px' }}>Items Under Construction <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <select value={revisionFormData.ItemsUnderConstruction}
                        disabled={isRevisionFormLocked}
                        onChange={(e) => {
                          const v = e.target.value;
                          setRevisionFormData(prev => {
                            const next = { ...prev, ItemsUnderConstruction: v };
                            if (prev.ProjectPhase === 'In Design') return next;
                            const commercial = getCommercialFromEffect(prev.ProjectPhase, v, prev.ItemsManufactured, prev.ItemsDelivered);
                            if (commercial) Object.assign(next, commercial);
                            return next;
                          });
                        }}
                        style={{ width: '100%', padding: '5px 8px', fontSize: '13px', border: `1px solid ${!revisionFormData.ItemsUnderConstruction ? '#e57373' : '#ccc'}`, borderRadius: '4px', ...(isRevisionFormLocked && { background: '#f5f5f5', cursor: 'not-allowed' }) }}>
                        <option value="">-- Select --</option>
                        {EFFECT_ANALYSIS_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', color: '#555', display: 'block', marginBottom: '2px' }}>Items Manufactured <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <select value={revisionFormData.ItemsManufactured}
                        disabled={isRevisionFormLocked}
                        onChange={(e) => {
                          const v = e.target.value;
                          setRevisionFormData(prev => {
                            const next = { ...prev, ItemsManufactured: v };
                            if (prev.ProjectPhase === 'In Design') return next;
                            const commercial = getCommercialFromEffect(prev.ProjectPhase, prev.ItemsUnderConstruction, v, prev.ItemsDelivered);
                            if (commercial) Object.assign(next, commercial);
                            return next;
                          });
                        }}
                        style={{ width: '100%', padding: '5px 8px', fontSize: '13px', border: `1px solid ${!revisionFormData.ItemsManufactured ? '#e57373' : '#ccc'}`, borderRadius: '4px', ...(isRevisionFormLocked && { background: '#f5f5f5', cursor: 'not-allowed' }) }}>
                        <option value="">-- Select --</option>
                        {EFFECT_ANALYSIS_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '12px', color: '#555', display: 'block', marginBottom: '2px' }}>Items Delivered <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <select value={revisionFormData.ItemsDelivered}
                        disabled={isRevisionFormLocked}
                        onChange={(e) => {
                          const v = e.target.value;
                          setRevisionFormData(prev => {
                            const next = { ...prev, ItemsDelivered: v };
                            if (prev.ProjectPhase === 'In Design') return next;
                            const commercial = getCommercialFromEffect(prev.ProjectPhase, prev.ItemsUnderConstruction, prev.ItemsManufactured, v);
                            if (commercial) Object.assign(next, commercial);
                            return next;
                          });
                        }}
                        style={{ width: '100%', padding: '5px 8px', fontSize: '13px', border: `1px solid ${!revisionFormData.ItemsDelivered ? '#e57373' : '#ccc'}`, borderRadius: '4px', ...(isRevisionFormLocked && { background: '#f5f5f5', cursor: 'not-allowed' }) }}>
                        <option value="">-- Select --</option>
                        {EFFECT_ANALYSIS_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer - different buttons per mode; edit actions disabled when form locked (status not In Revision) */}
            <div className="rfi-modal-footer" style={{ padding: '16px 24px' }}>
              {revisionModalMode === 'edit' && (
                <button type="button" className="cancel-btn" disabled={isRevisionFormLocked} onClick={handleRevisionCancelRevision} style={{ marginRight: 'auto', color: '#c62828' }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="15" y1="9" x2="9" y2="15" />
                    <line x1="9" y1="9" x2="15" y2="15" />
                  </svg>
                  Cancel Revision
                </button>
              )}
              {revisionModalMode === 'edit' && isInRevision && (
                <button type="button" className="save-btn" onClick={() => { setReleaseModalHasPendingPdf(false); setReleaseModalTab('current'); setReleaseRecord(revisionRecord); setShowReleaseModal(true); }} style={{ marginRight: '8px' }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                  Approval Workflow
                </button>
              )}
              <div style={{ flex: 1 }} />
              <button type="button" className="cancel-btn" onClick={closeRevisionModal}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
                Cancel
              </button>
              {revisionModalMode === 'create' && (
                <button type="button" className="save-btn" onClick={handleCreateRevision}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M17 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm2 16H5V5h11.17L19 7.83V19zm-7-7c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zM6 6h9v4H6z" />
                  </svg>
                  Create Revision
                </button>
              )}
              {revisionModalMode === 'edit' && (
                <>
                  <button type="button" className="save-btn" disabled={isRevisionFormLocked} onClick={() => handleRevisionSave(false)}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm2 16H5V5h11.17L19 7.83V19zm-7-7c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zM6 6h9v4H6z" />
                    </svg>
                    Save
                  </button>
                  <button type="button" className="save-btn" disabled={isRevisionFormLocked} onClick={() => handleRevisionSave(true)}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm2 16H5V5h11.17L19 7.83V19zm-7-7c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zM6 6h9v4H6z" />
                    </svg>
                    Save &amp; Close
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {/* Revision Description Rich Text Editor Modal */}
      <RichTextEditorModal
        isOpen={revisionEditorOpen}
        label="Revision Description"
        value={revisionFormData.RevisionDescription}
        onChange={(html) => setRevisionFormData(prev => ({ ...prev, RevisionDescription: html }))}
        onClose={() => setRevisionEditorOpen(false)}
      />

      {showEcrChooser && ecrChooserDoc && (() => {
        const docs = Array.isArray(ecrChooserDoc) ? ecrChooserDoc : [ecrChooserDoc];
        const subtitle = docs.length === 1
          ? `${docs[0].DocNumber} — ${docs[0].DocTitle || ''}`
          : `${docs.length} documents selected`;
        return (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 10000,
          display: 'flex', justifyContent: 'center', alignItems: 'center'
        }} onClick={() => { setShowEcrChooser(false); setEcrChooserDoc(null); }}>
          <div style={{
            backgroundColor: '#fff', borderRadius: '8px', padding: '0',
            width: '400px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
          }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #e0e0e0' }}>
              <h3 style={{ margin: 0, fontSize: '16px', color: '#333' }}>
                Engineering Change Request
              </h3>
              <div style={{ fontSize: '13px', color: '#666', marginTop: '4px' }}>
                {subtitle}
              </div>
            </div>
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button onClick={handleEcrCreateNew}
                style={{ padding: '10px 16px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff', fontWeight: 500 }}>
                Create New Request
              </button>
              <button onClick={handleEcrViewAll}
                style={{ padding: '10px 16px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#fff', color: '#1976d2', fontWeight: 500 }}>
                View All Requests
              </button>
              <button onClick={() => { setShowEcrChooser(false); setEcrChooserDoc(null); }}
                style={{ padding: '10px 16px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #ccc', backgroundColor: '#f5f5f5', color: '#333' }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
        );
      })()}

    </div>
  );
}

export default Documents;
