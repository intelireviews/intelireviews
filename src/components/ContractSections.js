import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection, Group } from '@syncfusion/ej2-react-grids';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import './RFI.css';
import API_BASE_URL from '../config/api';
import { getAuthHeaders, getAuthHeadersMultipart } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/contract-sections`;
const STATUSES_URL = `${API_BASE_URL}/api/statuses`;

function ContractSections({ projectId }) {
  const gridRef = useRef(null);
  const initialLoadRef = useRef(true);
  const prevDataJsonRef = useRef(null);
  const [contractSectionsData, setContractSectionsData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [siblingUpload, setSiblingUpload] = useState({ show: false, file: null, recordId: null, siblings: [] });
  const [deleteConfirm, setDeleteConfirm] = useState({ show: false, records: [] });
  const [pdfDeleteConfirm, setPdfDeleteConfirm] = useState({ show: false, recordId: null, siblings: [] });
  const [removeAllParagraphs, setRemoveAllParagraphs] = useState(true);
  const [uploadAllParagraphs, setUploadAllParagraphs] = useState(true);
  const statusesRef = useRef(['Active', 'Inactive']);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const fetchContractSections = useCallback(async (isInitial = false) => {
    try {
      if (isInitial) {
        setLoading(true);
      }
      setError(null);
      const url = projectId ? `${API_URL}?projectId=${projectId}` : API_URL;
      const response = await fetch(url, {
        headers: await getAuthHeaders(),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      const dataJson = JSON.stringify(data);
      // Skip re-render if data hasn't changed (prevents flicker on auto-refresh)
      if (dataJson !== prevDataJsonRef.current) {
        prevDataJsonRef.current = dataJson;
        setContractSectionsData(data);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      if (isInitial) {
        setLoading(false);
      }
    }
  }, [projectId]);

  useEffect(() => {
    fetchContractSections(true);
  }, [fetchContractSections]);

  // Fetch status values for dropdown
  useEffect(() => {
    const fetchStatusValues = async () => {
      try {
        const headers = await getAuthHeaders();
        const response = await fetch(STATUSES_URL, { headers });
        if (response.ok) {
          const data = await response.json();
          statusesRef.current = data.map(s => s.Name);
        }
      } catch (err) {
        // Error handled silently
      }
    };
    fetchStatusValues();
  }, []);

  // Auto-refresh every 30 seconds (pauses during editing)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing) {
        fetchContractSections();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchContractSections, isEditing]);

  const filterSettings = { type: 'Excel' };
  const groupSettings = {
    columns: ['Division', 'SectionName'],
    showDropArea: true,
    showGroupedColumn: true
  };
  const toolbar = [
    'Add', 
    'Edit', 
    { text: 'Copy', tooltipText: 'Copy Selected Contract Section', id: 'copySection', prefixIcon: 'e-copy' },
    { text: 'Delete', tooltipText: 'Delete Selected Contract Section', id: 'deleteSection', prefixIcon: 'e-delete' },
    'Update', 
    'Cancel',
    { text: 'Expand All', tooltipText: 'Expand All Groups', id: 'expandAll', prefixIcon: 'e-expand' },
    { text: 'Collapse All', tooltipText: 'Collapse All Groups', id: 'collapseAll', prefixIcon: 'e-collapse-2' }
  ];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: false };

  // State dropdown edit template
  const statusEdit = {
    create: () => {
      const input = document.createElement('input');
      return input;
    },
    read: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        return element.ej2_instances[0].value;
      }
      return '';
    },
    destroy: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        element.ej2_instances[0].destroy();
      }
    },
    write: (args) => {
      new DropDownList({
        dataSource: statusesRef.current,
        value: args.rowData[args.column.field] || statusesRef.current[0] || 'Active',
        placeholder: 'Select Status',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  };

  // Upload a PDF to a single record
  const uploadPdfToRecord = async (file, recordId) => {
    const formData = new FormData();
    formData.append('file', file);

    const headers = await getAuthHeadersMultipart();
    const response = await fetch(`${API_BASE_URL}/api/upload/contract-section/${recordId}`, {
      method: 'POST',
      headers,
      body: formData
    });
    
    const result = await response.json();
    
    if (!response.ok) {
      throw new Error(result.error || 'Upload failed');
    }
    return result;
  };

  // Apply an existing blob URL to sibling section records
  const applyPdfToSiblings = async (pdfUrl, siblingIds) => {
    const headers = await getAuthHeaders();
    const response = await fetch(`${API_BASE_URL}/api/upload/contract-section/apply-to-siblings`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdfUrl, sectionIds: siblingIds })
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || 'Failed to apply PDF to other paragraphs');
    }
    return result;
  };

  // Handle PDF upload — checks for sibling paragraphs under the same section
  const handlePdfUpload = async (file, recordId) => {
    if (!file) return;
    
    if (file.type !== 'application/pdf') {
      showNotification('Please select a PDF file.', 'error');
      return;
    }

    // Find the current record to get its SectionName
    const currentRecord = contractSectionsData.find(r => r.Id === recordId);
    if (!currentRecord) {
      showNotification('Record not found.', 'error');
      return;
    }

    // Find sibling paragraphs: same SectionName, different record, no PDF yet
    const siblings = contractSectionsData.filter(
      r => r.Id !== recordId
        && r.SectionName === currentRecord.SectionName
        && (!r.PdfUrl || r.PdfUrl.length === 0)
    );

    if (siblings.length > 0) {
      // Show confirmation modal
      setUploadAllParagraphs(true);
      setSiblingUpload({ show: true, file, recordId, siblings });
    } else {
      // No siblings — upload directly
      await doUploadSingle(file, recordId);
    }
  };

  // Upload to a single record only
  const doUploadSingle = async (file, recordId) => {
    try {
      showNotification(`Uploading "${file.name}"...`, 'info');
      await uploadPdfToRecord(file, recordId);
      showNotification(`PDF "${file.name}" uploaded successfully!`, 'success');
      prevDataJsonRef.current = null;
      await fetchContractSections();
    } catch (error) {
      showNotification(`Failed to upload PDF: ${error.message}`, 'error');
    }
  };

  // Upload to the record and apply to all siblings
  const doUploadWithSiblings = async (file, recordId, siblingIds) => {
    try {
      showNotification(`Uploading "${file.name}" to all paragraphs...`, 'info');
      const result = await uploadPdfToRecord(file, recordId);
      if (siblingIds.length > 0) {
        await applyPdfToSiblings(result.url, siblingIds);
      }
      showNotification(`PDF "${file.name}" uploaded to ${1 + siblingIds.length} paragraph(s) successfully!`, 'success');
      prevDataJsonRef.current = null;
      await fetchContractSections();
    } catch (error) {
      showNotification(`Failed to upload PDF: ${error.message}`, 'error');
    }
  };

  // Delete PDF from a single record
  const doDeletePdfSingle = async (recordId) => {
    try {
      showNotification('Removing PDF...', 'info');
      const headers = await getAuthHeaders();
      const response = await fetch(`${API_BASE_URL}/api/upload/contract-section/${recordId}`, {
        method: 'DELETE',
        headers
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Delete failed');
      showNotification('PDF removed successfully!', 'success');
      prevDataJsonRef.current = null;
      await fetchContractSections();
    } catch (error) {
      showNotification(`Failed to remove PDF: ${error.message}`, 'error');
    }
  };

  // Delete PDF from multiple records (clear URL only, blob deleted once)
  const doDeletePdfWithSiblings = async (recordId, siblingIds) => {
    try {
      showNotification('Removing PDF from all paragraphs...', 'info');
      const headers = await getAuthHeaders();
      // Delete blob + clear URL for the main record
      const response = await fetch(`${API_BASE_URL}/api/upload/contract-section/${recordId}`, {
        method: 'DELETE',
        headers
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Delete failed');
      // Clear URL for siblings (blob already deleted)
      if (siblingIds.length > 0) {
        await fetch(`${API_BASE_URL}/api/upload/contract-section/apply-to-siblings`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ pdfUrl: null, sectionIds: siblingIds })
        });
      }
      showNotification(`PDF removed from ${1 + siblingIds.length} paragraph(s) successfully!`, 'success');
      prevDataJsonRef.current = null;
      await fetchContractSections();
    } catch (error) {
      showNotification(`Failed to remove PDF: ${error.message}`, 'error');
    }
  };

  // Handle PDF deletion — checks for sibling paragraphs with the same PDF
  const handlePdfDelete = (recordId) => {
    const currentRecord = contractSectionsData.find(r => r.Id === recordId);
    if (!currentRecord) return;

    // Find siblings: same SectionName, different record, same PdfUrl
    const siblings = contractSectionsData.filter(
      r => r.Id !== recordId
        && r.SectionName === currentRecord.SectionName
        && r.PdfUrl && r.PdfUrl === currentRecord.PdfUrl
    );

    setRemoveAllParagraphs(true);
    setPdfDeleteConfirm({ show: true, recordId, siblings });
  };

  // Document attachment template (display mode) - compact gray icons matching return status style
  const pdfTemplate = (props) => {
    const fileInputId = `pdf-upload-${props.Id}`;
    const hasPdf = props.PdfUrl && props.PdfUrl.length > 0;

    const handleViewClick = async (e) => {
      e.stopPropagation();
      try {
        const headers = await getAuthHeaders();
        const response = await fetch(`${API_BASE_URL}/api/upload/contract-section/${props.Id}/view`, { headers });
        const result = await response.json();
        if (response.ok && result.url) {
          window.open(result.url, '_blank');
        } else {
          showNotification(result.error || 'Failed to get document URL', 'error');
        }
      } catch (error) {
        showNotification('Failed to open document', 'error');
      }
    };

    const handleUploadClick = (e) => {
      e.stopPropagation();
      document.getElementById(fileInputId)?.click();
    };

    const handleDeleteClick = (e) => {
      e.stopPropagation();
      handlePdfDelete(props.Id);
    };

    const handleFileChange = (e) => {
      const file = e.target.files?.[0];
      if (file) {
        handlePdfUpload(file, props.Id);
      }
      e.target.value = '';
    };

    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '6px', height: '100%' }}>
        {hasPdf ? (
          <>
            {/* View (PDF icon) */}
            <div onClick={handleViewClick} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="View Document">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
                <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
                <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
              </svg>
            </div>
            {/* Replace */}
            <div onClick={handleUploadClick} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="Replace Document">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
                <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
                <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            {/* Delete */}
            <div onClick={handleDeleteClick} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="Remove Document">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" fill="currentColor"/>
              </svg>
            </div>
          </>
        ) : (
          /* Upload icon only when no document */
          <div onClick={handleUploadClick} style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px', borderRadius: '4px' }} title="Upload Document">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
              <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
              <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
              <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
        )}
        <input type="file" id={fileInputId} accept=".pdf,application/pdf" style={{ display: 'none' }} onChange={handleFileChange} />
      </div>
    );
  };

  // Document edit template (edit mode) - compact gray icon row
  const pdfEditTemplate = (props) => {
    const fileInputId = `pdf-edit-upload-${props.Id}`;
    const hasPdf = props.PdfUrl && props.PdfUrl.length > 0;

    const handleViewPdf = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        const headers = await getAuthHeaders();
        const response = await fetch(`${API_BASE_URL}/api/upload/contract-section/${props.Id}/view`, { headers });
        const result = await response.json();
        if (response.ok && result.url) {
          window.open(result.url, '_blank');
        } else {
          showNotification(result.error || 'Failed to get document URL', 'error');
        }
      } catch (error) {
        showNotification('Failed to open document', 'error');
      }
    };

    const handleUploadClick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      document.getElementById(fileInputId)?.click();
    };

    const handleDeleteClick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      handlePdfDelete(props.Id);
    };

    const handleFileChange = (e) => {
      const file = e.target.files?.[0];
      if (file) {
        handlePdfUpload(file, props.Id);
      }
      e.target.value = '';
    };

    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', height: '100%' }}>
        {hasPdf ? (
          <>
            {/* View (PDF icon) */}
            <div onClick={handleViewPdf} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="View Document">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
                <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
                <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
              </svg>
            </div>
            {/* Replace */}
            <div onClick={handleUploadClick} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="Replace Document">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
                <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
                <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            {/* Delete */}
            <div onClick={handleDeleteClick} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px' }} title="Remove Document">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
                <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" fill="currentColor"/>
              </svg>
            </div>
          </>
        ) : (
          <div onClick={handleUploadClick} style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px', borderRadius: '4px' }} title="Upload Document">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
              <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.2"/>
              <path d="M14 2V8H20L14 2Z" fill="currentColor" opacity="0.4"/>
              <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
        )}
        <input type="file" id={fileInputId} accept=".pdf,application/pdf" style={{ display: 'none' }} onChange={handleFileChange} />
      </div>
    );
  };

  // Paragraph # template — shows red warning icon when blank
  const paragraphTemplate = (props) => {
    if (!props.ParagraphName) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }} title="Paragraph # is required — please edit this row">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="#d32f2f" style={{ flexShrink: 0 }}>
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
          </svg>
          <span style={{ color: '#d32f2f', fontSize: '12px', fontStyle: 'italic' }}>Required</span>
        </div>
      );
    }
    return <span>{props.ParagraphName}</span>;
  };

  // Paragraph # edit template — shows red flag next to input when empty
  const paragraphEditTemplate = {
    create: () => {
      const input = document.createElement('input');
      input.className = 'e-field e-input';
      return input;
    },
    read: (element) => {
      return element.value || '';
    },
    destroy: () => {},
    write: (args) => {
      const input = args.element;
      const val = args.rowData.ParagraphName || '';
      input.value = val;

      // Wrap input with icon inside the parent cell
      const parent = input.parentElement;
      if (parent) {
        parent.style.display = 'flex';
        parent.style.alignItems = 'center';
        parent.style.gap = '6px';

        const icon = document.createElement('span');
        icon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="#d32f2f" style="flex-shrink:0"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>';
        icon.style.display = val ? 'none' : 'flex';
        icon.title = 'Paragraph # is required';
        parent.insertBefore(icon, input);

        input.style.flex = '1';
        input.addEventListener('input', () => {
          icon.style.display = input.value.trim() ? 'none' : 'flex';
        });
      }
      setTimeout(() => input.focus(), 50);
    }
  };

  // Document URL template with copy icon
  const pdfUrlTemplate = (props) => {
    if (!props.PdfUrl) return null;
    const handleCopy = (e) => {
      e.stopPropagation();
      navigator.clipboard.writeText(props.PdfUrl);
      showNotification('URL copied to clipboard', 'success');
    };
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        <div onClick={handleCopy} style={{ cursor: 'pointer', padding: '2px', borderRadius: '4px', flexShrink: 0 }} title="Copy URL">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ color: '#757575' }}>
            <path d="M16 1H4C2.9 1 2 1.9 2 3V17H4V3H16V1ZM19 5H8C6.9 5 6 5.9 6 7V21C6 22.1 6.9 23 8 23H19C20.1 23 21 22.1 21 21V7C21 5.9 20.1 5 19 5ZM19 21H8V7H19V21Z" fill="currentColor"/>
          </svg>
        </div>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{props.PdfUrl}</span>
      </div>
    );
  };

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') {
      setIsEditing(true);
    }
  };

  const handleDataBound = () => {
    if (!gridRef.current) return;

    // On first load: collapse all groups, then reveal the grid and fix templates
    if (initialLoadRef.current) {
      initialLoadRef.current = false;
      if (gridRef.current.groupModule && gridRef.current.currentViewData && gridRef.current.currentViewData.length > 0) {
        gridRef.current.groupModule.collapseAll();
      }
      // Show the grid now that groups are collapsed
      if (gridRef.current.element) {
        gridRef.current.element.style.visibility = 'visible';
      }
      setTimeout(() => {
        if (gridRef.current) {
          gridRef.current.refreshColumns();
        }
      }, 100);
    }
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' || args.requestType === 'cancel' || args.requestType === 'delete') {
      setIsEditing(false);
    }
    if (args.requestType === 'save') {
      try {
        if (args.action === 'add') {
          const response = await fetch(API_URL, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              Division: args.data.Division,
              SectionName: args.data.SectionName,
              SectionDescription: args.data.SectionDescription,
              ParagraphName: args.data.ParagraphName,
              ParagraphDescription: args.data.ParagraphDescription,
              ProjectId: projectId,
              PdfUrl: args.data.PdfUrl || null,
              State: args.data.State || 'Active',
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create contract section');
          }
        } else if (args.action === 'edit') {
          const response = await fetch(`${API_URL}/${args.data.Id}`, {
            method: 'PUT',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              Division: args.data.Division,
              SectionName: args.data.SectionName,
              SectionDescription: args.data.SectionDescription,
              ParagraphName: args.data.ParagraphName,
              ParagraphDescription: args.data.ParagraphDescription,
              ProjectId: projectId,
              PdfUrl: args.data.PdfUrl,
              State: args.data.State,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update contract section');
          }
        }
        prevDataJsonRef.current = null; // Force refresh
        await fetchContractSections();
      } catch (err) {
        showNotification(err.message, 'error');
        prevDataJsonRef.current = null;
        await fetchContractSections();
      }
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
          throw new Error(err.error || 'Failed to delete contract section');
        }
      }
      showNotification('Contract section deleted successfully.', 'success');
      prevDataJsonRef.current = null;
      await fetchContractSections();
    } catch (err) {
      showNotification(err.message, 'error');
      prevDataJsonRef.current = null;
      await fetchContractSections();
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'deleteSection') {
      const selectedRecords = gridRef.current?.getSelectedRecords();
      if (!selectedRecords || selectedRecords.length === 0) {
        showNotification('Please select a contract section to delete.', 'error');
        return;
      }
      setDeleteConfirm({ show: true, records: selectedRecords });
      return;
    }
    if (args.item.id === 'expandAll') {
      if (gridRef.current.currentViewData && gridRef.current.currentViewData.length > 0) {
        gridRef.current.groupModule.expandAll();
      }
    } else if (args.item.id === 'collapseAll') {
      if (gridRef.current.currentViewData && gridRef.current.currentViewData.length > 0) {
        gridRef.current.groupModule.collapseAll();
      }
    } else if (args.item.id === 'copySection') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const selectedSection = selectedRecords[0];
        // Create a copy of the data and open in add mode for user to edit
        const copiedData = {
          Division: selectedSection.Division,
          SectionName: selectedSection.SectionName,
          SectionDescription: selectedSection.SectionDescription,
          ParagraphName: '',  // Clear so user must enter a new value
          ParagraphDescription: selectedSection.ParagraphDescription,
          ProjectId: projectId,
          ProjectNumber: selectedSection.ProjectNumber,
          PdfUrl: selectedSection.PdfUrl || null,
        };
        // Add new row with copied data in edit mode
        gridRef.current.addRecord(copiedData);
      } else {
        showNotification('Please select a contract section to copy.', 'error');
      }
    }
  };

  if (loading && contractSectionsData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading contract sections from database...</p>
        </div>
      </div>
    );
  }

  if (error && contractSectionsData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to connect to database: {error}</p>
          <button onClick={fetchContractSections} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className='control-pane'>
      <div className='control-section'>
        {notification && (
          <div className={`notification-banner ${notification.type}`}>
            <span>{notification.message}</span>
            <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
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
              backgroundColor: '#fff', borderRadius: '8px', padding: '0',
              width: '420px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
            }}>
              {notification && (
                <div className={`notification-banner ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                  <span>{notification.message}</span>
                  <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
                </div>
              )}
              <div style={{ padding: '24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="#e65100">
                  <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>
                </svg>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#333' }}>Confirm Deletion</h3>
              </div>
              <p style={{ margin: '0 0 8px 0', fontSize: '14px', color: '#555' }}>
                Are you sure you want to delete {deleteConfirm.records.length > 1 ? `${deleteConfirm.records.length} contract sections` : `"${deleteConfirm.records[0]?.SectionName} — ${deleteConfirm.records[0]?.ParagraphName}"`}?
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
          </div>
        )}

        {/* PDF Delete Confirmation Modal */}
        {pdfDeleteConfirm.show && (
          <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', zIndex: 10000
          }}>
            <div style={{
              backgroundColor: '#fff', borderRadius: '8px', padding: '0',
              width: '480px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
            }}>
              {notification && (
                <div className={`notification-banner ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                  <span>{notification.message}</span>
                  <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
                </div>
              )}
              <div style={{ padding: '24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="#d32f2f">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
                </svg>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>Remove Document</h3>
              </div>
              <p style={{ margin: '0 0 8px 0', fontSize: '14px', color: '#333' }}>
                Are you sure you want to remove this PDF document?
              </p>
              {pdfDeleteConfirm.siblings.length > 0 && (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '12px 0 8px 0' }}>
                    <div
                      className="pill-switch-track"
                      style={{ backgroundColor: removeAllParagraphs ? '#1976d2' : '#ccc' }}
                      onClick={() => setRemoveAllParagraphs(!removeAllParagraphs)}
                    >
                      <div className={`pill-switch-thumb ${removeAllParagraphs ? 'active' : ''}`} />
                    </div>
                    <span style={{ fontSize: '13px', fontWeight: 500 }}>
                      Remove from all paragraphs ({1 + pdfDeleteConfirm.siblings.length})
                    </span>
                  </div>
                  {removeAllParagraphs && (
                    <ul style={{ margin: '4px 0 8px 0', paddingLeft: '20px', fontSize: '12px', color: '#555', maxHeight: '120px', overflowY: 'auto' }}>
                      {pdfDeleteConfirm.siblings.map(s => (
                        <li key={s.Id} style={{ marginBottom: '3px' }}>
                          Paragraph <strong>{s.ParagraphName}</strong>{s.ParagraphDescription ? ` — ${s.ParagraphDescription}` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
              <p style={{ margin: '8px 0 20px 0', fontSize: '13px', color: '#d32f2f', fontWeight: 500 }}>
                This action cannot be undone.
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  className="cancel-btn"
                  onClick={() => setPdfDeleteConfirm({ show: false, recordId: null, siblings: [] })}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                  Cancel
                </button>
                <button
                  className="cancel-btn"
                  style={{ color: '#d32f2f' }}
                  onClick={() => {
                    const { recordId, siblings } = pdfDeleteConfirm;
                    setPdfDeleteConfirm({ show: false, recordId: null, siblings: [] });
                    if (removeAllParagraphs && siblings.length > 0) {
                      doDeletePdfWithSiblings(recordId, siblings.map(s => s.Id));
                    } else {
                      doDeletePdfSingle(recordId);
                    }
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="#d32f2f">
                    <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                  </svg>
                  Remove
                </button>
              </div>
              </div>
            </div>
          </div>
        )}

        {/* Upload to All Paragraphs Confirmation Modal */}
        {siblingUpload.show && (
          <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', zIndex: 10000
          }}>
            <div style={{
              backgroundColor: '#fff', borderRadius: '8px', padding: '0',
              width: '480px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
            }}
              onClick={(e) => e.stopPropagation()}
            >
              {notification && (
                <div className={`notification-banner ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                  <span>{notification.message}</span>
                  <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
                </div>
              )}
              <div style={{ padding: '24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="#1976d2">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
                </svg>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>Upload PDF</h3>
              </div>
              <p style={{ margin: '0 0 12px 0', fontSize: '14px', color: '#333' }}>
                Section <strong>"{siblingUpload.siblings[0]?.SectionName}"</strong> has{' '}
                <strong>{siblingUpload.siblings.length}</strong> other paragraph(s) without a PDF.
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '12px 0 8px 0' }}>
                <div
                  className="pill-switch-track"
                  style={{ backgroundColor: uploadAllParagraphs ? '#1976d2' : '#ccc' }}
                  onClick={() => setUploadAllParagraphs(!uploadAllParagraphs)}
                >
                  <div className={`pill-switch-thumb ${uploadAllParagraphs ? 'active' : ''}`} />
                </div>
                <span style={{ fontSize: '13px', fontWeight: 500 }}>
                  Upload to all paragraphs ({1 + siblingUpload.siblings.length})
                </span>
              </div>
              {uploadAllParagraphs && (
                <ul style={{ margin: '4px 0 8px 0', paddingLeft: '20px', fontSize: '12px', color: '#555', maxHeight: '120px', overflowY: 'auto' }}>
                  {siblingUpload.siblings.map(s => (
                    <li key={s.Id} style={{ marginBottom: '3px' }}>
                      Paragraph <strong>{s.ParagraphName}</strong>{s.ParagraphDescription ? ` — ${s.ParagraphDescription}` : ''}
                    </li>
                  ))}
                </ul>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
                <button
                  className="cancel-btn"
                  onClick={() => setSiblingUpload({ show: false, file: null, recordId: null, siblings: [] })}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                  Cancel
                </button>
                <button
                  className="save-btn"
                  onClick={() => {
                    const { file, recordId, siblings } = siblingUpload;
                    setSiblingUpload({ show: false, file: null, recordId: null, siblings: [] });
                    if (uploadAllParagraphs) {
                      doUploadWithSiblings(file, recordId, siblings.map(s => s.Id));
                    } else {
                      doUploadSingle(file, recordId);
                    }
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" opacity="0.2"/>
                    <path d="M14 2V8H20L14 2Z" opacity="0.4"/>
                    <path d="M12 11V17M12 11L9 14M12 11L15 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  Upload
                </button>
              </div>
              </div>
            </div>
          </div>
        )}

        <GridComponent 
          ref={gridRef}
          dataSource={contractSectionsData} 
          height='100%'
          style={{ visibility: 'hidden' }}
          allowSorting={true} 
          editSettings={editSettings} 
          allowFiltering={true} 
          filterSettings={filterSettings} 
          allowGrouping={true}
          groupSettings={groupSettings}
          toolbar={toolbar}
          toolbarClick={handleToolbarClick}
          actionBegin={handleActionBegin}
          actionComplete={handleActionComplete}
          dataBound={handleDataBound}
          allowResizing={true}
          allowSelection={true}
          selectionSettings={{ type: 'Single' }}
        >
          <ColumnsDirective>
            <ColumnDirective 
              field='Id' 
              headerText='ID' 
              width='70' 
              textAlign='Right' 
              isPrimaryKey={true}
              visible={false}
            />
            <ColumnDirective 
              headerText='Document' 
              width='130' 
              minWidth='100'
              textAlign='Center'
              template={pdfTemplate}
              editTemplate={pdfEditTemplate}
              allowEditing={false}
              allowFiltering={false}
              allowSorting={false}
              allowGrouping={false}
              clipMode='Disabled'
            />
            <ColumnDirective 
              field='Division' 
              headerText='Division' 
              width='250' 
              validationRules={{ required: true }}
            />
            <ColumnDirective 
              field='SectionName' 
              headerText='Section' 
              width='200' 
              validationRules={{ required: true }}
            />
            <ColumnDirective 
              field='SectionDescription' 
              headerText='Section Description' 
              width='280' 
              clipMode='EllipsisWithTooltip'
            />
            <ColumnDirective 
              field='ParagraphName' 
              headerText='Paragraph #' 
              width='120' 
              template={paragraphTemplate}
              edit={paragraphEditTemplate}
              validationRules={{ required: true }}
            />
            <ColumnDirective 
              field='ParagraphDescription' 
              headerText='Paragraph Description' 
              width='280' 
              clipMode='EllipsisWithTooltip'
              validationRules={{ required: true }}
            />
            <ColumnDirective 
              field='ProjectNumber' 
              headerText='Project' 
              width='150' 
              allowEditing={false}
            />
            <ColumnDirective 
              field='State' 
              headerText='State' 
              width='110' 
              editType='dropdownedit'
              edit={statusEdit}
              defaultValue='Active'
              allowGrouping={false}
            />
            <ColumnDirective 
              field='PdfUrl'
              headerText='Document URL' 
              width='200' 
              allowGrouping={false}
              template={pdfUrlTemplate}
            />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection, Group]}/>
        </GridComponent>
      </div>
    </div>
  );
}

export default ContractSections;
