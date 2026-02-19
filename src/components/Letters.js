import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection } from '@syncfusion/ej2-react-grids';
import './Letters.css';
import API_BASE_URL from '../config/api';
import { getAuthHeaders, getAuthHeadersMultipart } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/letters`;
const RFI_URL = `${API_BASE_URL}/api/rfis`;
const UPLOAD_URL = `${API_BASE_URL}/api/upload`;

const PRIORITY_OPTIONS = ['Low', 'Normal', 'High', 'Urgent'];

const STATUS_ICON_MAP = {
  check: 'e-circle-check',
  warning: 'e-warning',
  error: 'e-circle-close',
  clock: 'e-clock',
  draft: 'e-edit',
};

function Letters({ selectedProject }) {
  const gridRef = useRef(null);
  const [letters, setLetters] = useState([]);
  const [filterType, setFilterType] = useState('Outgoing');
  const [notification, setNotification] = useState(null);
  const [saving, setSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMaximized, setModalMaximized] = useState(false);
  const [selectedLetter, setSelectedLetter] = useState(null);
  const [editedLetter, setEditedLetter] = useState(null);
  const [activeTab, setActiveTab] = useState('details');

  const [linkableLetters, setLinkableLetters] = useState([]);
  const [projectRfis, setProjectRfis] = useState([]);
  const [chain, setChain] = useState([]);
  const [linkedRfi, setLinkedRfi] = useState(null);
  const [showRfiBanner, setShowRfiBanner] = useState(true);
  const [deleteConfirm, setDeleteConfirm] = useState({ show: false, records: [] });
  const [selectedAttachment, setSelectedAttachment] = useState(null);

  const letterIdRef = useRef(null);

  const projectId = selectedProject?.Id;

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 5000);
  };

  const fetchLetters = useCallback(async () => {
    if (!projectId) return;
    try {
      const dbType = filterType === 'Received' ? 'Incoming' : 'Outgoing';
      const params = new URLSearchParams({ projectId, type: dbType });
      const resp = await fetch(`${API_URL}?${params}`, { headers: await getAuthHeaders() });
      if (!resp.ok) throw new Error('Failed to fetch letters');
      setLetters(await resp.json());
    } catch (err) {
      showNotification(err.message);
    }
  }, [projectId, filterType]);

  const fetchProjectRfis = useCallback(async () => {
    if (!projectId) return;
    try {
      const resp = await fetch(`${RFI_URL}?projectId=${projectId}`, { headers: await getAuthHeaders() });
      if (resp.ok) setProjectRfis(await resp.json());
    } catch { /* ignore */ }
  }, [projectId]);

  useEffect(() => { fetchLetters(); }, [fetchLetters]);
  useEffect(() => { fetchProjectRfis(); }, [fetchProjectRfis]);

  useEffect(() => {
    letterIdRef.current = selectedLetter?.Id || editedLetter?.Id || null;
  }, [selectedLetter, editedLetter]);

  const fetchLinkedRfi = async (chainData) => {
    const rfiItem = chainData.find(c => c.LinkedRfiId);
    if (!rfiItem) { setLinkedRfi(null); return; }
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(`${RFI_URL}/${rfiItem.LinkedRfiId}`, { headers });
      if (resp.ok) setLinkedRfi(await resp.json());
      else setLinkedRfi(null);
    } catch { setLinkedRfi(null); }
  };

  const loadLetterDetails = async (letterId, keepTab = false) => {
    const headers = await getAuthHeaders();
    try {
      const resp = await fetch(`${API_URL}/${letterId}`, { headers });
      if (resp.ok) {
        const detail = await resp.json();
        setSelectedLetter(detail);
        setEditedLetter({ ...detail, Attachments: detail.attachments || [] });
        if (!keepTab) setActiveTab('details');
      }
    } catch { /* ignore */ }
    try {
      const chainResp = await fetch(`${API_URL}/chain/${letterId}`, { headers });
      if (chainResp.ok) {
        const chainData = await chainResp.json();
        setChain(chainData);
        fetchLinkedRfi(chainData);
      }
    } catch { /* ignore */ }
  };

  const openModal = async (letter, initialTab = 'details') => {
    setSelectedLetter(letter);
    setEditedLetter({ ...letter });
    setActiveTab(initialTab);
    setChain([]);
    setLinkableLetters([]);
    setModalOpen(true);

    const headers = await getAuthHeaders();
    try {
      const resp = await fetch(`${API_URL}/${letter.Id}`, { headers });
      if (resp.ok) {
        const detail = await resp.json();
        setEditedLetter(prev => ({ ...prev, ...detail, Attachments: detail.attachments || [] }));
      }
    } catch { /* ignore */ }

    try {
      const oppositeType = letter.LetterType === 'Outgoing' ? 'Incoming' : 'Outgoing';
      const linkResp = await fetch(`${API_URL}?projectId=${projectId}&type=${oppositeType}`, { headers });
      if (linkResp.ok) setLinkableLetters(await linkResp.json());
    } catch { /* ignore */ }

    try {
      const chainResp = await fetch(`${API_URL}/chain/${letter.Id}`, { headers });
      if (chainResp.ok) {
        const chainData = await chainResp.json();
        setChain(chainData);
        fetchLinkedRfi(chainData);
      }
    } catch { /* ignore */ }
  };

  const closeModal = () => {
    setModalOpen(false);
    setSelectedLetter(null);
    setEditedLetter(null);
    setChain([]);
    setLinkedRfi(null);
    setLinkableLetters([]);
  };

  const handleInputChange = (field, value) => {
    setEditedLetter(prev => ({ ...prev, [field]: value }));
  };

  // --- CRUD ---

  const createLetter = async (type) => {
    try {
      const resp = await fetch(API_URL, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ ProjectId: projectId, LetterType: type, Subject: '' }),
      });
      if (!resp.ok) throw new Error('Failed to create letter');
      const created = await resp.json();
      await fetchLetters();
      openModal(created);
      showNotification(`Letter ${created.LetterNumber} created`, 'success');
    } catch (err) {
      showNotification(err.message);
    }
  };

  const saveLetter = async (andClose = false) => {
    if (!editedLetter) return;
    if (editedLetter.DueDate && editedLetter.LetterDate && editedLetter.DueDate.substring(0, 10) < editedLetter.LetterDate.substring(0, 10)) {
      showNotification('Response Due Date cannot be before the Transmittal Date', 'error');
      return;
    }
    setSaving(true);
    try {
      const resp = await fetch(`${API_URL}/${editedLetter.Id}`, {
        method: 'PUT',
        headers: await getAuthHeaders(),
        body: JSON.stringify(editedLetter),
      });
      if (!resp.ok) throw new Error('Failed to save letter');
      showNotification('Letter saved', 'success');
      await fetchLetters();
      if (andClose) {
        closeModal();
        return;
      }
      const headers = await getAuthHeaders();
      const detailResp = await fetch(`${API_URL}/${editedLetter.Id}`, { headers });
      if (detailResp.ok) {
        const detail = await detailResp.json();
        setEditedLetter(prev => ({ ...prev, ...detail, Attachments: detail.attachments || [] }));
      }
      const chainResp = await fetch(`${API_URL}/chain/${editedLetter.Id}`, { headers });
      if (chainResp.ok) setChain(await chainResp.json());
    } catch (err) {
      showNotification(err.message);
    } finally {
      setSaving(false);
    }
  };

  const requestDeleteRecords = (records) => {
    if (!records || records.length === 0) return;
    const outgoingNonDraft = records.find(r => r.LetterType === 'Outgoing' && r.LetterStatusName && r.LetterStatusName !== 'Draft');
    if (outgoingNonDraft) {
      showNotification(`Cannot delete ${outgoingNonDraft.LetterNumber} — only submitted letters with "Draft" status can be deleted. Current status: "${outgoingNonDraft.LetterStatusName}"`, 'error');
      return;
    }
    setDeleteConfirm({ show: true, records });
  };

  const requestDelete = () => {
    if (!editedLetter) return;
    requestDeleteRecords([editedLetter]);
  };

  const confirmDelete = async () => {
    const records = deleteConfirm.records;
    setDeleteConfirm({ show: false, records: [] });
    if (!records || records.length === 0) return;
    try {
      for (const record of records) {
        const resp = await fetch(`${API_URL}/${record.Id}`, {
          method: 'DELETE',
          headers: await getAuthHeaders(),
        });
        if (!resp.ok) {
          const err = await resp.json();
          throw new Error(err.error || 'Failed to delete letter');
        }
      }
      if (modalOpen) closeModal();
      await fetchLetters();
      showNotification('Letter deleted successfully.', 'success');
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleActionBegin = (args) => {
    if (args.requestType === 'delete') {
      args.cancel = true;
      const records = Array.isArray(args.data) ? args.data : [args.data];
      if (!records || records.length === 0 || !records[0]) return;
      requestDeleteRecords(records);
    }
  };

  const transmitLetter = async () => {
    if (!editedLetter) return;
    try {
      await saveLetter();
      const resp = await fetch(`${API_URL}/${editedLetter.Id}/status`, {
        method: 'PUT',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ status: 'Submitted' }),
      });
      if (!resp.ok) throw new Error('Failed to transmit letter');
      showNotification('Letter transmitted', 'success');
      await fetchLetters();
      closeModal();
    } catch (err) {
      showNotification(err.message);
    }
  };

  const pullBackLetter = async () => {
    if (!editedLetter) return;
    try {
      const resp = await fetch(`${API_URL}/${editedLetter.Id}/status`, {
        method: 'PUT',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ status: 'Draft' }),
      });
      if (!resp.ok) throw new Error('Failed to pull back letter');
      showNotification('Letter pulled back to Draft', 'success');
      await fetchLetters();
      await loadLetterDetails(editedLetter.Id, true);
    } catch (err) {
      showNotification(err.message);
    }
  };

  // --- PDF upload ---

  const handlePdfUpload = async (file, letterId) => {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await fetch(`${UPLOAD_URL}/letter/${letterId}`, {
        method: 'POST',
        headers: await getAuthHeadersMultipart(),
        body: formData,
      });
      if (!resp.ok) throw new Error('Upload failed');
      showNotification('Document uploaded', 'success');
      await fetchLetters();
      if (editedLetter?.Id === letterId) {
        const detailResp = await fetch(`${API_URL}/${letterId}`, { headers: await getAuthHeaders() });
        if (detailResp.ok) {
          const detail = await detailResp.json();
          setEditedLetter(prev => ({ ...prev, ...detail, Attachments: detail.attachments || [] }));
        }
      }
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handlePdfView = async (letterId, e) => {
    if (e) e.stopPropagation();
    try {
      const resp = await fetch(`${UPLOAD_URL}/letter/${letterId}/view`, { headers: await getAuthHeaders() });
      const result = await resp.json();
      if (resp.ok && result.url) {
        window.open(result.url, '_blank');
      } else {
        showNotification(result.error || 'Failed to get document URL', 'error');
      }
    } catch {
      showNotification('Failed to open document', 'error');
    }
  };

  const handlePdfDelete = async (letterId, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm('Remove the uploaded document?')) return;
    try {
      const resp = await fetch(`${UPLOAD_URL}/letter/${letterId}`, {
        method: 'DELETE',
        headers: await getAuthHeaders(),
      });
      if (!resp.ok) throw new Error('Delete failed');
      showNotification('Document removed', 'success');
      await fetchLetters();
      if (editedLetter?.Id === letterId) {
        setEditedLetter(prev => ({ ...prev, ContentBlobUrl: null }));
      }
    } catch (err) {
      showNotification(err.message);
    }
  };

  // --- Attachment handlers ---

  const handleAttachmentUpload = async (attachmentType) => {
    const currentId = letterIdRef.current;
    if (!currentId) {
      showNotification('Please save the letter first before adding attachments', 'error');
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
        const response = await fetch(`${API_BASE_URL}/api/upload/letter-attachment/${currentId}`, {
          method: 'POST',
          headers,
          body: formData,
        });
        const text = await response.text();
        let result;
        try { result = JSON.parse(text); } catch { throw new Error('Server error'); }
        if (!response.ok) throw new Error(result.error || 'Upload failed');
        setEditedLetter(prev => ({
          ...prev,
          Attachments: [...(prev.Attachments || []), result.attachment],
        }));
        showNotification('Attachment uploaded successfully', 'success');
      } catch (err) {
        showNotification(err.message, 'error');
      }
    };
    input.click();
  };

  const handleAttachmentView = async (attachmentId) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/upload/letter-attachment/view/${attachmentId}`, {
        headers: await getAuthHeaders(),
      });
      if (!response.ok) throw new Error('Failed to get view URL');
      const result = await response.json();
      window.open(result.url, '_blank');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const handleAttachmentDelete = async (attachmentId) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/upload/letter-attachment/${attachmentId}`, {
        method: 'DELETE',
        headers: await getAuthHeaders(),
      });
      if (!response.ok) throw new Error('Failed to delete attachment');
      setEditedLetter(prev => ({
        ...prev,
        Attachments: (prev.Attachments || []).filter(a => a.Id !== attachmentId),
      }));
      showNotification('Attachment deleted', 'success');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const handleAttachmentReplace = async (attachmentId, attachmentType) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf,image/jpeg,image/png,image/jpg';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        await fetch(`${API_BASE_URL}/api/upload/letter-attachment/${attachmentId}`, {
          method: 'DELETE',
          headers: await getAuthHeaders(),
        });
        const formData = new FormData();
        formData.append('attachmentType', attachmentType);
        formData.append('file', file);
        const uploadHeaders = await getAuthHeadersMultipart();
        const response = await fetch(`${API_BASE_URL}/api/upload/letter-attachment/${letterIdRef.current}`, {
          method: 'POST',
          headers: uploadHeaders,
          body: formData,
        });
        if (!response.ok) {
          let errorMsg = 'Replace failed';
          try { const err = await response.json(); errorMsg = err.error || errorMsg; } catch { /* ignore */ }
          throw new Error(errorMsg);
        }
        const result = await response.json();
        setEditedLetter(prev => ({
          ...prev,
          Attachments: (prev.Attachments || []).map(a => a.Id === attachmentId ? result.attachment : a),
        }));
        showNotification('Attachment replaced successfully', 'success');
      } catch (err) {
        showNotification(err.message, 'error');
      }
    };
    input.click();
  };

  const renderAttachmentGrid = (type) => {
    const attachments = (editedLetter?.Attachments || []).filter(a => a.AttachmentType === type);
    const canModify = !!(selectedLetter?.Id || editedLetter?.Id);
    return (
      <div className="letter-attachments-section">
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
        {!canModify ? (
          <span className="no-data">Save the letter first to add attachments</span>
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
                      <div onClick={(e) => { e.stopPropagation(); handleAttachmentReplace(att.Id, type); }} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="Replace Document">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                          <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
                          <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
                          <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                      </div>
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

  // --- Grid templates ---

  const pdfTemplate = (props) => {
    const fileInputId = `letter-pdf-${props.Id}`;
    const hasPdf = props.ContentBlobUrl && props.ContentBlobUrl.length > 0;

    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
        {hasPdf ? (
          <div
            onClick={(e) => handlePdfView(props.Id, e)}
            style={{ cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center' }}
            title="View Document"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
              <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
              <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
              <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
            </svg>
          </div>
        ) : (
          <div
            onClick={(e) => { e.stopPropagation(); document.getElementById(fileInputId)?.click(); }}
            style={{ cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center' }}
            title="Upload Document"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ color: '#bbb' }}>
              <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" stroke="currentColor" strokeWidth="1.5" fill="none"/>
              <path d="M14 2V8H20" stroke="currentColor" strokeWidth="1.5" fill="none"/>
              <path d="M12 18V12M12 12L9 15M12 12L15 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
        )}
        <input
          type="file"
          id={fileInputId}
          accept=".pdf,application/pdf"
          style={{ display: 'none' }}
          onChange={(e) => { if (e.target.files?.[0]) handlePdfUpload(e.target.files[0], props.Id); e.target.value = ''; }}
        />
      </div>
    );
  };

  const statusTemplate = (props) => {
    const color = props.StatusColor || '#9e9e9e';
    const iconKey = props.StatusIcon;
    const iconClass = STATUS_ICON_MAP[iconKey] || '';
    if (iconClass) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }} title={props.LetterStatusName || ''}>
          <span className={`e-icons ${iconClass}`} style={{ fontSize: '16px', color }} />
        </div>
      );
    }
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }} title={props.LetterStatusName || ''}>
        <div style={{ width: '13px', height: '13px', borderRadius: '50%', backgroundColor: color, border: '2px solid rgba(0,0,0,0.15)', flexShrink: 0, boxSizing: 'border-box' }} />
      </div>
    );
  };

  const dateTemplate = (field) => (props) => {
    const val = props[field];
    if (!val) return '';
    return val.split('T')[0];
  };

  // --- Toolbar ---

  const toolbarClick = (args) => {
    if (args.item.id === 'addLetter') {
      const type = filterType === 'Received' ? 'Incoming' : 'Outgoing';
      createLetter(type);
    }
  };

  const toolbarLabel = filterType === 'Received' ? 'Add Received' : 'Add Submitted';
  const toolbarIcon = filterType === 'Received' ? 'e-icons e-import' : 'e-icons e-export';

  const isOutgoing = editedLetter?.LetterType === 'Outgoing';
  const isDraft = (editedLetter?.LetterStatusName || '') === 'Draft' || !editedLetter?.LetterStatusName;

  const senderOrRecipient = (props) => {
    if (props.LetterType === 'Outgoing') return props.RecipientCompany || props.RecipientName || '';
    return props.SenderCompany || props.SenderName || '';
  };

  return (
    <div className="letters-container">
      {notification && !modalOpen && (
        <div className={`letter-notification ${notification.type}`}>
          <span>{notification.message}</span>
          <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
        </div>
      )}

      <div className="letters-toggle-bar">
        <button className={filterType === 'Outgoing' ? 'active' : ''} onClick={() => setFilterType('Outgoing')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>
          Submitted
        </button>
        <button className={filterType === 'Received' ? 'active' : ''} onClick={() => setFilterType('Received')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>
          Received
        </button>
      </div>

      <div className="letters-grid-wrapper">
        <GridComponent
          ref={gridRef}
          dataSource={letters}
          height="100%"
          allowSorting
          allowFiltering
          filterSettings={{ type: 'Excel' }}
          allowResizing
          allowSelection
          selectionSettings={{ type: 'Single' }}
          editSettings={{ allowDeleting: true }}
          toolbar={[{ text: toolbarLabel, tooltipText: toolbarLabel, id: 'addLetter', prefixIcon: toolbarIcon }, 'Delete']}
          toolbarClick={toolbarClick}
          actionBegin={handleActionBegin}
          recordDoubleClick={(args) => openModal(args.rowData)}
        >
          <ColumnsDirective>
            <ColumnDirective field="Id" headerText="ID" width="60" isPrimaryKey visible={false} />
            <ColumnDirective
              headerText=""
              width="40"
              minWidth="40"
              template={pdfTemplate}
              allowEditing={false}
              allowFiltering={false}
              allowSorting={false}
              textAlign="Center"
            />
            <ColumnDirective
              field="LetterStatusName"
              headerText="Status"
              width="70"
              minWidth="50"
              textAlign="Center"
              template={statusTemplate}
              allowFiltering
              allowSorting
            />
            <ColumnDirective field="LetterNumber" headerText="Letter #" width="130" />
            <ColumnDirective field="Subject" headerText="Subject" width="250" />
            <ColumnDirective
              headerText={filterType === 'Received' ? 'Sender' : 'Recipient'}
              width="180"
              template={(props) => <span>{senderOrRecipient(props)}</span>}
              allowFiltering={false}
            />
            <ColumnDirective
              headerText="Linked To"
              width="130"
              template={(props) => {
                const hasLink = props.LinkedLetterId || props.LinkedLetterNumber;
                return (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', height: '100%' }}>
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {props.LinkedLetterNumber || '—'}
                    </span>
                    {hasLink && (
                      <button
                        type="button"
                        className="letter-linked-flow-btn"
                        onClick={(e) => { e.stopPropagation(); openModal(props, 'flow'); }}
                        title="Open Communication Flow"
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                          <polyline points="15 3 21 3 21 9"/>
                          <line x1="10" y1="14" x2="21" y2="3"/>
                        </svg>
                      </button>
                    )}
                  </div>
                );
              }}
              allowFiltering={false}
              allowSorting={false}
            />
            <ColumnDirective
              headerText="RFI Ref"
              width="100"
              template={(props) => {
                if (!props.LinkedRfiId) return <span style={{ color: '#bbb' }}>—</span>;
                const rfiLabel = props.LinkedRfiNumber != null ? `RFI-${String(props.LinkedRfiNumber).padStart(3, '0')}` : '—';
                return (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', height: '100%' }}>
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {rfiLabel}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        window.open(`${window.location.origin}${window.location.pathname}?rfiId=${props.LinkedRfiId}`, '_blank');
                      }}
                      title={`Open ${rfiLabel} in new tab`}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666' }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                        <polyline points="15 3 21 3 21 9" />
                        <line x1="10" y1="14" x2="21" y2="3" />
                      </svg>
                    </button>
                  </div>
                );
              }}
              allowFiltering={false}
              allowSorting={false}
            />
            <ColumnDirective
              field="LetterDate"
              headerText="Transmittal Date"
              width="110"
              template={dateTemplate('LetterDate')}
              textAlign="Right"
            />
            <ColumnDirective field="Priority" headerText="Priority" width="90" />
          </ColumnsDirective>
          <Inject services={[Sort, Filter, Toolbar, Edit, Resize, Selection]} />
        </GridComponent>
      </div>

      {/* Letter Detail Modal */}
      {modalOpen && editedLetter && (
        <div className="letter-modal-overlay" onClick={closeModal}>
          <div className={`letter-modal${modalMaximized ? ' letter-modal-maximized' : ''}`} onClick={(e) => e.stopPropagation()}>
            <div className="letter-modal-window-btns">
              <button
                className="letter-modal-maximize"
                onClick={() => setModalMaximized(p => !p)}
                title={modalMaximized ? 'Restore' : 'Maximize'}
              >
                {modalMaximized ? (
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="3" y="0" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5"/><rect x="0" y="3" width="11" height="11" rx="1.5" fill="white" stroke="currentColor" strokeWidth="1.5"/></svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><rect x="1" y="1" width="12" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>
                )}
              </button>
              <button className="letter-modal-close" onClick={closeModal}>&times;</button>
            </div>

            {notification && (
              <div className={`letter-notification modal-notification ${notification.type}`}>
                <span>{notification.message}</span>
                <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
              </div>
            )}

            <div className="letter-modal-header">
              <span className="letter-header-title">{editedLetter.LetterNumber || 'New Letter'}</span>
              <div className="letter-header-right">
                <span className="letter-status-badge-header" style={{ background: (editedLetter.StatusColor || '#9e9e9e') + '20', color: editedLetter.StatusColor || '#9e9e9e' }}>
                  {editedLetter.LetterStatusName || (isOutgoing ? 'Draft' : 'Received')}
                </span>
              </div>
            </div>

            <div className="letter-modal-tabs">
              <button className={`tab-btn ${activeTab === 'details' ? 'active' : ''}`} onClick={() => setActiveTab('details')}>
                Details
              </button>
              <button className={`tab-btn ${activeTab === 'flow' ? 'active' : ''}`} onClick={() => setActiveTab('flow')}>
                Communication Flow
                {chain.length > 1 && <span className="tab-badge">{chain.length}</span>}
              </button>
            </div>

            <div className="letter-modal-content">
              {activeTab === 'details' && (
                <div className="letter-section-content">
                  {/* PDF Upload Section */}
                  <div className="letter-pdf-section">
                    <label>Letter Document</label>
                    {editedLetter.ContentBlobUrl ? (
                      <table className="attachment-grid">
                        <thead>
                          <tr>
                            <th className="att-col-doc">Document</th>
                            <th className="att-col-name">File Name</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="att-col-doc">
                              <div className="att-doc-icons">
                                <div onClick={() => handlePdfView(editedLetter.Id)} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="View Document">
                                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                                    <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
                                    <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
                                    <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
                                  </svg>
                                </div>
                                <div onClick={() => document.getElementById('modal-pdf-upload')?.click()} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="Replace Document">
                                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                                    <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
                                    <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
                                    <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                                  </svg>
                                </div>
                                <div onClick={() => handlePdfDelete(editedLetter.Id)} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="Remove Document">
                                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                                    <path d="M6 19C6 20.1 6.9 21 8 21H16C17.1 21 18 20.1 18 19V7H6V19ZM8 9H16V19H8V9ZM15.5 4L14.5 3H9.5L8.5 4H5V6H19V4H15.5Z" fill="currentColor"/>
                                  </svg>
                                </div>
                              </div>
                            </td>
                            <td className="att-col-name" title={editedLetter.ContentBlobUrl}>
                              {editedLetter.ContentBlobUrl.split('/').pop() || 'Document.pdf'}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    ) : (
                      <div className="letter-pdf-upload-area" onClick={() => document.getElementById('modal-pdf-upload')?.click()}>
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#999" strokeWidth="1.5">
                          <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z"/>
                          <path d="M14 2V8H20"/>
                          <path d="M12 18V12M12 12L9 15M12 12L15 15" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                        <span>Click to upload PDF document</span>
                      </div>
                    )}
                    <input
                      type="file"
                      id="modal-pdf-upload"
                      accept=".pdf,application/pdf"
                      style={{ display: 'none' }}
                      onChange={(e) => { if (e.target.files?.[0]) handlePdfUpload(e.target.files[0], editedLetter.Id); e.target.value = ''; }}
                    />
                  </div>

                  {/* Common fields */}
                  <div className="letter-field-row">
                    <div className="letter-field" style={{ flex: '0 0 25%' }}>
                      <label>Letter Number</label>
                      <input type="text" value={editedLetter.LetterNumber || ''} disabled />
                    </div>
                    <div className="letter-field">
                      <label>Subject</label>
                      <input type="text" value={editedLetter.Subject || ''} onChange={(e) => handleInputChange('Subject', e.target.value)} />
                    </div>
                  </div>

                  {isOutgoing ? (
                    <>
                      <div className="letter-field-row">
                        <div className="letter-field">
                          <label>Recipient Name</label>
                          <input type="text" value={editedLetter.RecipientName || ''} onChange={(e) => handleInputChange('RecipientName', e.target.value)} />
                        </div>
                        <div className="letter-field">
                          <label>Recipient Company</label>
                          <input type="text" value={editedLetter.RecipientCompany || ''} onChange={(e) => handleInputChange('RecipientCompany', e.target.value)} />
                        </div>
                        <div className="letter-field">
                          <label>Recipient Email</label>
                          <input type="email" value={editedLetter.RecipientEmail || ''} onChange={(e) => handleInputChange('RecipientEmail', e.target.value)} />
                        </div>
                      </div>
                      <div className="letter-field-row">
                        <div className="letter-field">
                          <label>Sender Name</label>
                          <input type="text" value={editedLetter.SenderName || ''} onChange={(e) => handleInputChange('SenderName', e.target.value)} />
                        </div>
                      </div>
                      <div className="letter-field-row">
                        <div className="letter-field">
                          <label>Transmittal Date</label>
                          <input type="date" value={editedLetter.LetterDate ? editedLetter.LetterDate.substring(0, 10) : ''} onChange={(e) => handleInputChange('LetterDate', e.target.value)} />
                        </div>
                        <div className="letter-field">
                          <label>Response Due Date</label>
                          <input
                            type="date"
                            value={editedLetter.DueDate ? editedLetter.DueDate.substring(0, 10) : ''}
                            min={editedLetter.LetterDate ? editedLetter.LetterDate.substring(0, 10) : ''}
                            onChange={(e) => handleInputChange('DueDate', e.target.value)}
                          />
                        </div>
                        <div className="letter-field">
                          <label>Priority</label>
                          <select value={editedLetter.Priority || 'Normal'} onChange={(e) => handleInputChange('Priority', e.target.value)}>
                            {PRIORITY_OPTIONS.map(p => <option key={p} value={p}>{p}</option>)}
                          </select>
                        </div>
                      </div>
                      <div className="letter-field-row">
                        <div className="letter-field">
                          <label>RFI Reference</label>
                          <select
                            value={editedLetter.LinkedRfiId || ''}
                            onChange={(e) => handleInputChange('LinkedRfiId', e.target.value ? parseInt(e.target.value) : null)}
                          >
                            <option value="">-- None --</option>
                            {projectRfis.map(r => (
                              <option key={r.Id} value={r.Id}>RFI-{String(r.RFINumber).padStart(3, '0')} — {r.Title || 'No title'}</option>
                            ))}
                          </select>
                        </div>
                        <div className="letter-field">
                          <label>In Response To (Received Letter)</label>
                          <select
                            value={editedLetter.LinkedLetterId || ''}
                            onChange={(e) => handleInputChange('LinkedLetterId', e.target.value ? parseInt(e.target.value) : null)}
                          >
                            <option value="">-- None --</option>
                            {linkableLetters.map(l => (
                              <option key={l.Id} value={l.Id}>{l.LetterNumber} — {l.Subject || 'No subject'}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {renderAttachmentGrid('Sender')}
                    </>
                  ) : (
                    <>
                      <div className="letter-field-row">
                        <div className="letter-field">
                          <label>Sender Name</label>
                          <input type="text" value={editedLetter.SenderName || ''} onChange={(e) => handleInputChange('SenderName', e.target.value)} />
                        </div>
                        <div className="letter-field">
                          <label>Sender Company</label>
                          <input type="text" value={editedLetter.SenderCompany || ''} onChange={(e) => handleInputChange('SenderCompany', e.target.value)} />
                        </div>
                      </div>
                      <div className="letter-field-row">
                        <div className="letter-field">
                          <label>Transmittal Date</label>
                          <input type="date" value={editedLetter.LetterDate ? editedLetter.LetterDate.substring(0, 10) : ''} onChange={(e) => handleInputChange('LetterDate', e.target.value)} />
                        </div>
                        <div className="letter-field">
                          <label>Response Due Date</label>
                          <input
                            type="date"
                            value={editedLetter.DueDate ? editedLetter.DueDate.substring(0, 10) : ''}
                            min={editedLetter.LetterDate ? editedLetter.LetterDate.substring(0, 10) : ''}
                            onChange={(e) => handleInputChange('DueDate', e.target.value)}
                          />
                        </div>
                        <div className="letter-field">
                          <label>Priority</label>
                          <select value={editedLetter.Priority || 'Normal'} onChange={(e) => handleInputChange('Priority', e.target.value)}>
                            {PRIORITY_OPTIONS.map(p => <option key={p} value={p}>{p}</option>)}
                          </select>
                        </div>
                      </div>
                      <div className="letter-field-row">
                        <div className="letter-field">
                          <label>RFI Reference</label>
                          <select
                            value={editedLetter.LinkedRfiId || ''}
                            onChange={(e) => handleInputChange('LinkedRfiId', e.target.value ? parseInt(e.target.value) : null)}
                          >
                            <option value="">-- None --</option>
                            {projectRfis.map(r => (
                              <option key={r.Id} value={r.Id}>RFI-{String(r.RFINumber).padStart(3, '0')} — {r.Title || 'No title'}</option>
                            ))}
                          </select>
                        </div>
                        <div className="letter-field">
                          <label>In Response To (Submitted Letter)</label>
                          <select
                            value={editedLetter.LinkedLetterId || ''}
                            onChange={(e) => handleInputChange('LinkedLetterId', e.target.value ? parseInt(e.target.value) : null)}
                          >
                            <option value="">-- None --</option>
                            {linkableLetters.map(l => (
                              <option key={l.Id} value={l.Id}>{l.LetterNumber} — {l.Subject || 'No subject'}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {renderAttachmentGrid('Sender')}
                    </>
                  )}

                  {/* Tracking info */}
                  {selectedLetter?.Id && (
                    <div className="letter-field-row" style={{ marginTop: '16px' }}>
                      <div className="letter-field">
                        <label style={{ fontSize: '11px', color: '#888' }}>Last Modified By</label>
                        <input type="text" value={editedLetter.ModifiedBy || ''} disabled style={{ fontSize: '12px', color: '#888', background: '#f5f5f5' }} />
                      </div>
                      <div className="letter-field">
                        <label style={{ fontSize: '11px', color: '#888' }}>Last Modified Date</label>
                        <input type="text" value={editedLetter.ModifiedDate ? editedLetter.ModifiedDate.split('T')[0] : ''} disabled style={{ fontSize: '12px', color: '#888', background: '#f5f5f5' }} />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'flow' && (
                <div className="letter-section-content">
                  {chain.length <= 1 ? (
                    <div className="letter-flow-empty">
                      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#ccc" strokeWidth="1.5">
                        <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                      <p>No linked correspondence yet.</p>
                      <span>Link this letter to another using the "In Response To" field in the Details tab.</span>
                    </div>
                  ) : (
                    <div className="letter-flow-log">
                      {linkedRfi && (
                        <div className="flow-rfi-toggle-bar">
                          <label className="flow-toggle-label">
                            <input
                              type="checkbox"
                              checked={showRfiBanner}
                              onChange={() => setShowRfiBanner(prev => !prev)}
                            />
                            <span className="flow-toggle-switch" />
                            Show RFIs
                          </label>
                        </div>
                      )}
                      {(() => {
                        const fmtDate = (d) => {
                          if (!d) return '—';
                          const dt = new Date(d);
                          return dt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
                        };
                        const items = chain.map(c => ({ ...c, _type: 'letter', _sortDate: new Date(c.LetterDate || c.CreatedDate) }));
                        if (linkedRfi && showRfiBanner) {
                          items.push({ ...linkedRfi, _type: 'rfi', _sortDate: new Date(linkedRfi.RequestedDate || linkedRfi.CreatedDate) });
                        }
                        items.sort((a, b) => a._sortDate - b._sortDate);

                        return items.map((item, idx) => {
                          const isLast = idx === items.length - 1;

                          if (item._type === 'rfi') {
                            return (
                              <div key={`rfi-${item.Id}`} className={`flow-item rfi-flow-item ${isLast ? 'current' : ''}`}>
                                <div className="flow-connector">
                                  <div className="flow-dot rfi" />
                                  {!isLast && <div className="flow-line" />}
                                </div>
                                <div
                                  className="flow-card flow-card-rfi"
                                  onDoubleClick={() => window.open(`${window.location.origin}${window.location.pathname}?rfiId=${item.Id}`, '_blank')}
                                  style={{ cursor: 'pointer' }}
                                  title="Double-click to open this RFI in a new tab"
                                >
                                  <div className="flow-card-header">
                                    <span className="flow-type-badge rfi">RFI</span>
                                    <span className="flow-number">RFI-{String(item.RFINumber).padStart(3, '0')}</span>
                                    <span className="flow-status">{item.Status}</span>
                                    {isLast && <span className="flow-current-tag">Latest</span>}
                                  </div>
                                  {item.CreatedBy && (
                                    <div className="flow-card-sender">
                                      <span>Requested by: <strong>{item.CreatedBy}</strong></span>
                                    </div>
                                  )}
                                  {(() => {
                                    const rfiDue = item.DueDate ? new Date(item.DueDate) : null;
                                    const rfiAnswered = item.DateAnswered ? new Date(item.DateAnswered) : null;
                                    const rfiLate = rfiDue && rfiAnswered && rfiAnswered > rfiDue;
                                    const rfiOverdue = rfiDue && !rfiAnswered && new Date() > rfiDue;
                                    return (
                                      <div className="flow-card-dates">
                                        <span className="flow-date"><strong>Transmittal Date:</strong> {fmtDate(item.RequestedDate)}</span>
                                        <span className="flow-date"><strong>Response Due Date:</strong> {fmtDate(item.DueDate)}</span>
                                        <span className={`flow-date ${rfiLate ? 'late' : ''} ${rfiOverdue ? 'overdue' : ''}`}>
                                          <strong>Response Received Date:</strong> {fmtDate(item.DateAnswered)}
                                          {rfiLate && <span className="flow-late-flag" title="Response was received after the due date"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg> Late</span>}
                                          {rfiOverdue && <span className="flow-overdue-flag" title="Response is overdue"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg> Overdue</span>}
                                        </span>
                                      </div>
                                    );
                                  })()}
                                  <div className="flow-card-body">
                                    <span className="flow-subject">{item.Title || 'No subject'}</span>
                                  </div>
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
                          }

                          const isIncoming = item.LetterType === 'Incoming';
                          const nextLetterIdx = items.findIndex((it, i) => i > idx && it._type === 'letter');
                          const nextLetter = nextLetterIdx >= 0 ? items[nextLetterIdx] : null;
                          const responseReceivedDate = nextLetter ? nextLetter.LetterDate : null;

                          return (
                            <div key={item.Id} className={`flow-item ${isIncoming ? 'incoming' : 'outgoing'} ${isLast ? 'current' : ''}`}>
                              <div className="flow-connector">
                                <div className={`flow-dot ${isIncoming ? 'incoming' : 'outgoing'}`} />
                                {!isLast && <div className="flow-line" />}
                              </div>
                              <div
                                className="flow-card"
                                onDoubleClick={() => { if (item.Id !== editedLetter.Id) loadLetterDetails(item.Id, true); }}
                                style={{ cursor: item.Id !== editedLetter.Id ? 'pointer' : undefined }}
                                title={item.Id !== editedLetter.Id ? 'Double-click to open this letter' : ''}
                              >
                                <div className="flow-card-header">
                                  <span className={`flow-type-badge ${isIncoming ? 'incoming' : 'outgoing'}`} title={isIncoming ? (item.SenderCompany || '') : (item.ProjectCompanyName || '')}>
                                    {isIncoming ? (item.SenderCompany || 'Received') : (item.ProjectCompanyName || 'Submitted')}
                                  </span>
                                  <span className="flow-number">{item.LetterNumber}</span>
                                  <span className="flow-status">{item.LetterStatusName}</span>
                                  {isLast && <span className="flow-current-tag">Latest</span>}
                                </div>
                                {(() => {
                                  const senderLine = isIncoming
                                    ? (item.SenderName ? `From: ${item.SenderName}${item.SenderCompany ? ` — ${item.SenderCompany}` : ''}` : null)
                                    : (item.SenderName ? `From: ${item.SenderName}` : null);
                                  const recipientLine = !isIncoming
                                    ? (item.RecipientName ? `To: ${item.RecipientName}${item.RecipientCompany ? ` — ${item.RecipientCompany}` : ''}` : null)
                                    : null;
                                  return (senderLine || recipientLine) ? (
                                    <div className="flow-card-sender">
                                      {senderLine && <span>{senderLine}</span>}
                                      {recipientLine && <span>{recipientLine}</span>}
                                    </div>
                                  ) : null;
                                })()}
                                {(() => {
                                  const ltrDue = item.DueDate ? new Date(item.DueDate) : null;
                                  const ltrReceived = responseReceivedDate ? new Date(responseReceivedDate) : null;
                                  const ltrLate = ltrDue && ltrReceived && ltrReceived > ltrDue;
                                  const ltrOverdue = ltrDue && !ltrReceived && new Date() > ltrDue;
                                  return (
                                    <div className="flow-card-dates">
                                      <span className="flow-date"><strong>Transmittal Date:</strong> {fmtDate(item.LetterDate)}</span>
                                      <span className="flow-date"><strong>Response Due Date:</strong> {fmtDate(item.DueDate)}</span>
                                      <span className={`flow-date ${ltrLate ? 'late' : ''} ${ltrOverdue ? 'overdue' : ''}`}>
                                        <strong>Response Received Date:</strong> {fmtDate(responseReceivedDate)}
                                        {ltrLate && <span className="flow-late-flag" title="Response was received after the due date"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg> Late</span>}
                                        {ltrOverdue && <span className="flow-overdue-flag" title="Response is overdue"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg> Overdue</span>}
                                      </span>
                                    </div>
                                  );
                                })()}
                                <div className="flow-card-body">
                                  <span className="flow-subject">{item.Subject || 'No subject'}</span>
                                </div>
                                {item.ContentBlobUrl && (
                                  <div className="flow-card-doc" onClick={(e) => { e.stopPropagation(); handlePdfView(item.Id); }} title="View Document">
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
                  )}
                </div>
              )}
            </div>

            <div className="letter-modal-footer">
              {(isOutgoing ? isDraft : true) && (
                <button className="cancel-btn" onClick={requestDelete}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                  </svg>
                  Delete
                </button>
              )}
              <div style={{ flex: 1 }} />
              <button className="cancel-btn" onClick={closeModal}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
                Cancel
              </button>
              <button className="save-btn" onClick={() => saveLetter(false)} disabled={saving}>
                {saving ? 'Saving...' : (
                  <>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm2 16H5V5h11.17L19 7.83V19zm-7-7c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zM6 6h9v4H6z"/>
                    </svg>
                    Save
                  </>
                )}
              </button>
              <button className="save-btn save-close-btn" onClick={() => saveLetter(true)} disabled={saving}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7l-4-4zm2 16H5V5h11.17L19 7.83V19zm-7-7c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3zM6 6h9v4H6z"/>
                </svg>
                Save &amp; Close
              </button>
              {isOutgoing && isDraft && (
                <button className="save-btn" onClick={transmitLetter}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
                  </svg>
                  Transmit
                </button>
              )}
              {isOutgoing && !isDraft && (
                <button className="cancel-btn" onClick={pullBackLetter}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M9 11H7.83l4.58-4.59L11 5l-7 7 7 7 1.41-1.41L7.83 13H17v-2H9z"/>
                  </svg>
                  Pull Back
                </button>
              )}
            </div>
          </div>
        </div>
      )}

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
              Are you sure you want to delete {deleteConfirm.records.map(r => r.LetterNumber).join(', ')}?
            </p>
            {deleteConfirm.records.some(r => r.LetterType === 'Incoming') && (
              <p style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#d32f2f', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="#d32f2f">
                  <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>
                </svg>
                Received letters cannot be recovered once deleted.
              </p>
            )}
            <p style={{ margin: '0 0 20px 0', fontSize: '13px', color: '#d32f2f', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="#d32f2f">
                <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>
              </svg>
              This action cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button className="cancel-btn" onClick={() => setDeleteConfirm({ show: false, records: [] })}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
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
    </div>
  );
}

export default Letters;
