import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection, Group } from '@syncfusion/ej2-react-grids';
import { TreeGridComponent, ColumnsDirective as TreeColumnsDirective, ColumnDirective as TreeColumnDirective, Inject as TreeInject, Sort as TreeSort, Filter as TreeFilter, Resize as TreeResize, Selection as TreeSelection } from '@syncfusion/ej2-react-treegrid';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import API_BASE_URL from '../config/api';
import { getAuthHeaders, getAuthHeadersMultipart } from '../utils/auth';

const DOCUMENTS_API = `${API_BASE_URL}/api/documents`;
const DOCUMENT_TYPES_API = `${API_BASE_URL}/api/document-types`;
const GROUPS_API = `${API_BASE_URL}/api/groups`;
const SUBMITTALS_API = `${API_BASE_URL}/api/submittals`;
const SUBMITTAL_DOCS_API = `${API_BASE_URL}/api/submittal-documents`;
const SUBMITTAL_STATUSES_API = `${API_BASE_URL}/api/submittal-workflow-status`;
const RETURN_STATUSES_API = `${API_BASE_URL}/api/submittal-statuses`;
const TASKS_API = `${API_BASE_URL}/api/tasks`;
const DOC_STATUS_API = `${API_BASE_URL}/api/document-status`;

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

function DataGrid({ projectId }) {
  const [showSubmittalModal, setShowSubmittalModal] = useState(false);
  const [selectedDocuments, setSelectedDocuments] = useState([]);
  const [selectedSubmittalItem, setSelectedSubmittalItem] = useState(null);
  const [documentData, setDocumentData] = useState([]);
  const [documentTypes, setDocumentTypes] = useState([]);
  const [groups, setGroups] = useState([]);
  const [notification, setNotification] = useState(null);
  const [showReleaseModal, setShowReleaseModal] = useState(false);
  const [releaseRecord, setReleaseRecord] = useState(null);
  const [submittalStatusColors, setSubmittalStatusColors] = useState({});
  const [returnStatusColors, setReturnStatusColors] = useState({});
  const [docStatusIcons, setDocStatusIcons] = useState({});
  const [submittalStatusIcons, setSubmittalStatusIcons] = useState({});
  const [returnStatusIcons, setReturnStatusIcons] = useState({});
  const [submittalsData, setSubmittalItemsData] = useState([]);
  const [showObsolete, setShowObsolete] = useState(false);
  const [linkableTasks, setLinkableTasks] = useState([]);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [selectedTaskForAssign, setSelectedTaskForAssign] = useState(null);
  const [taskDocsToAssign, setTaskDocsToAssign] = useState([]);
  const [showReviseModal, setShowReviseModal] = useState(false);
  const [reviseRecord, setReviseRecord] = useState(null);
  const [showCancelRevModal, setShowCancelRevModal] = useState(false);
  const [cancelRevRecord, setCancelRevRecord] = useState(null);
  const gridRef = useRef(null);
  const groupsRef = useRef([]);
  const documentTypesRef = useRef([]);
  const linkableTasksRef = useRef([]);
  const scrollPositionRef = useRef(null);
  const initialLoadRef = useRef(true);
  const prevDataJsonRef = useRef(null);
  const collapsedGroupsRef = useRef([]);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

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

  const fetchDocuments = useCallback(async () => {
    try {
      const url = projectId ? `${DOCUMENTS_API}?projectId=${projectId}` : DOCUMENTS_API;
      const headers = await getAuthHeaders();
      const response = await fetch(url, { headers });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const newJson = JSON.stringify(data);

      // Skip re-render if data hasn't changed
      if (prevDataJsonRef.current === newJson) return;

      // Data changed — save grid state before updating
      saveGridState();
      prevDataJsonRef.current = newJson;
      setDocumentData(data);
    } catch (err) {
      showNotification('Failed to load documents: ' + err.message, 'error');
    }
  }, [projectId, saveGridState]);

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

  const fetchLinkableTasks = useCallback(async () => {
    try {
      const url = projectId
        ? `${TASKS_API}?projectId=${projectId}&documentLinkable=1`
        : `${TASKS_API}?documentLinkable=1`;
      const headers = await getAuthHeaders();
      const response = await fetch(url, { headers });
      if (response.ok) {
        const data = await response.json();
        setLinkableTasks(data);
        linkableTasksRef.current = data;
      }
    } catch (err) {
      // Error handled silently
    }
  }, [projectId]);

  useEffect(() => {
    fetchDocuments();
    fetchSubmittals();
    fetchLinkableTasks();
    const loadLookups = async () => {
      const headers = await getAuthHeaders();
      fetch(DOCUMENT_TYPES_API, { headers })
        .then(res => res.json())
        .then(data => { setDocumentTypes(data); documentTypesRef.current = data.map(dt => dt.Type); })
        .catch(() => { /* Error handled silently */ });
      fetch(`${GROUPS_API}?projectId=${projectId || 1}`, { headers })
        .then(res => res.json())
        .then(data => { setGroups(data); groupsRef.current = data; })
        .catch(() => { /* Error handled silently */ });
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
        })
        .catch(() => { /* Error handled silently */ });
    };
    loadLookups();
  }, [fetchDocuments, fetchSubmittals, fetchLinkableTasks, projectId]);

  // Filter out obsolete/cancelled documents unless toggle is on
  const filteredDocuments = useMemo(() => {
    if (showObsolete) return documentData;
    return documentData.filter(d => d.DocumentStatus !== 'Obsolete' && d.DocumentStatus !== 'Cancelled');
  }, [documentData, showObsolete]);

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

  // PDF icon template
  const pdfIconTemplate = (props) => {
    if (!props.ReleaseDocLink) return null;
    const handleClick = async (e) => {
      e.stopPropagation();
      try {
        const headers = await getAuthHeaders();
        const response = await fetch(`${API_BASE_URL}/api/upload/document/${props.Id}/view`, { headers });
        const result = await response.json();
        if (response.ok && result.url) window.open(result.url, '_blank');
        else showNotification(result.error || 'Failed to get document URL', 'error');
      } catch (err) {
        showNotification('Failed to view document: ' + err.message, 'error');
      }
    };
    return (
      <div onClick={handleClick} style={{ cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }} title="View Release PDF">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ color: '#d32f2f' }}>
          <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
          <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
          <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
        </svg>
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
      <div onClick={handleClick} style={{ cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }} title={`Open Submittal ${props.SubmittalNumber} in new tab`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1976d2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
          <polyline points="15 3 21 3 21 9"/>
          <line x1="10" y1="14" x2="21" y2="3"/>
        </svg>
      </div>
    );
  };

  // Release document handlers
  const handleReleaseDocUpload = async (file) => {
    if (!file || !releaseRecord) return;
    if (file.type !== 'application/pdf') {
      showNotification('Please select a PDF file.', 'error');
      return;
    }
    try {
      showNotification(`Uploading "${file.name}"...`, 'info');
      const formData = new FormData();
      formData.append('file', file);
      const uploadHeaders = await getAuthHeadersMultipart();
      const response = await fetch(`${API_BASE_URL}/api/upload/document/${releaseRecord.Id}`, {
        method: 'POST', headers: uploadHeaders, body: formData
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Upload failed');
      showNotification('Document released and PDF uploaded!', 'success');
      setShowReleaseModal(false);
      setReleaseRecord(null);
      await fetchDocuments();
    } catch (error) {
      showNotification('Failed to upload: ' + error.message, 'error');
    }
  };

  const handleReleaseDocView = async () => {
    if (!releaseRecord) return;
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${API_BASE_URL}/api/upload/document/${releaseRecord.Id}/view`, { headers });
      const result = await response.json();
      if (response.ok && result.url) window.open(result.url, '_blank');
      else showNotification(result.error || 'Failed to get document URL', 'error');
    } catch (err) {
      showNotification('Failed to view document: ' + err.message, 'error');
    }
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
      setReleaseRecord(prev => ({ ...prev, ReleaseDocLink: null }));
      await fetchDocuments();
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  // Revise document handler - opens confirmation modal
  const handleReviseDocument = () => {
    const selectedRecords = gridRef.current.getSelectedRecords();
    if (selectedRecords.length === 0) {
      showNotification('Please select a document to revise.', 'error');
      return;
    }
    if (selectedRecords.length > 1) {
      showNotification('Please select only one document to revise.', 'error');
      return;
    }
    const doc = selectedRecords[0];
    if (doc.DocumentStatus !== 'Released') {
      showNotification('Only Released documents can be revised. Current status: ' + (doc.DocumentStatus || 'Unknown'), 'error');
      return;
    }
    setReviseRecord(doc);
    setShowReviseModal(true);
  };

  const confirmReviseDocument = async () => {
    if (!reviseRecord) return;
    const doc = reviseRecord;
    setShowReviseModal(false);
    setReviseRecord(null);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${DOCUMENTS_API}/${doc.Id}/revise`, {
        method: 'POST', headers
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
      await fetchDocuments();
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  // Cancel revision handler - opens confirmation modal
  const handleCancelRevision = () => {
    const selectedRecords = gridRef.current.getSelectedRecords();
    if (selectedRecords.length === 0) {
      showNotification('Please select a document revision to cancel.', 'error');
      return;
    }
    if (selectedRecords.length > 1) {
      showNotification('Please select only one document to cancel revision.', 'error');
      return;
    }
    const doc = selectedRecords[0];
    if (!doc.OriginalDocumentId) {
      showNotification('This is an original document, not a revision. Cannot cancel revision.', 'error');
      return;
    }
    setCancelRevRecord(doc);
    setShowCancelRevModal(true);
  };

  const confirmCancelRevision = async () => {
    if (!cancelRevRecord) return;
    const doc = cancelRevRecord;
    setShowCancelRevModal(false);
    setCancelRevRecord(null);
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
      // Clear cache to force refresh after deletion
      prevDataJsonRef.current = null;
      await fetchDocuments();
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const filterSettings = { type: 'Excel' };
  const groupSettings = { columns: ['GroupNumber'], showDropArea: true, showGroupedColumn: true };
  const toolbar = [
    { text: 'Release Document', tooltipText: 'Release selected document with PDF', id: 'releaseDocument', prefixIcon: 'e-circle-check' },
    { text: 'Revise', tooltipText: 'Create a new revision of the selected document', id: 'reviseDocument', prefixIcon: 'e-edit' },
    { text: 'Cancel Revision', tooltipText: 'Cancel the selected revision and rollback', id: 'cancelRevision', prefixIcon: 'e-undo' },
    'Add', 'Edit', 'Delete', 'Update', 'Cancel',
    { text: 'Assign Submittal', id: 'assignSubmittal' },
    { text: 'Remove Submittal', id: 'removeSubmittal' },
    { text: 'Assign Task', id: 'assignTask' },
    { text: 'Remove Task', id: 'removeTask' },
    { text: 'Expand All', tooltipText: 'Expand All Groups', id: 'expandAll', prefixIcon: 'e-expand' },
    { text: 'Collapse All', tooltipText: 'Collapse All Groups', id: 'collapseAll', prefixIcon: 'e-collapse' }
  ];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: true };

  const groupEdit = {
    create: () => document.createElement('input'),
    read: (el) => {
      if (el?.ej2_instances?.[0]) return el.ej2_instances[0].value;
      return null;
    },
    destroy: (el) => { if (el?.ej2_instances?.[0]) el.ej2_instances[0].destroy(); },
    write: (args) => {
      const ds = groupsRef.current.map(g => ({ Id: g.Id, GroupNumber: g.GroupNumber }));
      ds.unshift({ Id: null, GroupNumber: '(None)' });
      new DropDownList({
        dataSource: ds,
        fields: { text: 'GroupNumber', value: 'Id' },
        value: args.rowData.GroupId || null,
        placeholder: 'Select Group',
        floatLabelType: 'Never',
        popupHeight: '300px',
        change: (e) => {
          if (args.rowData) {
            args.rowData.GroupId = e.value;
          }
        }
      }).appendTo(args.element);
    }
  };

  const docTypeEdit = {
    create: () => document.createElement('input'),
    read: (el) => el?.ej2_instances?.[0]?.value || '',
    destroy: (el) => { if (el?.ej2_instances?.[0]) el.ej2_instances[0].destroy(); },
    write: (args) => {
      new DropDownList({
        dataSource: documentTypesRef.current,
        value: args.rowData[args.column.field] || '',
        placeholder: 'Select Document Type',
        floatLabelType: 'Never',
        popupHeight: '300px'
      }).appendTo(args.element);
    }
  };

  // Task dropdown editor for linking documents to tasks
  const taskEdit = {
    create: () => document.createElement('input'),
    read: (el) => {
      if (el?.ej2_instances?.[0]) return el.ej2_instances[0].value;
      return null;
    },
    destroy: (el) => { if (el?.ej2_instances?.[0]) el.ej2_instances[0].destroy(); },
    write: (args) => {
      const ds = linkableTasksRef.current.map(t => ({
        Id: t.Id,
        DisplayText: `${t.WBSNumber || ''} - ${t.TaskType || ''} - ${t.Description || ''}`.trim()
      }));
      ds.unshift({ Id: null, DisplayText: '(None)' });
      new DropDownList({
        dataSource: ds,
        fields: { text: 'DisplayText', value: 'Id' },
        value: args.rowData.TaskId || null,
        placeholder: 'Select Task',
        floatLabelType: 'Never',
        popupHeight: '300px',
        allowFiltering: true,
        filterType: 'Contains',
        change: (e) => {
          if (args.rowData) {
            args.rowData.TaskId = e.value;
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

  // Task description template for display
  const taskTemplate = (props) => {
    if (!props.TaskId) return <span style={{ color: '#999', fontStyle: 'italic' }}>Not Assigned</span>;
    const task = linkableTasksRef.current.find(t => t.Id === props.TaskId);
    if (task) return <span title={`${task.WBSNumber || ''} - ${task.TaskType || ''}`}>{task.Description || `Task #${task.Id}`}</span>;
    return <span>{props.TaskDescription || `Task #${props.TaskId}`}</span>;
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
    // Save is now handled in actionBegin to keep edit form open on errors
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
        await fetchDocuments();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchDocuments();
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
      if (doc.DocumentStatus === 'Released') {
        showNotification('This document is already released. Create a revision to make changes.', 'error');
        return;
      }
      if (doc.DocumentStatus === 'Obsolete' || doc.DocumentStatus === 'Cancelled') {
        showNotification(`Cannot release a ${doc.DocumentStatus} document.`, 'error');
        return;
      }
      setReleaseRecord(doc);
      setShowReleaseModal(true);
    } else if (args.item.id === 'reviseDocument') {
      handleReviseDocument();
    } else if (args.item.id === 'cancelRevision') {
      handleCancelRevision();
    } else if (args.item.id === 'expandAll') {
      if (gridRef.current.currentViewData && gridRef.current.currentViewData.length > 0) {
        gridRef.current.groupModule.expandAll();
      }
    } else if (args.item.id === 'collapseAll') {
      if (gridRef.current.currentViewData && gridRef.current.currentViewData.length > 0) {
        gridRef.current.groupModule.collapseAll();
      }
    } else if (args.item.id === 'assignSubmittal') {
      const selectedRecords = gridRef.current.getSelectedRecords();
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
          await fetchDocuments();
        } catch (err) {
          showNotification(err.message, 'error');
        }
      } else {
        showNotification('Please select one or more documents to remove from submittal.', 'error');
      }
    } else if (args.item.id === 'assignTask') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length === 0) {
        showNotification('Please select one or more documents to assign to a task.', 'error');
        return;
      }
      const nonPending = selectedRecords.filter(d => d.DocumentStatus !== 'In Progress' && d.DocumentStatus !== 'In Revision');
      if (nonPending.length > 0) {
        showNotification('Only Pending (In Progress / In Revision) documents can be assigned to tasks. Please deselect Released, Obsolete, or Cancelled documents.', 'error');
        return;
      }
      setTaskDocsToAssign(selectedRecords);
      setSelectedTaskForAssign(null);
      setShowTaskModal(true);
    } else if (args.item.id === 'removeTask') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length === 0) {
        showNotification('Please select one or more documents to remove task assignment.', 'error');
        return;
      }
      const nonPending = selectedRecords.filter(d => d.DocumentStatus !== 'In Progress' && d.DocumentStatus !== 'In Revision');
      if (nonPending.length > 0) {
        showNotification('Only Pending (In Progress / In Revision) documents can be modified. Please deselect Released, Obsolete, or Cancelled documents.', 'error');
        return;
      }
      const docsWithTask = selectedRecords.filter(d => d.TaskId);
      if (docsWithTask.length === 0) {
        showNotification('Selected document(s) are not assigned to any task.', 'error');
        return;
      }
      try {
        const headers = await getAuthHeaders();
        let successCount = 0;
        let errorCount = 0;
        for (const doc of docsWithTask) {
          try {
            const response = await fetch(`${DOCUMENTS_API}/${doc.Id}`, {
              method: 'PUT',
              headers,
              body: JSON.stringify({
                ProjectId: doc.ProjectId, DocNumber: doc.DocNumber, DocTitle: doc.DocTitle,
                RevInternal: doc.RevInternal, PlannedHours: 0,
                GroupId: doc.GroupId, DocTypeId: doc.DocTypeId,
                TaskId: null
              }),
            });
            if (!response.ok) { errorCount++; } else { successCount++; }
          } catch { errorCount++; }
        }
        if (successCount > 0) {
          showNotification(`Task removed from ${successCount} document${successCount > 1 ? 's' : ''}.`, 'success');
        }
        if (errorCount > 0) {
          showNotification(`Failed to remove task from ${errorCount} document(s).`, 'error');
        }
        await fetchDocuments();
      } catch (err) {
        showNotification(err.message, 'error');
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
        
        await fetchDocuments();
        closeModal();
      } catch (err) {
        showNotification(err.message, 'error');
      }
    } else {
      showNotification('Please select a submittal item first.', 'error');
    }
  };

  const handleSaveTaskAssignment = async () => {
    if (!selectedTaskForAssign) {
      showNotification('Please select a task first.', 'error');
      return;
    }
    if (taskDocsToAssign.length === 0) {
      showNotification('No documents selected.', 'error');
      return;
    }
    try {
      let successCount = 0;
      let errorCount = 0;
      const errors = [];
      const headers = await getAuthHeaders();
      for (const doc of taskDocsToAssign) {
        try {
          const response = await fetch(`${DOCUMENTS_API}/${doc.Id}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({
              ProjectId: doc.ProjectId, DocNumber: doc.DocNumber, DocTitle: doc.DocTitle,
              RevInternal: doc.RevInternal, PlannedHours: doc.PlannedHours,
              GroupId: doc.GroupId, DocTypeId: doc.DocTypeId,
              TaskId: selectedTaskForAssign.Id
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            errors.push(`${doc.DocNumber}: ${err.error || 'Unknown error'}`);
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
        showNotification(`${successCount} document${successCount > 1 ? 's' : ''} assigned to task "${selectedTaskForAssign.Description}".`, 'success');
      } else if (successCount > 0 && errorCount > 0) {
        showNotification(`${successCount} assigned, ${errorCount} failed: ${errors.join('; ')}`, 'warning');
      } else {
        showNotification(`Failed to assign: ${errors.join('; ')}`, 'error');
      }
      await fetchDocuments();
      setShowTaskModal(false);
      setSelectedTaskForAssign(null);
      setTaskDocsToAssign([]);
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const closeTaskModal = () => {
    setShowTaskModal(false);
    setSelectedTaskForAssign(null);
    setTaskDocsToAssign([]);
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

    // Fix template rendering in grouped grid on first data load
    if (initialLoadRef.current) {
      initialLoadRef.current = false;
      setTimeout(() => {
        if (gridRef.current) {
          gridRef.current.refreshColumns();
          gridRef.current.hideSpinner();
        }
      }, 200);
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
  }, []);

  // Prevent editing Released/Obsolete documents AND handle save with API validation
  const handleActionBegin = async (args) => {
    if (args.requestType === 'beginEdit') {
      // Check if multiple documents are selected - only allow editing one at a time
      const selectedRecords = gridRef.current?.getSelectedRecords() || [];
      if (selectedRecords.length > 1) {
        args.cancel = true;
        showNotification('Please select only one document to edit.', 'error');
        return;
      }
      const status = args.rowData?.DocumentStatus;
      if (status === 'Released' || status === 'Obsolete' || status === 'Cancelled') {
        args.cancel = true;
        showNotification(`Cannot edit a ${status} document.${status === 'Released' ? ' Create a revision instead.' : ''}`, 'error');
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
        } else if (args.action === 'edit') {
          const response = await fetch(`${DOCUMENTS_API}/${d.Id}`, {
            method: 'PUT', headers, body: JSON.stringify(d),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update document');
          }
        }
        // Success - close edit form and refresh
        gridRef.current?.closeEdit();
        await fetchDocuments();
        showNotification(args.action === 'add' ? 'Document created successfully' : 'Document updated successfully', 'success');
      } catch (err) {
        // Error - keep edit form open so user can fix the issue
        showNotification(err.message, 'error');
        // Don't close edit form - user can modify values and try again
      }
    }
  };

  return (
    <div className='control-pane'>
      <div className='control-section'>
        {notification && (
          <div className={`notification-banner ${notification.type}`}>
            <span>{notification.message}</span>
            <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
          </div>
        )}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '10px',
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
        </div>
        <GridComponent 
          ref={gridRef}
          id="documentGrid"
          dataSource={filteredDocuments} 
          height='100%'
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
          selectionSettings={{ type: 'Multiple', enableSimpleMultiRowSelection: true }}
        >
          <ColumnsDirective>
            <ColumnDirective field='Id' headerText='ID' width='60' textAlign='Right' isPrimaryKey={true} visible={false} />
            <ColumnDirective field='ReleaseDocLink' headerText='Document' width='70' minWidth='70' template={pdfIconTemplate} allowEditing={false} allowFiltering={false} allowSorting={false} textAlign='Center' />
            <ColumnDirective field='SubmittalItemId' headerText='Submittal' width='70' minWidth='70' template={submittalLinkTemplate} allowEditing={false} allowFiltering={false} allowSorting={false} textAlign='Center' />
            <ColumnDirective field='DocumentStatus' headerText='Status' width='90' minWidth='90' template={statusTemplate} allowEditing={false} />
            <ColumnDirective field='SubmittalStatus' visible={false} />
            <ColumnDirective field='SubmittalReturnStatus' visible={false} />
            <ColumnDirective field='SubmittalNumber' visible={false} />
            <ColumnDirective field='GroupId' headerText='Group' width='100' minWidth='100' editType='dropdownedit'
              edit={groupEdit}
              template={(props) => {
                return <span>{props.GroupNumber || ''}</span>;
              }}
            />
            <ColumnDirective field='GroupNumber' visible={false} />
            <ColumnDirective field='DocNumber' headerText='Document Number' width='150' minWidth='150' validationRules={{ required: true, minLength: 3 }} />
            <ColumnDirective field='DocTypeId' headerText='Document Type' width='140' minWidth='140' editType='dropdownedit'
              edit={docTypeEdit}
            />
            <ColumnDirective field='RevInternal' headerText='Revision' width='80' minWidth='80' allowEditing={false} />
            <ColumnDirective field='DocTitle' headerText='Document Title' width='250' minWidth='250' validationRules={{ required: true, minLength: 5 }} />
            <ColumnDirective field='TaskId' headerText='Task' width='200' minWidth='200' editType='dropdownedit' edit={taskEdit} template={taskTemplate} />
            <ColumnDirective field='PlannedHours' headerText='Planned Hours' width='130' minWidth='130' textAlign='Right' editType='numericedit' validationRules={{ required: true, min: 0 }} format='N2' template={plannedHoursTemplate} />
            <ColumnDirective field='HoursOverridden' visible={false} />
            <ColumnDirective field='DateReleased' headerText='Date Released' width='130' minWidth='130' type='date' format='yMd' textAlign='Right' allowEditing={false} />
            <ColumnDirective field='DateRevised' headerText='Date Revised' width='130' minWidth='130' type='date' format='yMd' textAlign='Right' allowEditing={false} />
            <ColumnDirective field='ReleasedBy' headerText='Released By' width='120' minWidth='120' allowEditing={false} />
            <ColumnDirective field='RevisedBy' headerText='Revised By' width='120' minWidth='120' allowEditing={false} />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection, Group]} />
        </GridComponent>
      </div>
      
      {/* Submittal Assignment Modal */}
      {showSubmittalModal && (
        <div className="submittal-modal-overlay" onClick={handleOverlayClick}>
          <div className="submittal-modal">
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

      {/* Task Assignment Modal */}
      {showTaskModal && (
        <div className="submittal-modal-overlay" onClick={closeTaskModal}>
          <div className="submittal-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '750px' }}>
            <div className="submittal-modal-header">
              <div className="submittal-modal-header-content">
                <h3>Assign Document{taskDocsToAssign.length > 1 ? 's' : ''} to Task</h3>
                <div style={{ maxHeight: '60px', overflowY: 'auto', fontSize: '13px' }}>
                  {taskDocsToAssign.length === 1 ? (
                    <p style={{ margin: 0 }}><strong>Document:</strong> {taskDocsToAssign[0]?.DocNumber} - {taskDocsToAssign[0]?.DocTitle}</p>
                  ) : (
                    <p style={{ margin: 0 }}><strong>{taskDocsToAssign.length} Documents:</strong> {taskDocsToAssign.map(d => d.DocNumber).join(', ')}</p>
                  )}
                </div>
              </div>
              <button className="submittal-modal-close" onClick={closeTaskModal} title="Close (Esc)">&times;</button>
            </div>
            <div className="submittal-modal-body">
              <GridComponent
                dataSource={linkableTasks}
                height="100%"
                allowSorting={true}
                allowFiltering={true}
                filterSettings={{ type: 'Excel' }}
                allowResizing={true}
                selectionSettings={{ type: 'Single' }}
                rowSelected={(args) => { if (args.data) setSelectedTaskForAssign(args.data); }}
              >
                <ColumnsDirective>
                  <ColumnDirective field='WBSNumber' headerText='WBS Number' width='130' />
                  <ColumnDirective field='TaskType' headerText='Task Type' width='130' />
                  <ColumnDirective field='Description' headerText='Description' width='250' clipMode='EllipsisWithTooltip' />
                  <ColumnDirective field='BaselineStartDate' headerText='Start' width='110' type='date' format='yMd' textAlign='Right' />
                  <ColumnDirective field='BaselineFinishDate' headerText='Finish' width='110' type='date' format='yMd' textAlign='Right' />
                  <ColumnDirective field='Status' headerText='Status' width='100' />
                </ColumnsDirective>
                <Inject services={[Sort, Filter, Resize, Selection]} />
              </GridComponent>
            </div>
            <div className="submittal-modal-footer">
              <div className="submittal-modal-selection-info">
                {selectedTaskForAssign
                  ? <span>Selected: <strong>{selectedTaskForAssign.WBSNumber}</strong> — {selectedTaskForAssign.TaskType} — {selectedTaskForAssign.Description}</span>
                  : <span>Select a task from the grid above</span>
                }
              </div>
              <div className="submittal-modal-actions">
                <button className="btn-cancel" onClick={closeTaskModal}>Cancel</button>
                <button className="btn-save" onClick={handleSaveTaskAssignment} disabled={!selectedTaskForAssign}>Assign Task</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Release Document Modal */}
      {showReleaseModal && releaseRecord && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 10000,
          display: 'flex', justifyContent: 'center', alignItems: 'center'
        }} onClick={() => { setShowReleaseModal(false); setReleaseRecord(null); }}>
          <div style={{
            backgroundColor: '#fff', borderRadius: '8px', padding: '24px',
            width: '460px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
          }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 20px 0', fontSize: '18px', color: '#333', borderBottom: '1px solid #eee', paddingBottom: '12px' }}>
              Release Document
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '14px', color: '#555' }}>
              <strong>{releaseRecord.DocNumber}</strong> — {releaseRecord.DocTitle}
            </p>
            <div style={{ 
              border: '1px solid #ccc', borderRadius: '4px', padding: '10px 12px',
              display: 'flex', alignItems: 'center', gap: '10px',
              backgroundColor: '#fafafa', marginBottom: '16px'
            }}>
              {releaseRecord.ReleaseDocLink ? (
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
                  <div onClick={handleReleaseDocDelete} style={{ cursor: 'pointer', padding: '4px' }} title="Delete PDF">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#d32f2f' }}>
                      <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" fill="currentColor"/>
                    </svg>
                  </div>
                </>
              ) : (
                <>
                  <span style={{ fontSize: '13px', color: '#999', flex: 1 }}>Upload a PDF to release this document</span>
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
            <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid #eee', paddingTop: '16px' }}>
              <button onClick={() => { setShowReleaseModal(false); setReleaseRecord(null); }}
                style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #ccc', backgroundColor: '#f5f5f5', color: '#333' }}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revise Document Confirmation Modal */}
      {showReviseModal && reviseRecord && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 10000,
          display: 'flex', justifyContent: 'center', alignItems: 'center'
        }} onClick={() => { setShowReviseModal(false); setReviseRecord(null); }}>
          <div style={{
            backgroundColor: '#fff', borderRadius: '8px', padding: '24px',
            width: '460px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
          }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 20px 0', fontSize: '18px', color: '#333', borderBottom: '1px solid #eee', paddingBottom: '12px' }}>
              Revise Document
            </h3>
            <p style={{ margin: '0 0 12px 0', fontSize: '14px', color: '#555' }}>
              <strong>{reviseRecord.DocNumber} Rev {reviseRecord.RevInternal}</strong> &mdash; {reviseRecord.DocTitle}
            </p>
            <p style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#666' }}>This will:</p>
            <ul style={{ margin: '0 0 20px 0', paddingLeft: '20px', fontSize: '13px', color: '#555', lineHeight: '1.7' }}>
              <li>Set the current revision to <strong>Obsolete</strong></li>
              <li>Create a new revision with status <strong>In Revision</strong></li>
              <li>Update submittal linkages if applicable</li>
            </ul>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid #eee', paddingTop: '16px' }}>
              <button onClick={() => { setShowReviseModal(false); setReviseRecord(null); }}
                style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #ccc', backgroundColor: '#f5f5f5', color: '#333' }}>
                Cancel
              </button>
              <button onClick={confirmReviseDocument}
                style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Revision Confirmation Modal */}
      {showCancelRevModal && cancelRevRecord && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 10000,
          display: 'flex', justifyContent: 'center', alignItems: 'center'
        }} onClick={() => { setShowCancelRevModal(false); setCancelRevRecord(null); }}>
          <div style={{
            backgroundColor: '#fff', borderRadius: '8px', padding: '24px',
            width: '460px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
          }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 20px 0', fontSize: '18px', color: '#c62828', borderBottom: '1px solid #eee', paddingBottom: '12px' }}>
              Cancel Revision
            </h3>
            <p style={{ margin: '0 0 12px 0', fontSize: '14px', color: '#555' }}>
              <strong>{cancelRevRecord.DocNumber} Rev {cancelRevRecord.RevInternal}</strong> &mdash; {cancelRevRecord.DocTitle}
            </p>
            <p style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#666' }}>This will:</p>
            <ul style={{ margin: '0 0 20px 0', paddingLeft: '20px', fontSize: '13px', color: '#555', lineHeight: '1.7' }}>
              <li>Set this revision to <strong>Cancelled</strong></li>
              <li>Restore the previous revision from Obsolete to <strong>Released</strong></li>
              <li>Rollback submittal changes if applicable</li>
            </ul>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid #eee', paddingTop: '16px' }}>
              <button onClick={() => { setShowCancelRevModal(false); setCancelRevRecord(null); }}
                style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #ccc', backgroundColor: '#f5f5f5', color: '#333' }}>
                Cancel
              </button>
              <button onClick={confirmCancelRevision}
                style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #c62828', backgroundColor: '#c62828', color: '#fff' }}>
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default DataGrid;
