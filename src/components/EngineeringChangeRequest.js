import React, { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Resize, Selection, DetailRow, Group } from '@syncfusion/ej2-react-grids';
import { RichTextEditorComponent, Inject as RTEInject, HtmlEditor, Toolbar as RTEToolbar, Link as RTELink, QuickToolbar as RTEQuickToolbar } from '@syncfusion/ej2-react-richtexteditor';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { sanitizeHtml } from '../utils/sanitize';
import ApprovalWorkflowDialog from './ApprovalWorkflowDialog';
import ApprovalWorkflowPanel from './ApprovalWorkflowPanel';
import IsolatedTextarea from './IsolatedTextarea';
import './RFI.css';

function ensureHtmlForRte(value) {
  if (!value || !String(value).trim()) return '';
  const s = String(value).trim();
  if (s.startsWith('<') && s.includes('>')) return s;
  return '<p>' + s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</p>';
}

const ECRS_API = `${API_BASE_URL}/api/ecrs`;
const ECR_STATUS_API = `${API_BASE_URL}/api/ecr-status`;

const CHANGE_TYPE_OPTIONS = ['Material', 'Tolerance', 'Manufacturing Method', 'Installation Method'];
const REQUESTER_TYPE_OPTIONS = ['Internal', 'Vendor', 'Customer'];
const ECR_STATUS_OPTIONS = ['Draft', 'Pending Response', 'Approved', 'Rejected'];

const ECR_ICON_OPTIONS = [
  { value: 'draft', iconClass: 'e-edit' },
  { value: 'waiting', iconClass: 'e-clock' },
  { value: 'review', iconClass: 'e-description' },
  { value: 'check', iconClass: 'e-circle-check' },
  { value: 'rejected', iconClass: 'e-close' },
];

/** Parse response as JSON when possible; otherwise return { _raw: text } so callers can show the real error (e.g. proxy/HTML). */
async function parseResponse(response) {
  const text = await response.text();
  if (!text || !text.trim()) return {};
  const trimmed = text.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      return JSON.parse(text);
    } catch (_) {
      return { _raw: text };
    }
  }
  return { _raw: text };
}

/** Return a user-friendly error message when the server returns HTML (e.g. "Cannot PATCH") instead of JSON. */
function workflowErrorMessage(result, fallback) {
  const raw = result._raw;
  if (typeof raw === 'string' && (raw.includes('<!DOCTYPE') || raw.includes('<html') || raw.includes('Cannot PATCH') || raw.includes('Cannot GET'))) {
    return 'Request failed. Ensure the backend is running and restarted (workflow endpoints).';
  }
  return result.error || (typeof raw === 'string' ? raw.slice(0, 200) : null) || fallback;
}

const DEFAULT_ECR_FORM = {
  ChangeType: '',
  RequesterType: '',
  RequestedByPerson: '',
  RequestDate: new Date().toISOString().split('T')[0],
  Status: 'Draft',
  ApproverEmail: '',
  ResubmittalRequired: false,
  AsBuiltRequired: false,
  Description: '',
  ResponderComments: ''
};

function htmlToPlain(html) {
  if (!html || !String(html).trim()) return '';
  if (typeof document === 'undefined') return String(html).replace(/<[^>]*>/g, '');
  const div = document.createElement('div');
  div.innerHTML = html;
  return (div.textContent || div.innerText || '').trim();
}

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

function RTEModal({ isOpen, label, value, onChange, onClose }) {
  const rteRef = useRef(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const [maximized, setMaximized] = useState(false);

  const handleCreated = useCallback(() => {
    if (rteRef.current) rteRef.current.value = valueRef.current ?? '';
  }, []);

  useEffect(() => {
    if (!isOpen || value == null) return;
    const apply = () => { if (rteRef.current) rteRef.current.value = valueRef.current ?? ''; };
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
      onChange(rteRef.current.value || '');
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
            <button onClick={() => setMaximized(p => !p)} className="rte-modal-header-btn" title={maximized ? 'Restore' : 'Maximize'}>
              {maximized ? (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="3" y="0" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5"/><rect x="0" y="3" width="11" height="11" rx="1.5" fill="white" stroke="currentColor" strokeWidth="1.5"/></svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="1" y="1" width="12" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>
              )}
            </button>
            <button onClick={handleDone} className="rte-modal-header-btn rte-modal-close-btn">&times;</button>
          </div>
        </div>
        <div className="rte-modal-body">
          <RichTextEditorComponent ref={rteRef} value={value || ''} created={handleCreated} toolbarSettings={toolbarSettings} height="100%" placeholder={`Enter ${label.toLowerCase()}...`} saveInterval={0}>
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

// Detail row: documents under this ECR (same pattern as SubmittalDocumentsDetail)
function ECRDocumentsDetail({ documents }) {
  const list = documents && Array.isArray(documents) ? documents : [];
  return (
    <div style={{ padding: '12px 24px 16px' }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: '10px',
        marginBottom: '10px', paddingBottom: '8px', borderBottom: '1px solid #e0e0e0'
      }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ color: '#1976d2' }}>
          <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
          <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
        </svg>
        <span style={{ fontWeight: '600', fontSize: '14px', color: '#333' }}>
          Documents ({list.length})
        </span>
      </div>
      {list.length > 0 ? (
        <GridComponent
          dataSource={list}
          height="auto"
          allowSorting={true}
          allowResizing={true}
        >
          <ColumnsDirective>
            <ColumnDirective field="DocumentId" headerText="ID" width="60" textAlign="Right" isPrimaryKey={true} visible={false} />
            <ColumnDirective field="GroupNumber" headerText="Group" width="100" minWidth="100" />
            <ColumnDirective field="DocNumber" headerText="Document Number" width="150" minWidth="150" />
            <ColumnDirective field="DocType" headerText="Document Type" width="130" minWidth="130" />
            <ColumnDirective field="Revision" headerText="Revision" width="80" minWidth="80" />
            <ColumnDirective field="DocTitle" headerText="Description" width="250" minWidth="250" clipMode="EllipsisWithTooltip" />
          </ColumnsDirective>
          <Inject services={[Sort, Resize]} />
        </GridComponent>
      ) : (
        <div style={{
          padding: '20px', textAlign: 'center',
          color: '#999', fontSize: '13px', fontStyle: 'italic',
          backgroundColor: '#fafafa', borderRadius: '4px'
        }}>
          No documents linked to this ECR.
        </div>
      )}
    </div>
  );
}

function EngineeringChangeRequest({ projectId, filterDocId, autoEditEcrId, onClearFilter, onAutoEditConsumed }) {
  const gridRef = useRef(null);
  const initialLoadRef = useRef(true);
  const [ecrList, setEcrList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editingEcr, setEditingEcr] = useState(null);
  const [formData, setFormData] = useState({ ...DEFAULT_ECR_FORM });
  const [editorField, setEditorField] = useState(null);
  const [editorOpenKey, setEditorOpenKey] = useState(0);
  const rteFieldsLatestRef = useRef({});
  const [modalTab, setModalTab] = useState('requestor');
  const [selectedAttachment, setSelectedAttachment] = useState(null);
  const [saving, setSaving] = useState(false);
  const [modalMaximized, setModalMaximized] = useState(false);
  const [ecrStatuses, setEcrStatuses] = useState([]);
  const [showWorkflowDialog, setShowWorkflowDialog] = useState(false);
  const [workflowRefreshTrigger, setWorkflowRefreshTrigger] = useState(0);
  const [auditTrail, setAuditTrail] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const autoEditConsumedRef = useRef(false);

  const fetchEcrStatuses = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(ECR_STATUS_API, { headers });
      const data = await parseResponse(response);
      if (response.ok && data._raw === undefined)
        setEcrStatuses(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('fetchEcrStatuses error:', err);
    }
  }, []);

  useEffect(() => {
    fetchEcrStatuses();
  }, [fetchEcrStatuses]);

  const fetchAuditTrail = useCallback(async (ecrId) => {
    if (!ecrId) return;
    setAuditLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${ECRS_API}/${ecrId}/audit`, { headers });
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

  const fetchEcrs = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const url = `${ECRS_API}?projectId=${projectId}`;
      const response = await fetch(url, { headers });
      const data = await parseResponse(response);
      if (!response.ok) {
        const msg = data._raw ?? data.error ?? 'Failed to fetch ECRs';
        throw new Error(typeof msg === 'string' ? msg : 'Failed to fetch ECRs');
      }
      if (data._raw !== undefined) {
        setEcrList([]);
        throw new Error(data._raw.slice(0, 200));
      }
      setEcrList(Array.isArray(data) ? data : []);
      setError(null);
    } catch (err) {
      console.error('fetchEcrs error:', err);
      setError(err?.message || 'Failed to fetch ECRs');
      setEcrList([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    autoEditConsumedRef.current = false;
    fetchEcrs();
  }, [fetchEcrs]);

  useEffect(() => {
    if (autoEditEcrId) {
      autoEditConsumedRef.current = false;
    }
  }, [autoEditEcrId]);

  useEffect(() => {
    if (autoEditEcrId && ecrList.length > 0 && !autoEditConsumedRef.current) {
      const ecr = ecrList.find(e => e.Id === autoEditEcrId);
      if (ecr) {
        openEditEcr(ecr);
        autoEditConsumedRef.current = true;
      }
      if (onAutoEditConsumed) onAutoEditConsumed();
    }
  }, [autoEditEcrId, ecrList]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredEcrList = useMemo(() => {
    if (!filterDocId) return ecrList;
    return ecrList.filter(e => (e.Documents || []).some(d => d.DocumentId === filterDocId));
  }, [ecrList, filterDocId]);

  // Normalize ChangeType to a string so Syncfusion grouping uses the same value as display (avoids "(Blank)" for non-blank types)
  const ecrGridData = useMemo(() => {
    return (filteredEcrList || []).map(ecr => ({
      ...ecr,
      ChangeType: ecr.ChangeType != null && String(ecr.ChangeType).trim() !== '' ? String(ecr.ChangeType).trim() : ''
    }));
  }, [filteredEcrList]);

  const filterDocNumber = useMemo(() => {
    if (!filterDocId) return null;
    const match = ecrList.find(e => (e.Documents || []).some(d => d.DocumentId === filterDocId));
    if (!match || !match.Documents || match.Documents.length === 0) return `ID ${filterDocId}`;
    const doc = match.Documents.find(d => d.DocumentId === filterDocId);
    return (doc && doc.DocNumber) || match.Documents[0].DocNumber || `ID ${filterDocId}`;
  }, [ecrList, filterDocId]);

  const showNotif = useCallback((message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  }, []);

  const handleEcrInputChange = (field, value) => {
    if (['Description', 'ResponderComments'].includes(field)) rteFieldsLatestRef.current[field] = value;
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const openEditEcr = (ecr) => {
    setEditingEcr(ecr);
    const data = {
      ChangeType: ecr.ChangeType || '',
      RequesterType: ecr.RequesterType || '',
      RequestedByPerson: ecr.RequestedByPerson || '',
      RequestDate: ecr.RequestDate ? ecr.RequestDate.split('T')[0] : new Date().toISOString().split('T')[0],
      Status: ecr.Status || 'Draft',
      ApproverEmail: ecr.ApproverEmail || '',
      ResubmittalRequired: !!(ecr.ResubmittalRequired),
      AsBuiltRequired: !!(ecr.AsBuiltRequired),
      Description: ecr.Description || '',
      ResponderComments: ecr.ResponderComments || ''
    };
    rteFieldsLatestRef.current.Description = data.Description || '';
    rteFieldsLatestRef.current.ResponderComments = data.ResponderComments || '';
    setFormData(data);
    setModalTab('requestor');
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingEcr(null);
    setFormData({ ...DEFAULT_ECR_FORM });
    setEditorField(null);
    setModalTab('requestor');
    setSelectedAttachment(null);
    setModalMaximized(false);
    setAuditTrail([]);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const handleSave = async (closeAfterSave = false) => {
    if (!editingEcr) return;
    if (!(formData.ChangeType || '').trim()) {
      showNotif('Change Type is required.', 'error');
      return;
    }
    if (!(formData.RequesterType || '').trim()) {
      showNotif('Requested By and Person Requesting are required.', 'error');
      return;
    }
    if (!(formData.RequestedByPerson || '').trim()) {
      showNotif('Requested By and Person Requesting are required.', 'error');
      return;
    }
    const docType = (editingEcr.DocType || '').toLowerCase();
    const isBoM = docType === 'bom';
    if (formData.ChangeType === 'Material' && !isBoM) {
      showNotif('Material change type is only allowed for document type BoM.', 'error');
      return;
    }
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${ECRS_API}/${editingEcr.Id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(formData)
      });
      const result = await parseResponse(response);
      if (!response.ok) {
        const msg = result._raw ?? result.error ?? 'Failed to update ECR';
        throw new Error(typeof msg === 'string' ? msg : 'Failed to update ECR');
      }
      showNotif('Engineering Change Request updated.', 'success');
      await fetchEcrs();
      if (closeAfterSave) closeModal();
      else {
        setEditingEcr(result);
        if (modalTab === 'audit') fetchAuditTrail(editingEcr.Id);
      }
    } catch (err) {
      showNotif(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    if (!editingEcr) return;
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const comments = (formData.ResponderComments || '').trim();
      const body = comments ? { comments } : undefined;
      const response = await fetch(`${ECRS_API}/${editingEcr.Id}/approve`, {
        method: 'POST',
        headers: comments ? { ...headers, 'Content-Type': 'application/json' } : headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      const result = await parseResponse(response);
      if (!response.ok) {
        const msg = workflowErrorMessage(result, 'Failed to approve ECR');
        throw new Error(msg);
      }
      showNotif('ECR approved.', 'success');
      await fetchEcrs();
      setFormData(prev => ({ ...prev, Status: 'Approved' }));
      setEditingEcr(result);
      if (modalTab === 'audit') fetchAuditTrail(editingEcr.Id);
    } catch (err) {
      showNotif(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReject = async () => {
    if (!editingEcr) return;
    const commentText = (formData.ResponderComments || '').replace(/<[^>]*>/g, '').trim();
    if (!commentText) {
      showNotif('Comments are required when rejecting.', 'error');
      return;
    }
    setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${ECRS_API}/${editingEcr.Id}/reject`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ comments: formData.ResponderComments.trim() }),
      });
      const result = await parseResponse(response);
      if (!response.ok) {
        const msg = workflowErrorMessage(result, 'Failed to reject ECR');
        throw new Error(msg);
      }
      showNotif('ECR rejected.', 'success');
      await fetchEcrs();
      setFormData(prev => ({ ...prev, Status: 'Rejected' }));
      setEditingEcr(result);
      if (modalTab === 'audit') fetchAuditTrail(editingEcr.Id);
    } catch (err) {
      showNotif(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const selected = gridRef.current?.getSelectedRecords() || [];
    if (selected.length === 0) {
      showNotif('Please select an ECR to delete.', 'error');
      return;
    }
    try {
      const headers = await getAuthHeaders();
      for (const ecr of selected) {
        const response = await fetch(`${ECRS_API}/${ecr.Id}`, { method: 'DELETE', headers });
        if (!response.ok) {
          const result = await parseResponse(response);
          const msg = result._raw ?? result.error ?? 'Failed to delete ECR';
          throw new Error(typeof msg === 'string' ? msg : 'Failed to delete ECR');
        }
      }
      showNotif(`${selected.length} ECR(s) deleted.`, 'success');
      await fetchEcrs();
    } catch (err) {
      showNotif(err.message, 'error');
    }
  };

  const handleToolbarClick = (args) => {
    if (args.item.id === 'clearFilter') {
      onClearFilter?.();
      return;
    }
    if (args.item.id === 'expandAll') {
      if (gridRef.current?.groupModule && gridRef.current.currentViewData && gridRef.current.currentViewData.length > 0) {
        gridRef.current.groupModule.expandAll();
      }
    } else if (args.item.id === 'collapseAll') {
      if (gridRef.current?.groupModule && gridRef.current.currentViewData && gridRef.current.currentViewData.length > 0) {
        gridRef.current.groupModule.collapseAll();
      }
    } else if (args.item.id === 'editEcr') {
      const selected = gridRef.current?.getSelectedRecords() || [];
      if (selected.length !== 1) {
        showNotif('Please select exactly one ECR to edit.', 'error');
        return;
      }
      openEditEcr(selected[0]);
    } else if (args.item.id === 'deleteEcr') {
      handleDelete();
    }
  };

  const handleRowDoubleClick = (args) => {
    if (args.rowData) openEditEcr(args.rowData);
  };

  const groupCaptionTemplate = (props) => {
    const key = props.key;
    const displayKey = (key != null && String(key).trim() !== '') ? String(key).trim() : '(Blank)';
    const headerLabel = props.headerText || 'Type';
    return (
      <span>{headerLabel}: {displayKey} - {props.count} Item{props.count !== 1 ? 's' : ''}</span>
    );
  };
  const groupSettings = {
    columns: ['ChangeType'],
    showDropArea: true,
    showGroupedColumn: true,
    captionTemplate: groupCaptionTemplate
  };
  const toolbar = useMemo(() => {
    const base = [
      { text: 'Expand All', tooltipText: 'Expand All Groups', id: 'expandAll', prefixIcon: 'e-expand' },
      { text: 'Collapse All', tooltipText: 'Collapse All Groups', id: 'collapseAll', prefixIcon: 'e-collapse-2' },
      { text: 'Edit', tooltipText: 'Edit selected ECR', id: 'editEcr', prefixIcon: 'e-edit' },
      { text: 'Delete', tooltipText: 'Delete selected ECR(s)', id: 'deleteEcr', prefixIcon: 'e-delete' }
    ];
    if (filterDocId) {
      return [
        { text: 'Clear Filter', tooltipText: 'Show all ECRs', id: 'clearFilter', prefixIcon: 'e-clear-icon' },
        '|',
        ...base
      ];
    }
    return base;
  }, [filterDocId]);

  const detailTemplate = (props) => <ECRDocumentsDetail documents={props.Documents || []} />;

  const renderAttachmentGrid = (type) => {
    const isSaved = !!(editingEcr?.Id);
    return (
      <div className="rfi-attachments-section">
        <div className="attachments-header">
          <label>Attachments from {type}</label>
        </div>
        {isSaved ? (
          <>
            <div className="att-toolbar">
              <button className="att-toolbar-btn" onClick={() => showNotif('Attachment upload not yet implemented.', 'error')} title="Add Attachment">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>
                Add
              </button>
              <button className="att-toolbar-btn" onClick={() => showNotif('Please select an attachment to delete.', 'error')} title="Delete Selected Attachment">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
                Delete
              </button>
            </div>
            <table className="attachment-grid">
              <thead>
                <tr>
                  <th className="att-col-doc">Document</th>
                  <th className="att-col-name">File Name</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan="2" className="att-empty">No attachments yet</td>
                </tr>
              </tbody>
            </table>
          </>
        ) : (
          <span className="no-data" style={{ display: 'block', padding: '12px', color: '#999', fontSize: '13px' }}>Save the ECR first to add attachments</span>
        )}
      </div>
    );
  };

  const statusTemplate = useCallback((props) => {
    const statusName = props.Status;
    const config = ecrStatuses.find(s => (s.StatusName || '').trim() === (statusName || '').trim());
    if (!config) return <span title={statusName || '—'}>—</span>;
    const color = config.Color || '#333';
    const iconOpt = config.Icon ? ECR_ICON_OPTIONS.find(o => o.value === config.Icon) : null;
    if (!iconOpt) return <span style={{ color }} title={statusName}>{statusName}</span>;
    return (
      <span className={`e-icons ${iconOpt.iconClass}`} style={{ fontSize: '16px', color, lineHeight: 1 }} title={statusName} />
    );
  }, [ecrStatuses]);

  const dateTemplate = (props) => {
    if (!props.RequestDate) return '—';
    return new Date(props.RequestDate).toLocaleDateString();
  };

  const handleDataBound = useCallback(() => {
    if (!gridRef.current) return;
    if (initialLoadRef.current) {
      initialLoadRef.current = false;
      setTimeout(() => {
        if (gridRef.current) gridRef.current.refreshColumns();
      }, 200);
    }
  }, []);

  if (loading && ecrList.length === 0) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading engineering change requests...</p>
        </div>
      </div>
    );
  }

  if (error && ecrList.length === 0) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to load ECRs: {error}</p>
          <button onClick={fetchEcrs} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="control-pane">
      <div className="control-section">
        {notification && (
          <div className={`notification-banner ${notification.type}`}>
            <span>{notification.message}</span>
            <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
          </div>
        )}

        {filterDocId && (
          <div style={{
            padding: '8px 16px', backgroundColor: '#e3f2fd', borderRadius: '4px',
            marginBottom: '8px', fontSize: '13px', color: '#1565c0', border: '1px solid #bbdefb'
          }}>
            Showing requests for document <strong>{filterDocNumber}</strong>
          </div>
        )}

        <div className="ecr-grid-container">
        <GridComponent
          ref={gridRef}
          dataSource={ecrGridData}
          height="100%"
          allowSorting={true}
          sortSettings={{ columns: [{ field: 'EcrNumber', direction: 'Ascending' }] }}
          allowFiltering={true}
          filterSettings={{ type: 'Excel' }}
          allowGrouping={true}
          groupSettings={groupSettings}
          allowResizing={true}
          allowSelection={true}
          toolbar={toolbar}
          toolbarClick={handleToolbarClick}
          recordDoubleClick={handleRowDoubleClick}
          selectionSettings={{ type: 'Single' }}
          detailTemplate={detailTemplate}
          dataBound={handleDataBound}
        >
          <ColumnsDirective>
            <ColumnDirective field="Id" headerText="ID" width="60" isPrimaryKey={true} visible={false} />
            <ColumnDirective field="Status" headerText="Status" width="50" template={statusTemplate} />
            <ColumnDirective field="EcrNumber" headerText="ECR Number" width="100" template={(props) => props.EcrNumber != null ? `ECR ${String(props.EcrNumber).padStart(3, '0')}` : '—'} />
            <ColumnDirective field="ChangeType" headerText="Type" width="150" allowGrouping={true} clipMode="EllipsisWithTooltip" />
            <ColumnDirective field="Documents" headerText="Documents" width="120" template={(props) => (props.Documents && props.Documents.length) ? `${props.Documents.length} document(s)` : '0 documents'} />
            <ColumnDirective field="RequesterType" headerText="Requested By" width="120" clipMode="EllipsisWithTooltip" />
            <ColumnDirective field="RequestedByPerson" headerText="Person" width="140" clipMode="EllipsisWithTooltip" />
            <ColumnDirective field="RequestDate" headerText="Request Date" width="120" template={dateTemplate} />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Resize, Selection, DetailRow, Group]} />
        </GridComponent>
        </div>
      </div>

      {showModal && (
        <div className="rfi-modal-overlay" onClick={closeModal}>
          <div className={`rfi-modal${modalMaximized ? ' rfi-modal-maximized' : ''}`} style={{ width: '700px', maxWidth: '95vw' }} onClick={(e) => e.stopPropagation()}>
            {notification && (
              <div className={`notification-banner modal-notification ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                <span>{notification.message}</span>
                <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
              </div>
            )}
            <div className="rfi-modal-window-btns">
              <button
                className="rfi-modal-maximize"
                onClick={() => setModalMaximized(prev => !prev)}
                title={modalMaximized ? 'Restore' : 'Maximize'}
              >
                {modalMaximized ? (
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
              <button className="rfi-modal-close" onClick={closeModal}>&times;</button>
            </div>

            <div className="rfi-modal-header">
              <span className="rfi-header-title">
                {editingEcr
                  ? (() => {
                      const ecrNum = editingEcr.EcrNumber != null ? `ECR ${String(editingEcr.EcrNumber).padStart(3, '0')}` : 'ECR';
                      if (editingEcr.Documents && editingEcr.Documents.length > 0) {
                        return editingEcr.Documents.length === 1
                          ? `Edit ${ecrNum} — ${editingEcr.Documents[0].DocNumber} Rev ${editingEcr.Documents[0].Revision}`
                          : `Edit ${ecrNum} — ${editingEcr.Documents.length} documents`;
                      }
                      return `Edit ${ecrNum}`;
                    })()
                  : 'New Engineering Change Request'}
              </span>
            </div>

            {editingEcr && editingEcr.Documents && editingEcr.Documents.length > 0 && (
              <div style={{ margin: '12px 24px 0', padding: '10px 14px', backgroundColor: '#f5f7fa', borderRadius: '6px', border: '1px solid #e0e0e0' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', fontSize: '13px', color: '#555' }}>
                  {editingEcr.Documents.length === 1 ? (
                    <>
                      <div><strong>Document:</strong> {editingEcr.Documents[0].DocNumber}</div>
                      <div><strong>Type:</strong> {editingEcr.Documents[0].DocType}</div>
                      <div><strong>Revision:</strong> {editingEcr.Documents[0].Revision}</div>
                      <div style={{ gridColumn: '1 / -1' }}><strong>Description:</strong> {editingEcr.Documents[0].DocTitle}</div>
                    </>
                  ) : (
                    <>
                      <div style={{ gridColumn: '1 / -1' }}><strong>Documents ({editingEcr.Documents.length}):</strong></div>
                      {editingEcr.Documents.map((d, i) => (
                        <div key={d.DocumentId || i} style={{ gridColumn: '1 / -1', marginLeft: '8px' }}>
                          {d.DocNumber} Rev {d.Revision} — {d.DocTitle || '—'}
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </div>
            )}

            <div className="rfi-modal-tabs">
              <button className={`tab-btn ${modalTab === 'requestor' ? 'active' : ''}`}
                onClick={() => setModalTab('requestor')}>
                Section I - Requestor
              </button>
              <button className={`tab-btn ${modalTab === 'responder' ? 'active' : ''}`}
                onClick={() => setModalTab('responder')}>
                Section II - Responder
              </button>
              <button className={`tab-btn ${modalTab === 'workflow' ? 'active' : ''}`}
                onClick={() => setModalTab('workflow')}>
                Approval Workflow
              </button>
              {editingEcr?.Id && (
                <button className={`tab-btn ${modalTab === 'audit' ? 'active' : ''}`}
                  onClick={() => { setModalTab('audit'); fetchAuditTrail(editingEcr.Id); }}>
                  Audit Trail
                </button>
              )}
            </div>

            <div style={{ padding: '20px 24px', flex: 1, overflowY: 'auto', minHeight: 0 }}>
              {modalTab === 'requestor' && (
                <>
                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Status</label>
                    {(formData.Status || 'Draft') === 'Draft' ? (
                      <select value={formData.Status}
                        onChange={(e) => setFormData(prev => ({ ...prev, Status: e.target.value }))}
                        style={{ width: '220px', padding: '6px 8px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px' }}>
                        {(ecrStatuses.length > 0 ? ecrStatuses.filter(s => (s.State || 'Active') === 'Active') : ECR_STATUS_OPTIONS.map(name => ({ StatusName: name }))).map(s => (
                          <option key={s.StatusName} value={s.StatusName}>{s.StatusName}</option>
                        ))}
                      </select>
                    ) : (
                      <span style={{ fontSize: '13px', color: '#333', fontWeight: 500 }}>{formData.Status}</span>
                    )}
                  </div>

                  {(formData.Status || 'Draft') === 'Draft' && (
                    <div style={{ marginBottom: '16px' }}>
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Approver email (optional)</label>
                      <input type="email" value={formData.ApproverEmail || ''}
                        onChange={(e) => setFormData(prev => ({ ...prev, ApproverEmail: e.target.value }))}
                        placeholder="Email of person who will approve or reject"
                        style={{ width: '100%', maxWidth: '320px', padding: '6px 8px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }} />
                    </div>
                  )}

                  {((formData.Status || '') === 'Approved' || (formData.Status || '') === 'Rejected') && (
                    <div style={{ marginBottom: '16px', padding: '10px 12px', backgroundColor: '#f5f5f5', borderRadius: '6px', fontSize: '13px', color: '#555' }}>
                      This ECR has been {formData.Status.toLowerCase()}.
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                    <div>
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Change Type <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <select value={formData.ChangeType}
                        onChange={(e) => {
                          const value = e.target.value;
                          setFormData(prev => ({ ...prev, ChangeType: value }));
                          const docType = (editingEcr?.DocType || '').toLowerCase();
                          if (value === 'Material' && docType !== 'bom') {
                            showNotif('Material changes can only be requested for BoM type documents.', 'error');
                          }
                        }}
                        style={{ width: '100%', padding: '6px 8px', fontSize: '13px', border: `1px solid ${!(formData.ChangeType || '').trim() ? '#e57373' : '#ccc'}`, borderRadius: '4px' }}>
                        <option value="">-- Select --</option>
                        {CHANGE_TYPE_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Requested By <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <select value={formData.RequesterType}
                        onChange={(e) => setFormData(prev => ({ ...prev, RequesterType: e.target.value }))}
                        style={{ width: '100%', padding: '6px 8px', fontSize: '13px', border: `1px solid ${!formData.RequesterType ? '#e57373' : '#ccc'}`, borderRadius: '4px' }}>
                        <option value="">-- Select --</option>
                        {REQUESTER_TYPE_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                    <div>
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Person Requesting <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                      <input type="text" value={formData.RequestedByPerson}
                        onChange={(e) => setFormData(prev => ({ ...prev, RequestedByPerson: e.target.value }))}
                        placeholder="Name of person requesting"
                        style={{ width: '100%', padding: '6px 8px', fontSize: '13px', border: `1px solid ${!(formData.RequestedByPerson || '').trim() ? '#e57373' : '#ccc'}`, borderRadius: '4px', boxSizing: 'border-box' }} />
                    </div>
                    <div>
                      <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Request Date</label>
                      <input type="date" value={formData.RequestDate}
                        readOnly
                        tabIndex={-1}
                        style={{ width: '100%', padding: '6px 8px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box', background: '#f5f5f5', color: '#555' }} />
                    </div>
                  </div>

                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Description (optional)</label>
                    <div className="rte-preview-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <IsolatedTextarea
                        value={htmlToPlain(formData.Description || '')}
                        onChange={(v) => handleEcrInputChange('Description', ensureHtmlForRte(v))}
                        placeholder="No content. Add text directly or click Expand to edit."
                        rows={5}
                        noResize
                      />
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                        <button
                          onClick={() => { setEditorField('Description'); setEditorOpenKey(Date.now()); }}
                          className="rte-preview-expand-btn"
                          title="Open full editor for ECR Description"
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>
                          </svg>
                          Expand Editor
                        </button>
                      </div>
                    </div>
                  </div>

                  {renderAttachmentGrid('Requestor')}
                </>
              )}

              {modalTab === 'responder' && (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px', marginBottom: '16px', alignItems: 'center' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '13px', color: '#333' }}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setFormData(prev => ({ ...prev, ResubmittalRequired: !prev.ResubmittalRequired }))}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFormData(prev => ({ ...prev, ResubmittalRequired: !prev.ResubmittalRequired })); } }}
                        style={{
                          width: '36px', height: '20px', borderRadius: '10px',
                          backgroundColor: formData.ResubmittalRequired ? '#1976d2' : '#ccc',
                          position: 'relative', cursor: 'pointer',
                          transition: 'background-color 0.2s'
                        }}
                      >
                        <div style={{
                          width: '16px', height: '16px', borderRadius: '50%',
                          backgroundColor: '#fff', position: 'absolute',
                          top: '2px', left: formData.ResubmittalRequired ? '18px' : '2px',
                          transition: 'left 0.2s',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                        }} />
                      </div>
                      <span>Resubmittal required</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '13px', color: '#333' }}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setFormData(prev => ({ ...prev, AsBuiltRequired: !prev.AsBuiltRequired }))}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFormData(prev => ({ ...prev, AsBuiltRequired: !prev.AsBuiltRequired })); } }}
                        style={{
                          width: '36px', height: '20px', borderRadius: '10px',
                          backgroundColor: formData.AsBuiltRequired ? '#1976d2' : '#ccc',
                          position: 'relative', cursor: 'pointer',
                          transition: 'background-color 0.2s'
                        }}
                      >
                        <div style={{
                          width: '16px', height: '16px', borderRadius: '50%',
                          backgroundColor: '#fff', position: 'absolute',
                          top: '2px', left: formData.AsBuiltRequired ? '18px' : '2px',
                          transition: 'left 0.2s',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                        }} />
                      </div>
                      <span>As-built required</span>
                    </label>
                  </div>

                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>Approver Comments</label>
                    <div className="rte-preview-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <IsolatedTextarea
                        value={htmlToPlain(formData.ResponderComments || '')}
                        onChange={(v) => handleEcrInputChange('ResponderComments', ensureHtmlForRte(v))}
                        placeholder="No content. Add comments (required for reject) or click Expand to edit."
                        rows={3}
                        noResize
                      />
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                        <span style={{ fontSize: '12px', color: '#666' }}>
                          Add your response or decision notes. Required when rejecting. Use Expand for rich formatting.
                        </span>
                        <button
                          onClick={() => { setEditorField('ResponderComments'); setEditorOpenKey(Date.now()); }}
                          className="rte-preview-expand-btn"
                          title="Open full editor for Approver Comments"
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>
                          </svg>
                          Expand Editor
                        </button>
                      </div>
                    </div>
                  </div>

                  {renderAttachmentGrid('Responder')}
                </>
              )}

              {modalTab === 'workflow' && editingEcr?.Id && (
                <ApprovalWorkflowPanel
                  projectId={projectId}
                  entityType="ECR"
                  entityId={editingEcr.Id}
                  refreshTrigger={workflowRefreshTrigger}
                  onStatusChange={(newStatus) => {
                    setFormData(prev => ({ ...prev, Status: newStatus }));
                    fetchEcrs();
                    setWorkflowRefreshTrigger(t => t + 1);
                  }}
                />
              )}

              {modalTab === 'workflow' && !editingEcr?.Id && (
                <div style={{ padding: '24px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                  Save the ECR first to use the approval workflow.
                </div>
              )}

              {modalTab === 'audit' && editingEcr?.Id && (
                <div style={{ padding: '0' }}>
                  <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 14px', background: '#f8f9fa', borderRadius: '6px', marginBottom: '12px',
                    border: '1px solid #e0e0e0',
                  }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#333' }}>
                      Activity History
                      <span style={{ marginLeft: '8px', fontSize: '11px', fontWeight: 400, color: '#999' }}>
                        ({auditTrail.length} {auditTrail.length === 1 ? 'entry' : 'entries'})
                      </span>
                    </div>
                    <button
                      onClick={() => fetchAuditTrail(editingEcr.Id)}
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
            </div>

            {editingEcr?.Id && (
              <div style={{ padding: '0 24px 12px', borderTop: '1px solid #eee' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '12px' }}>
                  <div>
                    <label style={{ fontSize: '11px', color: '#888', display: 'block', marginBottom: '2px' }}>Last Modified By</label>
                    <input type="text" value={editingEcr.ModifiedBy || ''} disabled readOnly style={{ width: '100%', fontSize: '12px', color: '#888', background: '#f5f5f5', border: '1px solid #eee', borderRadius: '4px', padding: '6px 8px', boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', color: '#888', display: 'block', marginBottom: '2px' }}>Last Modified Date</label>
                    <input type="text" value={editingEcr.ModifiedDate ? formatDate(editingEcr.ModifiedDate) : ''} disabled readOnly style={{ width: '100%', fontSize: '12px', color: '#888', background: '#f5f5f5', border: '1px solid #eee', borderRadius: '4px', padding: '6px 8px', boxSizing: 'border-box' }} />
                  </div>
                </div>
              </div>
            )}

            <div className="rfi-modal-footer">
              <div className="ecr-workflow-group">
                {(formData.Status || 'Draft') !== 'Pending Response' && editingEcr?.Id && (
                  <button type="button" className="save-btn" onClick={() => setShowWorkflowDialog(true)} disabled={saving}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="22" y1="2" x2="11" y2="13"></line>
                      <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                    </svg>
                    Submit for Approval
                  </button>
                )}
                {(formData.Status || '') === 'Pending Response' && modalTab === 'responder' && (
                  <>
                    <button type="button" className="save-btn ecr-btn-approve" onClick={handleApprove} disabled={saving}>
                      {saving ? (
                        '...'
                      ) : (
                        <>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <polyline points="20 6 9 17 4 12"></polyline>
                          </svg>
                          Approve
                        </>
                      )}
                    </button>
                    <button type="button" className="ecr-btn-reject" onClick={handleReject} disabled={saving}>
                      {saving ? (
                        '...'
                      ) : (
                        <>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                          </svg>
                          Reject
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
              <button className="cancel-btn" onClick={closeModal} disabled={saving}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
                Cancel
              </button>
              <button className="save-btn" onClick={() => handleSave(false)} disabled={saving}>
                {saving ? (
                  'Saving...'
                ) : (
                  <>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm2 16H5V5h11.17L19 7.83V19zm-7-7c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zM6 6h9v4H6z"/>
                    </svg>
                    Save
                  </>
                )}
              </button>
              <button className="save-btn" onClick={() => handleSave(true)} disabled={saving}>
                {saving ? (
                  'Saving...'
                ) : (
                  <>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm2 16H5V5h11.17L19 7.83V19zm-7-7c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zM6 6h9v4H6z"/>
                    </svg>
                    Save &amp; Close
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <RTEModal
        key={`ecr-rte-${editorField}-${editorOpenKey || 0}`}
        isOpen={!!editorField}
        label={editorField === 'ResponderComments' ? 'Approver Comments' : 'ECR Description'}
        value={editorField ? ensureHtmlForRte(rteFieldsLatestRef.current[editorField] ?? formData[editorField] ?? '') : ''}
        onChange={(html) => { if (editorField) handleEcrInputChange(editorField, html); }}
        onClose={() => setEditorField(null)}
      />

      <ApprovalWorkflowDialog
        isOpen={showWorkflowDialog}
        onClose={() => setShowWorkflowDialog(false)}
        projectId={projectId}
        entityType="ECR"
        entityId={editingEcr?.Id}
        entityLabel={editingEcr ? (() => {
          const ecrNum = editingEcr.EcrNumber != null ? `ECR ${String(editingEcr.EcrNumber).padStart(3, '0')}` : 'ECR';
          const docs = editingEcr.Documents && editingEcr.Documents.length > 0
            ? ` — ${editingEcr.Documents.map(d => d.DocNumber).join(', ')}`
            : '';
          return `${ecrNum}${docs} — ${editingEcr.ChangeType || 'No type'}`;
        })() : ''}
        onWorkflowStarted={() => {
          setFormData(prev => ({ ...prev, Status: 'Pending Response' }));
          fetchEcrs();
          setWorkflowRefreshTrigger(t => t + 1);
          setModalTab('workflow');
          showNotif('Approval workflow started. Approvers have been notified.', 'success');
        }}
      />
    </div>
  );
}

export default EngineeringChangeRequest;
