import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection, Group, DetailRow } from '@syncfusion/ej2-react-grids';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import { RichTextEditorComponent, Inject as RTEInject, HtmlEditor, Toolbar as RTEToolbar, Link as RTELink, QuickToolbar as RTEQuickToolbar } from '@syncfusion/ej2-react-richtexteditor';
import { PdfDocument, PdfStandardFont, PdfFontFamily, PdfFontStyle, PdfSolidBrush, PdfColor, PdfStringFormat, PdfTextAlignment, PdfPen } from '@syncfusion/ej2-pdf-export';
import { PDFDocument as PDFLib, rgb, StandardFonts } from 'pdf-lib';
import './Submittals.css';
import API_BASE_URL from '../config/api';
import { getAuthHeaders, getAuthHeadersMultipart } from '../utils/auth';
import { sanitizeHtml } from '../utils/sanitize';
import { toWeekdayISO } from '../utils/dateUtils';

const SUBMITTALS_API = `${API_BASE_URL}/api/submittals`;
const SUBMITTAL_TYPES_API = `${API_BASE_URL}/api/submittal-types`;
const CONTRACT_SECTIONS_API = `${API_BASE_URL}/api/contract-sections`;
const SUBMITTAL_STATUSES_API = `${API_BASE_URL}/api/submittal-workflow-status`;
const RETURN_STATUSES_API = `${API_BASE_URL}/api/submittal-statuses`;
const SUBMITTAL_DOCUMENTS_API = `${API_BASE_URL}/api/submittal-documents`;
const SUBMITTAL_ATTACHMENTS_API = `${API_BASE_URL}/api/upload/submittal-attachment`;
const FUNCTIONS_API = `${API_BASE_URL}/api/functions`;

const PRIORITY_OPTIONS = ['Low', 'Medium', 'High', 'Critical'];
const REVIEW_INTENT_OPTIONS = ['For Information', 'For Approval'];

const DOC_ICON_OPTIONS = [
  { value: 'check', label: 'Check', iconClass: 'e-circle-check' },
  { value: 'warning', label: 'Warning', iconClass: 'e-warning' },
  { value: 'error', label: 'Error', iconClass: 'e-circle-close' },
  { value: 'in-progress', label: 'In Progress', iconClass: 'e-clock' },
];

const SUBMITTAL_ICON_OPTIONS = [
  { value: 'check', label: 'Check', iconClass: 'e-circle-check' },
  { value: 'warning', label: 'Warning', iconClass: 'e-warning' },
  { value: 'error', label: 'Error', iconClass: 'e-circle-close' },
  { value: 'clock', label: 'Clock', iconClass: 'e-clock' },
];

// Rich text preview box with expand button
function RichTextPreview({ value, label, onExpand }) {
  const isEmpty = !value || value.replace(/<[^>]*>/g, '').trim() === '';
  return (
    <div className="submittal-rte-preview-wrapper">
      <div className="submittal-rte-preview-box">
        {isEmpty ? (
          <span className="submittal-rte-preview-empty">No content. Click Expand to edit.</span>
        ) : (
          <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(value) }} />
        )}
      </div>
      <button onClick={onExpand} className="submittal-rte-preview-expand-btn" title={`Open full editor for ${label}`}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
          <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>
        </svg>
        Expand Editor
      </button>
    </div>
  );
}

// Full-screen modal rich text editor using Syncfusion RichTextEditorComponent
function SubmittalRichTextEditorModal({ isOpen, label, value, onChange, onClose }) {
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
    <div className="submittal-rte-modal-overlay" onClick={handleDone}>
      <div className={`submittal-rte-modal${maximized ? ' submittal-rte-modal-maximized' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="submittal-rte-modal-header">
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: '#333' }}>{label}</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <button
              onClick={() => setMaximized(prev => !prev)}
              className="submittal-rte-modal-header-btn"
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
            <button onClick={handleDone} className="submittal-rte-modal-header-btn submittal-rte-modal-close-btn">&times;</button>
          </div>
        </div>
        <div className="submittal-rte-modal-body">
          <RichTextEditorComponent
            ref={rteRef}
            value={value || ''}
            toolbarSettings={toolbarSettings}
            height="100%"
          >
            <RTEInject services={[HtmlEditor, RTEToolbar, RTELink, RTEQuickToolbar]} />
          </RichTextEditorComponent>
        </div>
        <div className="submittal-rte-modal-footer">
          <button onClick={handleDone} className="submittal-rte-done-btn">Done</button>
        </div>
      </div>
    </div>
  );
}

// Child component that fetches and displays documents for a submittal
function SubmittalDocumentsDetail({ submittalItemId }) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function fetchDocuments() {
      try {
        setLoading(true);
        const headers = await getAuthHeaders();
        const response = await fetch(`${SUBMITTAL_DOCUMENTS_API}/by-submittal/${submittalItemId}`, { headers });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        const data = await response.json();
        if (!cancelled) {
          setDocuments(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    fetchDocuments();
    return () => { cancelled = true; };
  }, [submittalItemId]);

  // PDF icon template - opens the release document
  const pdfIconTemplate = (props) => {
    if (!props.ReleaseDocLink) return null;
    const handleClick = async (e) => {
      e.stopPropagation();
      try {
        const headers = await getAuthHeaders();
        const response = await fetch(`${API_BASE_URL}/api/upload/document/${props.DocumentId}/view`, { headers });
        const result = await response.json();
        if (response.ok && result.url) window.open(result.url, '_blank');
      } catch (err) {
        // Error handled silently
      }
    };
    return (
      <div onClick={handleClick} style={{ cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }} title="View Release PDF">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ color: '#666' }}>
          <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
          <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
          <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
        </svg>
      </div>
    );
  };

  // Document status template - icon when available, fallback to circle
  const docStatusTemplate = (props) => {
    const statusName = props.DocumentStatus;
    if (!statusName) return null;
    const color = props.DocumentStatusColor || '#9E9E9E';
    const iconOpt = props.DocumentStatusIcon ? DOC_ICON_OPTIONS.find(o => o.value === props.DocumentStatusIcon) : null;
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {iconOpt ? (
          <span
            className={`e-icons ${iconOpt.iconClass}`}
            style={{ fontSize: '18px', color, textShadow: '0 0 1px rgba(0,0,0,0.4)', WebkitTextStroke: '0.5px rgba(0,0,0,0.25)', lineHeight: 1 }}
            title={`Status: ${statusName}`}
          />
        ) : (
          <div
            title={`Status: ${statusName}`}
            style={{
              width: '13px',
              height: '13px',
              borderRadius: '50%',
              backgroundColor: color,
              border: '2px solid rgba(0,0,0,0.15)',
              flexShrink: 0,
              boxSizing: 'border-box'
            }}
          />
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <div style={{ padding: '16px 24px', color: '#666', fontSize: '13px' }}>
        Loading documents...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: '16px 24px', color: '#d32f2f', fontSize: '13px' }}>
        Failed to load documents: {error}
      </div>
    );
  }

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
          Assigned Documents ({documents.length})
        </span>
      </div>
      {documents.length > 0 ? (
        <GridComponent
          dataSource={documents}
          height='auto'
          allowSorting={true}
          allowResizing={true}
        >
          <ColumnsDirective>
            <ColumnDirective field='DocumentId' headerText='ID' width='60' textAlign='Right' isPrimaryKey={true} visible={false} />
            <ColumnDirective field='ReleaseDocLink' headerText='' width='40' minWidth='40' template={pdfIconTemplate} allowFiltering={false} allowSorting={false} textAlign='Center' />
            <ColumnDirective field='DocumentStatus' headerText='Status' width='50' minWidth='50' template={docStatusTemplate} allowFiltering={false} textAlign='Center' />
            <ColumnDirective field='Group' headerText='Group' width='100' minWidth='100' />
            <ColumnDirective field='DocTypeId' headerText='Document Type' width='140' minWidth='140' />
            <ColumnDirective field='DocNumber' headerText='Document Number' width='150' minWidth='150' />
            <ColumnDirective field='DocTitle' headerText='Document Title' width='250' minWidth='250' clipMode='EllipsisWithTooltip' />
            <ColumnDirective field='RevInternal' headerText='Revision' width='80' minWidth='80' />
            <ColumnDirective field='DateReleased' headerText='Date Released' width='130' minWidth='130' type='date' format='yMd' textAlign='Right' />
            <ColumnDirective field='DateRevised' headerText='Date Revised' width='130' minWidth='130' type='date' format='yMd' textAlign='Right' />
            <ColumnDirective field='ReleasedBy' headerText='Released By' width='120' minWidth='120' />
            <ColumnDirective field='RevisedBy' headerText='Revised By' width='120' minWidth='120' />
            <ColumnDirective field='PlannedHours' headerText='Planned Hours' width='120' minWidth='120' textAlign='Right' format='N2' />
            <ColumnDirective field='BaselineStartDate' headerText='Baseline Start' width='130' minWidth='130' type='date' format='yMd' textAlign='Right' />
            <ColumnDirective field='BaselineFinishDate' headerText='Baseline Finish' width='130' minWidth='130' type='date' format='yMd' textAlign='Right' />
            <ColumnDirective field='ActualStartDate' headerText='Replanned Start' width='120' minWidth='120' type='date' format='yMd' textAlign='Right' />
            <ColumnDirective field='ActualFinishDate' headerText='Replanned Finish' width='120' minWidth='120' type='date' format='yMd' textAlign='Right' />
          </ColumnsDirective>
          <Inject services={[Sort, Resize]} />
        </GridComponent>
      ) : (
        <div style={{
          padding: '20px', textAlign: 'center',
          color: '#999', fontSize: '13px', fontStyle: 'italic',
          backgroundColor: '#fafafa', borderRadius: '4px'
        }}>
          No documents assigned to this submittal.
        </div>
      )}
    </div>
  );
}

// Documents section for modal - shows all docs and categorizes them for revisions
function SubmittalDocumentsSection({ submittalItemId, revision }) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function fetchDocuments() {
      try {
        setLoading(true);
        // Include removed documents so we can show them in the "Deleted" section
        const headers = await getAuthHeaders();
        const response = await fetch(`${SUBMITTAL_DOCUMENTS_API}/by-submittal/${submittalItemId}?includeRemoved=true`, { headers });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!cancelled) setDocuments(data);
      } catch (err) {
        // Error handled silently
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (submittalItemId) fetchDocuments();
    return () => { cancelled = true; };
  }, [submittalItemId]);

  if (loading) {
    return <div style={{ padding: '12px', color: '#666', fontSize: '13px' }}>Loading documents...</div>;
  }

  const isRevision = revision > 0;
  
  // Categorize documents:
  // - All active docs (not removed) go in main list
  // - New docs: added in this revision (not carried forward, not revised, not removed)
  // - Revised docs: document was updated/revised in this revision
  // - Deleted docs: documents marked as removed (IsRemoved = true)
  const allDocs = documents.filter(d => !d.IsRemoved);
  const newDocs = isRevision ? documents.filter(d => !d.CarriedForward && !d.IsRevised && !d.IsRemoved) : [];
  const revisedDocs = isRevision ? documents.filter(d => d.IsRevised && !d.IsRemoved) : [];
  const deletedDocs = isRevision ? documents.filter(d => d.IsRemoved) : [];

  const renderDocList = (docs, title, emptyMessage) => (
    <div style={{ marginBottom: '16px' }}>
      <div style={{ fontSize: '12px', fontWeight: 600, color: '#555', marginBottom: '8px', textTransform: 'uppercase' }}>{title}</div>
      {docs.length > 0 ? (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
          <thead>
            <tr style={{ backgroundColor: '#f5f5f5', borderBottom: '1px solid #e0e0e0' }}>
              <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600 }}>Doc Number</th>
              <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600 }}>Title</th>
              <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600 }}>Group</th>
              <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600 }}>Rev</th>
            </tr>
          </thead>
          <tbody>
            {docs.map(doc => {
              const isRemoved = doc.IsRemoved;
              const rowStyle = {
                borderBottom: '1px solid #eee',
                textDecoration: isRemoved ? 'line-through' : 'none',
                color: isRemoved ? '#999' : 'inherit'
              };
              return (
                <tr key={doc.DocumentId} style={rowStyle}>
                  <td style={{ padding: '8px 10px' }}>{doc.DocNumber}</td>
                  <td style={{ padding: '8px 10px' }}>{doc.DocTitle}</td>
                  <td style={{ padding: '8px 10px' }}>{doc.Group}</td>
                  <td style={{ padding: '8px 10px' }}>{doc.RevInternal}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div style={{ padding: '10px', color: '#999', fontSize: '13px', fontStyle: 'italic', backgroundColor: '#fafafa', borderRadius: '4px' }}>
          {emptyMessage}
        </div>
      )}
    </div>
  );

  return (
    <div>
      {renderDocList(allDocs, 'Documents in Submittal', 'No documents assigned to this submittal.')}
      {isRevision && (
        <>
          {renderDocList(newDocs, 'New Documents (this revision)', 'No new documents in this revision.')}
          {renderDocList(revisedDocs, 'Revised Documents (this revision)', 'No revised documents in this revision.')}
          {renderDocList(deletedDocs, 'Deleted Documents (this revision)', 'No deleted documents in this revision.')}
        </>
      )}
    </div>
  );
}

function Submittals({ projectId, initialSubmittalId, onSubmittalOpened }) {
  const gridRef = useRef(null);
  const scrollPositionRef = useRef(null);
  const initialLoadRef = useRef(true);
  const prevDataJsonRef = useRef(null);
  const collapsedGroupsRef = useRef([]);
  // No longer needed - using permanentSubmittalIdRef instead
  const [itemsData, setItemsData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [showObsolete, setShowObsolete] = useState(false);

  const submittalTypesRef = useRef([]);
  const contractSectionsRef = useRef([]);
  const contractSectionsDataRef = useRef([]);
  const submittalStatusesRef = useRef([]);
  const returnStatusesRef = useRef([]);
  const functionsRef = useRef([]);

  // Submittal Detail Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMaximized, setModalMaximized] = useState(false);
  const [selectedSubmittal, setSelectedSubmittal] = useState(null);
  const [editedSubmittal, setEditedSubmittal] = useState(null);
  const [activeTab, setActiveTab] = useState('submittal');
  const [saving, setSaving] = useState(false);
  const [autoTransmittalNumber, setAutoTransmittalNumber] = useState(true);
  const [editorPanel, setEditorPanel] = useState({ open: false, field: null, label: '' });
  const [selectedAttachment, setSelectedAttachment] = useState(null);
  
  // Print modal state
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printSubmittalData, setPrintSubmittalData] = useState(null);
  const [printSelectedAttachments, setPrintSelectedAttachments] = useState([]);
  const [printOrderedAttachments, setPrintOrderedAttachments] = useState([]);
  const [printGenerating, setPrintGenerating] = useState(false);

  // Revise options modal state
  const [reviseModalOpen, setReviseModalOpen] = useState(false);
  const [reviseOptions, setReviseOptions] = useState({
    copyRemarks: false,
    copyVariance: true,
    copyVarianceRemarks: true,
    copyReviewIntent: true,
  });

  // Cancel revision modal state
  const [cancelRevisionModalOpen, setCancelRevisionModalOpen] = useState(false);
  const [cancelRevisionInfo, setCancelRevisionInfo] = useState(null);

  // Identical submittal confirmation modal state
  const [identicalConfirmModalOpen, setIdenticalConfirmModalOpen] = useState(false);
  const [identicalConfirmInfo, setIdenticalConfirmInfo] = useState(null); // { message, action: 'release' | 'transmit' }

  // Copy submittal modal state
  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [copySource, setCopySource] = useState(null);
  const [copyFields, setCopyFields] = useState({
    ItemNumber: '',
    SubmittalType: '',
    ContractSection: '',
    ParagraphName: '',
    ParagraphDescription: '',
    Description: '',
    Priority: 'Medium',
    keepReviewIntent: true,
    keepVariance: false,
    autoTransmittalNumber: true,
  });

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  // Save current grid visual state (scroll position + collapsed groups)
  const saveGridState = useCallback(() => {
    if (!gridRef.current) return;
    // Save scroll position
    const content = gridRef.current.getContent();
    if (content) {
      scrollPositionRef.current = content.scrollTop;
    }
    // Save collapsed group captions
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

  const fetchItems = useCallback(async () => {
    try {
      setError(null);
      const url = `${SUBMITTALS_API}?projectId=${projectId || 1}${showObsolete ? '&showObsolete=true' : ''}`;
      const response = await fetch(url, {
        headers: await getAuthHeaders(),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      const newJson = JSON.stringify(data);

      // Skip re-render if data hasn't changed (preserves all grid state)
      if (prevDataJsonRef.current === newJson) {
        setLoading(false);
        return;
      }

      // Data changed — save grid state before updating
      saveGridState();
      prevDataJsonRef.current = newJson;
      setItemsData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [projectId, showObsolete, saveGridState]);

  const fetchSubmittalTypes = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${SUBMITTAL_TYPES_API}?projectId=${projectId || 1}`, { headers });
      if (response.ok) {
        const data = await response.json();
        // Store full objects for modal, but also keep string array for grid
        submittalTypesRef.current = data;
      }
    } catch (err) {
      // Error handled silently
    }
  }, [projectId]);

  const fetchContractSections = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(CONTRACT_SECTIONS_API, { headers });
      if (response.ok) {
        const data = await response.json();
        const filtered = data.filter(cs => cs.ProjectId === (projectId || 1));
        contractSectionsDataRef.current = filtered;
        contractSectionsRef.current = filtered.map(cs => cs.SectionName);
      }
    } catch (err) {
      // Error handled silently
    }
  }, [projectId]);

  const fetchSubmittalStatuses = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(SUBMITTAL_STATUSES_API, { headers });
      if (response.ok) {
        const data = await response.json();
        submittalStatusesRef.current = data;
      }
    } catch (err) {
      // Error handled silently
    }
  }, []);

  const fetchReturnStatuses = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${RETURN_STATUSES_API}?projectId=${projectId || 1}`, { headers });
      if (response.ok) {
        const data = await response.json();
        returnStatusesRef.current = data;
      }
    } catch (err) {
      // Error handled silently
    }
  }, [projectId]);

  const fetchFunctions = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${FUNCTIONS_API}?projectId=${projectId || 1}`, { headers });
      if (response.ok) {
        const data = await response.json();
        functionsRef.current = data;
      }
    } catch (err) {
      // Error handled silently
    }
  }, [projectId]);

  useEffect(() => {
    fetchItems();
    fetchSubmittalTypes();
    fetchContractSections();
    fetchSubmittalStatuses();
    fetchReturnStatuses();
    fetchFunctions();
  }, [fetchItems, fetchSubmittalTypes, fetchContractSections, fetchSubmittalStatuses, fetchReturnStatuses, fetchFunctions]);

  // Track if we're in "navigation mode" (opened from Documents grid via URL parameter)
  // Only set to true if there's actually a submittalId URL parameter present
  const navigationModeRef = useRef(false);
  const targetSubmittalIdRef = useRef(null);
  const expandedSubmittalIdRef = useRef(null);

  // Auto-refresh every 30 seconds (pauses during editing, PDF generation, and disabled when in navigation mode)
  useEffect(() => {
    const interval = setInterval(() => {
      // Don't auto-refresh when in navigation mode (opened via URL parameter)
      if (!isEditing && !navigationModeRef.current && !printGenerating) {
        fetchItems();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchItems, isEditing, printGenerating]);

  // Function to expand the target submittal - only called when navigating from Documents
  const expandTargetSubmittal = useCallback(() => {
    const targetId = targetSubmittalIdRef.current;
    if (!targetId || !gridRef.current || !navigationModeRef.current) return;
    
    // Expand all groups first
    if (gridRef.current.groupModule && gridRef.current.currentViewData && gridRef.current.currentViewData.length > 0) {
      gridRef.current.groupModule.expandAll();
    }
    
    // Wait for groups to expand, then find and expand the detail row
    setTimeout(() => {
      if (!gridRef.current) return;
      
      const rows = gridRef.current.getRows();
      let targetRowIndex = -1;
      let targetRow = null;
      
      for (let i = 0; i < rows.length; i++) {
        const rowData = gridRef.current.getRowInfo(rows[i])?.rowData;
        if (rowData && rowData.Id === targetId) {
          targetRowIndex = gridRef.current.getRowInfo(rows[i]).rowIndex;
          targetRow = rows[i];
          break;
        }
      }
      
      if (targetRowIndex >= 0 && targetRow) {
        gridRef.current.selectRow(targetRowIndex);
        
        if (gridRef.current.detailRowModule) {
          gridRef.current.detailRowModule.expand(targetRowIndex);
        }
        
        // Scroll into view
        setTimeout(() => {
          if (targetRow) {
            targetRow.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 300);
      }
    }, 400);
  }, []);
  
  useEffect(() => {
    if (initialSubmittalId) {
      expandedSubmittalIdRef.current = null;
    }
  }, [initialSubmittalId]);

  // Initial expansion when data loads - ONLY when initialSubmittalId is passed (from URL param)
  useEffect(() => {
    if (!initialSubmittalId || initialSubmittalId <= 0) return;
    if (!gridRef.current || itemsData.length === 0) return;
    
    if (expandedSubmittalIdRef.current === initialSubmittalId) return;
    expandedSubmittalIdRef.current = initialSubmittalId;
    
    navigationModeRef.current = true;
    targetSubmittalIdRef.current = initialSubmittalId;
    
    // Open the submittal detail modal (e.g. when opened from Documents grid link in new tab)
    const fullSubmittal = itemsData.find(s => s.Id === initialSubmittalId);
    if (fullSubmittal) {
      setSelectedSubmittal(fullSubmittal);
      setEditedSubmittal({ ...fullSubmittal, Attachments: [] });
      setActiveTab('submittal');
      setModalOpen(true);
      fetchSubmittalAttachments(fullSubmittal.Id);
    }
    if (onSubmittalOpened) onSubmittalOpened();
    
    setTimeout(() => {
      expandTargetSubmittal();
      
      setTimeout(() => {
        if (!gridRef.current) return;
        const rows = gridRef.current.getRows();
        for (let i = 0; i < rows.length; i++) {
          const rowData = gridRef.current.getRowInfo(rows[i])?.rowData;
          if (rowData && rowData.Id === initialSubmittalId) {
            const targetRow = rows[i];
            targetRow.style.backgroundColor = '#e3f2fd';
            setTimeout(() => {
              if (targetRow) targetRow.style.backgroundColor = '';
            }, 3000);
            break;
          }
        }
      }, 800);
    }, 300);
  }, [initialSubmittalId, itemsData, expandTargetSubmittal, onSubmittalOpened]);

  const submittalTypeEdit = {
    create: () => document.createElement('input'),
    read: (el) => el?.ej2_instances?.[0]?.value || '',
    destroy: (el) => el?.ej2_instances?.[0]?.destroy(),
    write: (args) => {
      const typeStrings = submittalTypesRef.current.map(t => t.SubmittalType);
      new DropDownList({
        dataSource: typeStrings,
        value: args.rowData[args.column.field] || typeStrings[0] || '',
        placeholder: 'Select Submittal Type',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  };

  const functionIdEdit = {
    create: () => document.createElement('input'),
    read: (el) => {
      const val = el?.ej2_instances?.[0]?.value;
      return val != null ? parseInt(val, 10) : null;
    },
    destroy: (el) => el?.ej2_instances?.[0]?.destroy(),
    write: (args) => {
      const activeFunctions = functionsRef.current.filter(f => f.Status === 'Active');
      new DropDownList({
        dataSource: activeFunctions,
        fields: { text: 'FunctionName', value: 'Id' },
        value: args.rowData[args.column.field] || null,
        placeholder: 'Select Function',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  };

  const functionNameAccessor = (field, data) => {
    if (!data.FunctionId) return '';
    if (data.FunctionName) return data.FunctionName;
    const fn = functionsRef.current.find(f => f.Id === data.FunctionId);
    return fn ? fn.FunctionName : '';
  };

  // Combined Status template - shows both Submittal Status and Return Status circles
  const combinedStatusTemplate = (props) => {
    const submittalStatusName = props.SubmittalStatus;
    
    const submittalStatusObj = submittalStatusesRef.current.find(s => s.StatusName === submittalStatusName);
    const submittalColor = submittalStatusObj?.Color || '#9E9E9E';
    
    // Use ReturnStatusId for lookup (more reliable than name matching)
    // Falls back to name if ID not available, handles array edge case
    const returnStatusName = Array.isArray(props.ReturnStatus) ? props.ReturnStatus[0] : props.ReturnStatus;
    let returnStatusObj = null;
    if (props.ReturnStatusId) {
      returnStatusObj = returnStatusesRef.current.find(s => s.Id === props.ReturnStatusId);
    }
    if (!returnStatusObj && returnStatusName) {
      returnStatusObj = returnStatusesRef.current.find(s => s.StatusName === returnStatusName);
    }
    const returnColor = returnStatusObj?.Color || '#9E9E9E';
    
    const hasDoc = props.ReturnStatusDocLink && props.ReturnStatusDocLink.length > 0;

    const handleDocClick = async (e) => {
      e.stopPropagation();
      try {
        const headers = await getAuthHeaders();
        const response = await fetch(`${API_BASE_URL}/api/upload/submittal-item/${props.Id}/view`, { headers });
        const result = await response.json();
        if (response.ok && result.url) {
          window.open(result.url, '_blank');
        }
      } catch (err) {
        // Error handled silently
      }
    };

    const submittalIconOpt = submittalStatusObj?.Icon ? SUBMITTAL_ICON_OPTIONS.find(o => o.value === submittalStatusObj.Icon) : null;
    const returnIconOpt = returnStatusObj?.Icon ? SUBMITTAL_ICON_OPTIONS.find(o => o.value === returnStatusObj.Icon) : null;

    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
        {/* Submittal Status */}
        {submittalIconOpt ? (
          <span
            className={`e-icons ${submittalIconOpt.iconClass}`}
            style={{ fontSize: '18px', color: submittalColor, textShadow: '0 0 1px rgba(0,0,0,0.4)', WebkitTextStroke: '0.5px rgba(0,0,0,0.25)', lineHeight: 1, flexShrink: 0, cursor: 'default' }}
            title={`Submittal: ${submittalStatusName || 'N/A'}`}
          />
        ) : (
          <div 
            title={`Submittal: ${submittalStatusName || 'N/A'}`}
            style={{ 
              width: '13px', 
              height: '13px', 
              borderRadius: '50%',
              backgroundColor: submittalColor,
              border: '2px solid rgba(0,0,0,0.15)',
              flexShrink: 0,
              boxSizing: 'border-box',
              cursor: 'default'
            }} 
          />
        )}
        {/* Return Status */}
        {returnIconOpt ? (
          <span
            className={`e-icons ${returnIconOpt.iconClass}`}
            style={{ fontSize: '18px', color: returnColor, textShadow: '0 0 1px rgba(0,0,0,0.4)', WebkitTextStroke: '0.5px rgba(0,0,0,0.25)', lineHeight: 1, flexShrink: 0, cursor: 'default' }}
            title={`Return: ${returnStatusName || 'N/A'}`}
          />
        ) : (
          <div 
            title={`Return: ${returnStatusName || 'N/A'}`}
            style={{ 
              width: '13px', 
              height: '13px', 
              borderRadius: '50%',
              backgroundColor: returnColor,
              border: '2px solid rgba(0,0,0,0.15)',
              flexShrink: 0,
              boxSizing: 'border-box',
              cursor: 'default'
            }} 
          />
        )}
        {/* PDF icon if return doc exists */}
        {hasDoc && (
          <div onClick={handleDocClick} style={{ cursor: 'pointer', flexShrink: 0 }} title="View Return Document">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ color: '#666' }}>
              <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
              <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
              <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
            </svg>
          </div>
        )}
      </div>
    );
  };

  // Track selected section and paragraph dropdown instance
  const selectedSectionRef = useRef('');
  const paragraphDropdownRef = useRef(null);

  const contractSectionEdit = {
    create: () => document.createElement('input'),
    read: (el) => el?.ej2_instances?.[0]?.value || '',
    destroy: (el) => el?.ej2_instances?.[0]?.destroy(),
    write: (args) => {
      const uniqueSections = [...new Set(contractSectionsDataRef.current.map(cs => cs.SectionName))];
      new DropDownList({
        dataSource: uniqueSections,
        value: args.rowData[args.column.field] || '',
        placeholder: 'Select Contract Section',
        floatLabelType: 'Never',
        change: (e) => {
          selectedSectionRef.current = e.value;
          const selected = contractSectionsDataRef.current.find(cs => cs.SectionName === e.value);
          
          // Auto-fill Description
          if (selected) {
            const form = gridRef.current?.element?.querySelector('.e-gridform');
            if (form) {
              const descInput = form.querySelector('[name="Description"]') || form.querySelector('input[id*="Description"]');
              if (descInput) {
                descInput.value = selected.SectionDescription || '';
                descInput.dispatchEvent(new Event('input', { bubbles: true }));
              }
            }
          }

          // Update paragraph dropdown directly via stored ref
          if (paragraphDropdownRef.current) {
            const paragraphs = contractSectionsDataRef.current
              .filter(cs => cs.SectionName === e.value)
              .map(cs => cs.ParagraphName)
              .filter(Boolean);
            const uniqueParagraphs = [...new Set(paragraphs)];
            paragraphDropdownRef.current.dataSource = uniqueParagraphs;
            paragraphDropdownRef.current.value = uniqueParagraphs[0] || '';
            paragraphDropdownRef.current.dataBind();

            // Auto-fill ParagraphDescription for the first paragraph
            const firstMatch = contractSectionsDataRef.current.find(
              cs => cs.SectionName === e.value && cs.ParagraphName === uniqueParagraphs[0]
            );
            if (firstMatch) {
              const form = gridRef.current?.element?.querySelector('.e-gridform');
              if (form) {
                const paraDescInput = form.querySelector('[name="ParagraphDescription"]') || form.querySelector('input[id*="ParagraphDescription"]');
                if (paraDescInput) {
                  paraDescInput.value = firstMatch.ParagraphDescription || '';
                  paraDescInput.dispatchEvent(new Event('input', { bubbles: true }));
                }
              }
            }
          }
        }
      }).appendTo(args.element);
    }
  };

  const paragraphEdit = {
    create: () => document.createElement('input'),
    read: (el) => el?.ej2_instances?.[0]?.value || '',
    destroy: (el) => {
      if (el?.ej2_instances?.[0]) {
        el.ej2_instances[0].destroy();
      }
      paragraphDropdownRef.current = null;
    },
    write: (args) => {
      const currentSection = selectedSectionRef.current || args.rowData.ContractSection || '';
      const paragraphs = contractSectionsDataRef.current
        .filter(cs => cs.SectionName === currentSection)
        .map(cs => cs.ParagraphName)
        .filter(Boolean);
      const uniqueParagraphs = [...new Set(paragraphs)];

      const ddl = new DropDownList({
        dataSource: uniqueParagraphs,
        value: args.rowData[args.column.field] || uniqueParagraphs[0] || '',
        placeholder: 'Select Paragraph',
        floatLabelType: 'Never',
        change: (e) => {
          const currentSec = selectedSectionRef.current || args.rowData.ContractSection || '';
          const match = contractSectionsDataRef.current.find(
            cs => cs.SectionName === currentSec && cs.ParagraphName === e.value
          );
          if (match) {
            const form = gridRef.current?.element?.querySelector('.e-gridform');
            if (form) {
              const paraDescInput = form.querySelector('[name="ParagraphDescription"]') || form.querySelector('input[id*="ParagraphDescription"]');
              if (paraDescInput) {
                paraDescInput.value = match.ParagraphDescription || '';
                paraDescInput.dispatchEvent(new Event('input', { bubbles: true }));
              }
            }
          }
        }
      });
      ddl.appendTo(args.element);
      paragraphDropdownRef.current = ddl;
    }
  };

  const filterSettings = { type: 'Excel' };
  const groupCaptionTemplate = (props) => {
    let displayKey = props.key;
    if (props.field === 'FunctionId') {
      if (props.items && props.items.length > 0 && props.items[0].FunctionName) {
        displayKey = props.items[0].FunctionName;
      } else {
        const fn = functionsRef.current.find(f => f.Id === Number(props.key));
        displayKey = fn ? fn.FunctionName : '';
      }
      if (!displayKey) displayKey = '(Unassigned)';
    }
    return <span>{props.headerText}: {displayKey} - {props.count} Item{props.count !== 1 ? 's' : ''}</span>;
  };
  const groupSettings = {
    columns: ['ContractSection', 'SubmittalType'],
    showDropArea: true,
    showGroupedColumn: true,
    captionTemplate: groupCaptionTemplate
  };
  const toolbar = [
    'Add',
    { text: 'Copy', tooltipText: 'Copy Selected Item', id: 'copyItem', prefixIcon: 'e-copy' },
    { text: 'Expand All', tooltipText: 'Expand All Groups', id: 'expandAll', prefixIcon: 'e-expand' },
    { text: 'Collapse All', tooltipText: 'Collapse All Groups', id: 'collapseAll', prefixIcon: 'e-collapse-2' }
  ];
  const editSettings = { allowEditing: false, allowAdding: true, allowDeleting: false };

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' && args.rowData) {
      selectedSectionRef.current = args.rowData.ContractSection || '';
      setIsEditing(true);
    }
    if (args.requestType === 'add') {
      selectedSectionRef.current = '';
      args.rowData.SubmittalStatus = 'Pending';
      args.rowData.SubmittalRevision = 0;
      setIsEditing(true);
    }
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' || args.requestType === 'cancel' || args.requestType === 'delete') {
      setIsEditing(false);
    }
    if (args.requestType === 'save') {
      try {
        if (args.action === 'add') {
          const response = await fetch(SUBMITTALS_API, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ProjectId: projectId || 1,
              SubmittalNumber: args.data.SubmittalNumber,
              SubmittalType: args.data.SubmittalType,
              ItemNumber: args.data.ItemNumber,
              SubmittalRevision: args.data.SubmittalRevision || 0,
              SubmittalStatusId: args.data.SubmittalStatusId || null,
              Description: args.data.Description,
              ContractSection: args.data.ContractSection,
              ParagraphName: args.data.ParagraphName,
              ParagraphDescription: args.data.ParagraphDescription,
              Priority: args.data.Priority,
              BaselineRequiredDate: toWeekdayISO(args.data.BaselineRequiredDate) ?? args.data.BaselineRequiredDate,
              ActualRequiredDate: toWeekdayISO(args.data.ActualRequiredDate) ?? args.data.ActualRequiredDate,
              SubmittedDate: args.data.SubmittedDate,
              ReviewDueDate: args.data.ReviewDueDate,
              Predecessor: args.data.Predecessor,
              Lag: args.data.Lag,
              Remarks: args.data.Remarks,
              FunctionId: args.data.FunctionId || null,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create submittal');
          }
        } else if (args.action === 'edit') {
          const response = await fetch(`${SUBMITTALS_API}/${args.data.Id}`, {
            method: 'PUT',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ProjectId: projectId || 1,
              SubmittalNumber: args.data.SubmittalNumber,
              SubmittalType: args.data.SubmittalType,
              ItemNumber: args.data.ItemNumber,
              SubmittalRevision: args.data.SubmittalRevision,
              SubmittalStatusId: args.data.SubmittalStatusId,
              Description: args.data.Description,
              ContractSection: args.data.ContractSection,
              ParagraphName: args.data.ParagraphName,
              ParagraphDescription: args.data.ParagraphDescription,
              Priority: args.data.Priority,
              BaselineRequiredDate: toWeekdayISO(args.data.BaselineRequiredDate) ?? args.data.BaselineRequiredDate,
              ActualRequiredDate: toWeekdayISO(args.data.ActualRequiredDate) ?? args.data.ActualRequiredDate,
              SubmittedDate: args.data.SubmittedDate,
              ReviewDueDate: args.data.ReviewDueDate,
              Predecessor: args.data.Predecessor,
              Lag: args.data.Lag,
              Remarks: args.data.Remarks,
              FunctionId: args.data.FunctionId || null,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update submittal');
          }
        }
        await fetchItems();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchItems();
      }
    } else if (args.requestType === 'delete') {
      try {
        const deletedRecords = args.data;
        for (const record of deletedRecords) {
          const response = await fetch(`${SUBMITTALS_API}/${record.Id}`, {
            method: 'DELETE',
            headers: await getAuthHeaders(),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to delete submittal');
          }
        }
        await fetchItems();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchItems();
      }
    }
  };

  const handleToolbarClick = async (args) => {
    // Intercept Add button to open modal instead of inline grid editing
    if (args.item.id && args.item.id.endsWith('_add')) {
      args.cancel = true; // Cancel default grid add behavior
      openNewSubmittalModal();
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
    } else if (args.item.id === 'copyItem') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const selected = selectedRecords[0];
        setCopySource(selected);
        setCopyFields({
          ItemNumber: '',
          SubmittalType: selected.SubmittalType || '',
          ContractSection: selected.ContractSection || '',
          ParagraphName: selected.ParagraphName || '',
          ParagraphDescription: selected.ParagraphDescription || '',
          Description: '',
          Priority: selected.Priority || 'Medium',
          FunctionId: selected.FunctionId || null,
          keepReviewIntent: true,
          keepVariance: !!selected.HasVariance,
          autoTransmittalNumber: true,
        });
        setCopyModalOpen(true);
      } else {
        showNotification('Please select a submittal to copy.', 'error');
      }
    }
  };

  // ===== Modal Action Functions =====
  
  const handleReleaseSubmittal = async (confirmIdentical) => {
    // Handle case where first arg might be an event object from onClick
    const shouldConfirm = confirmIdentical === true;
    if (!selectedSubmittal?.Id) return;
    const status = editedSubmittal?.SubmittalStatus;
    if (status === 'Transmitted') {
      showNotification('Cannot release a Transmitted submittal. Please revise it first.', 'error');
      return;
    }
    if (status === 'Released') {
      showNotification('Submittal is already Released.', 'info');
      return;
    }
    if (status === 'Obsolete') {
      showNotification('Cannot release an Obsolete submittal.', 'error');
      return;
    }
    if (!editedSubmittal?.BaselineRequiredDate) {
      showNotification('Submittal cannot be released without a Baseline Required Date.', 'error');
      return;
    }
    try {
      const response = await fetch(`${SUBMITTALS_API}/${selectedSubmittal.Id}`, {
        method: 'PATCH',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ 
          SubmittalStatusId: submittalStatusesRef.current.find(s => s.StatusName === 'Released')?.Id,
          confirmIdentical: shouldConfirm 
        }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to release submittal');
      }
      const result = await response.json();
      
      // Check if confirmation is required (submittal identical to previous)
      if (result.requiresConfirmation && result.isIdenticalWarning) {
        setIdenticalConfirmInfo({ message: result.message, action: 'release' });
        setIdenticalConfirmModalOpen(true);
        return;
      }
      
      await fetchItems();
      // Update local state with full response data
      setEditedSubmittal(result);
      setSelectedSubmittal(result);
      showNotification('Submittal released successfully!', 'success');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };
  
  // Opens the revision options modal (or performs revision directly for Released)
  const handleReviseSubmittal = async () => {
    if (!selectedSubmittal?.Id) return;
    const status = editedSubmittal?.SubmittalStatus;
    if (status === 'Pending') {
      showNotification('Cannot revise a Pending submittal. Release it first.', 'error');
      return;
    }
    if (status === 'Obsolete') {
      showNotification('Cannot revise an Obsolete submittal.', 'error');
      return;
    }
    if (status !== 'Released' && status !== 'Transmitted') {
      showNotification('Revise is only allowed when the submittal status is "Released" or "Transmitted".', 'error');
      return;
    }
    
    if (status === 'Released') {
      // Released: in-place update, keep all existing data (same record)
      try {
        const response = await fetch(`${SUBMITTALS_API}/${selectedSubmittal.Id}/revise`, {
          method: 'POST',
          headers: await getAuthHeaders(),
          body: JSON.stringify({
            copyRemarks: true,      // Keep existing remarks
            copyVariance: true,     // Keep variance toggle
            copyVarianceRemarks: true, // Keep variance remarks
            copyReviewIntent: true, // Keep review intent
          }),
        });
        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.error || 'Failed to revise submittal');
        }
        const result = await response.json();
        await fetchItems();
        closeModal();
        showNotification(`Submittal revised to Rev ${result.newRevision}.`, 'success');
      } catch (err) {
        showNotification(err.message, 'error');
      }
      return;
    }
    
    // Only check return status for Transmitted submittals (they were sent out for review)
    const returnStatus = editedSubmittal?.ReturnStatus;
    if (status === 'Transmitted' && returnStatus === 'Pending') {
      showNotification('Cannot revise transmitted submittal while return status is "Pending". A return status must be assigned first.', 'error');
      return;
    }
    
    // Transmitted: show options modal for what to carry over to new revision
    setReviseOptions({
      copyRemarks: false, // Submittal Remarks default OFF
      copyVariance: editedSubmittal?.HasVariance || false,
      copyVarianceRemarks: editedSubmittal?.HasVariance || false,
      copyReviewIntent: true,
    });
    setReviseModalOpen(true);
  };

  // Performs the actual revision with the selected options
  const performRevision = async () => {
    if (!selectedSubmittal?.Id) return;
    try {
      const response = await fetch(`${SUBMITTALS_API}/${selectedSubmittal.Id}/revise`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({
          copyRemarks: reviseOptions.copyRemarks,
          copyVariance: reviseOptions.copyVariance,
          copyVarianceRemarks: reviseOptions.copyVarianceRemarks,
          copyReviewIntent: reviseOptions.copyReviewIntent,
        }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to revise submittal');
      }
      const result = await response.json();
      await fetchItems();
      setReviseModalOpen(false);
      closeModal();
      if (result.type === 'new_revision') {
        showNotification(
          `Submittal revised to Rev ${result.newRevision}. New revision created with ${result.documentsCarried} document(s) carried forward.`,
          'success'
        );
      } else {
        showNotification(`Submittal revised to Rev ${result.newRevision}.`, 'success');
      }
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  // Check if cancel revision is available and open confirmation modal
  const handleCancelRevision = async () => {
    if (!selectedSubmittal?.Id) return;
    const status = editedSubmittal?.SubmittalStatus;
    const revision = editedSubmittal?.SubmittalRevision || 0;
    
    if (status !== 'Pending' && status !== 'Released') {
      showNotification('Cancel Revision is only available for "Pending" or "Released" submittals.', 'error');
      return;
    }
    if (status === 'Transmitted') {
      showNotification('Cannot cancel a Transmitted submittal. Please revise it first.', 'error');
      return;
    }
    if (status === 'Obsolete') {
      showNotification('Cannot cancel an Obsolete submittal.', 'error');
      return;
    }
    
    // Revision 0 + Pending = delete the entire submittal
    if (revision === 0 && status === 'Pending') {
      setCancelRevisionInfo({
        canCancel: true,
        currentRevision: 0,
        currentStatus: status,
        type: 'delete',
        documentCount: 0,
        attachmentCount: 0,
        warning: 'This will permanently delete this submittal and all its data. This action cannot be undone.',
      });
      setCancelRevisionModalOpen(true);
      return;
    }

    try {
      // Check if there's a previous revision to restore
      const response = await fetch(`${SUBMITTALS_API}/${selectedSubmittal.Id}/cancel-revision-info`, {
        headers: await getAuthHeaders(),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to check revision info');
      }
      const info = await response.json();
      setCancelRevisionInfo(info);
      setCancelRevisionModalOpen(true);
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  // Perform the actual cancel revision
  const performCancelRevision = async () => {
    if (!selectedSubmittal?.Id) return;
    try {
      // Revision 0 + Pending = delete the entire submittal
      if (cancelRevisionInfo?.type === 'delete') {
        const response = await fetch(`${SUBMITTALS_API}/${selectedSubmittal.Id}`, {
          method: 'DELETE',
          headers: await getAuthHeaders(),
        });
        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.error || 'Failed to delete submittal');
        }
        await fetchItems();
        setCancelRevisionModalOpen(false);
        setCancelRevisionInfo(null);
        closeModal();
        showNotification('Submittal deleted successfully.', 'success');
        return;
      }
      
      const response = await fetch(`${SUBMITTALS_API}/${selectedSubmittal.Id}/cancel-revision`, {
        method: 'POST',
        headers: await getAuthHeaders(),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to cancel revision');
      }
      const result = await response.json();
      await fetchItems();
      setCancelRevisionModalOpen(false);
      setCancelRevisionInfo(null);
      closeModal();
      showNotification(result.message || 'Revision cancelled successfully.', 'success');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };
  
  const handleTransmitSubmittal = async (confirmIdentical) => {
    // Handle case where first arg might be an event object from onClick
    const shouldConfirm = confirmIdentical === true;
    if (!selectedSubmittal?.Id) return;
    const status = editedSubmittal?.SubmittalStatus;
    if (status === 'Transmitted') {
      showNotification('This submittal has already been Transmitted.', 'info');
      return;
    }
    if (status === 'Obsolete') {
      showNotification('Cannot transmit an Obsolete submittal.', 'error');
      return;
    }
    if (status === 'Pending') {
      showNotification('Submittal must be "Released" before it can be Transmitted.', 'error');
      return;
    }
    if (status !== 'Released') {
      showNotification('Submittal must be in "Released" status before it can be Transmitted.', 'error');
      return;
    }
    // Generate or validate TransmittalNumber
    let transmittalNumber = editedSubmittal?.TransmittalNumber?.trim() || '';
    
    if (autoTransmittalNumber) {
      // Auto-generate: ContractSection-ItemNumber-R{Revision}
      const contractSection = editedSubmittal?.ContractSection || '';
      const itemNumber = editedSubmittal?.ItemNumber || '';
      const revision = editedSubmittal?.SubmittalRevision ?? 0;
      transmittalNumber = `${contractSection}-${itemNumber}-R${revision}`;
    }
    
    if (!transmittalNumber) {
      showNotification('Transmittal Number is required to transmit', 'error');
      return;
    }
    try {
      const response = await fetch(`${SUBMITTALS_API}/${selectedSubmittal.Id}/transmit`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ 
          TransmittalNumber: transmittalNumber,
          confirmIdentical: shouldConfirm
        }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to transmit submittal');
      }
      const result = await response.json();
      
      // Check if confirmation is required (submittal identical to previous)
      if (result.requiresConfirmation && result.isIdenticalWarning) {
        setIdenticalConfirmInfo({ message: result.message, action: 'transmit' });
        setIdenticalConfirmModalOpen(true);
        return;
      }
      
      await fetchItems();
      // Update local state with full response data
      setEditedSubmittal(result);
      setSelectedSubmittal(result);
      showNotification('Submittal transmitted successfully!', 'success');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  const handleDeleteSubmittal = async () => {
    if (!selectedSubmittal?.Id) return;
    const status = editedSubmittal?.SubmittalStatus;
    const revision = editedSubmittal?.SubmittalRevision ?? 0;
    if (status !== 'Pending') {
      showNotification('Only submittals with status Pending can be deleted.', 'error');
      return;
    }
    if (revision !== 0) {
      showNotification('Only submittals with revision 0 can be deleted.', 'error');
      return;
    }
    if (!window.confirm(`Delete submittal ${selectedSubmittal.SubmittalNumber || selectedSubmittal.Id}? This cannot be undone.`)) return;
    try {
      const response = await fetch(`${SUBMITTALS_API}/${selectedSubmittal.Id}`, { method: 'DELETE', headers: await getAuthHeaders() });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to delete submittal');
      }
      showNotification('Submittal deleted successfully.', 'success');
      closeModal();
      await fetchItems();
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  // Handle confirmation for identical submittal warning
  const handleConfirmIdenticalSubmittal = async () => {
    if (!identicalConfirmInfo) return;
    setIdenticalConfirmModalOpen(false);
    
    if (identicalConfirmInfo.action === 'release') {
      await handleReleaseSubmittal(true);
    } else if (identicalConfirmInfo.action === 'transmit') {
      await handleTransmitSubmittal(true);
    }
    
    setIdenticalConfirmInfo(null);
  };

  // Close identical confirmation modal without proceeding
  const handleCancelIdenticalConfirm = () => {
    setIdenticalConfirmModalOpen(false);
    setIdenticalConfirmInfo(null);
  };

  // Copy submittal - perform the actual copy
  const handleConfirmCopy = async () => {
    if (!copySource || !copyFields.ItemNumber.trim()) {
      showNotification('Item Number is required.', 'error');
      return;
    }
    if (!copyFields.Description.trim()) {
      showNotification('Description is required.', 'error');
      return;
    }

    // Check if Item Number already exists for this paragraph
    const duplicate = itemsData.find(s => 
      s.ItemNumber === copyFields.ItemNumber.trim() && 
      s.ContractSection === copyFields.ContractSection &&
      s.ParagraphName === copyFields.ParagraphName
    );
    if (duplicate) {
      showNotification(`Item Number "${copyFields.ItemNumber}" already exists for paragraph "${copyFields.ParagraphName}" in section "${copyFields.ContractSection}".`, 'error');
      return;
    }

    try {
      const response = await fetch(SUBMITTALS_API, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({
          ProjectId: projectId || 1,
          SubmittalNumber: copySource.SubmittalNumber,
          SubmittalType: copyFields.SubmittalType,
          ItemNumber: copyFields.ItemNumber.trim(),
          SubmittalRevision: 0,
          SubmittalStatusId: submittalStatusesRef.current.find(s => s.StatusName === 'Pending')?.Id || null,
          Description: copyFields.Description.trim(),
          ContractSection: copyFields.ContractSection,
          ParagraphName: copyFields.ParagraphName,
          ParagraphDescription: copyFields.ParagraphDescription,
          Priority: copyFields.Priority,
          FunctionId: copyFields.FunctionId || null,
          ReviewIntent: copyFields.keepReviewIntent ? copySource.ReviewIntent : '',
          HasVariance: copyFields.keepVariance,
          TransmittalNumber: copyFields.autoTransmittalNumber 
            ? `${copyFields.ContractSection}-${copyFields.ItemNumber.trim()}-R0`
            : '',
        }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to copy submittal');
      }
      setCopyModalOpen(false);
      setCopySource(null);
      await fetchItems();
      showNotification('Submittal copied successfully!', 'success');
    } catch (err) {
      showNotification(err.message, 'error');
    }
  };

  // Open modal for creating a new submittal
  const openNewSubmittalModal = () => {
    const pendingStatus = submittalStatusesRef.current.find(s => s.StatusName === 'Pending');
    const newSubmittal = {
      Id: null, // null indicates new submittal
      ProjectId: projectId || 1,
      SubmittalNumber: '',
      SubmittalType: '',
      ItemNumber: '',
      SubmittalRevision: 0,
      SubmittalStatus: 'Pending',
      SubmittalStatusId: pendingStatus?.Id || null,
      ReturnStatus: 'Pending',
      Description: '',
      ContractSection: '',
      ParagraphName: '',
      ParagraphDescription: '',
      Priority: 'Low',
      Remarks: '',
      VarianceRemarks: '',
      TransmittalNumber: '',
      TransmittedDate: null,
      ReviewDueDate: null,
      ReceivedDate: null,
      ReviewIntent: '',
      Variance: false,
      Attachments: []
    };
    setSelectedSubmittal(newSubmittal);
    setEditedSubmittal(newSubmittal);
    setActiveTab('submittal');
    setModalOpen(true);
  };

  // Handle row double click to open submittal detail modal
  const handleRowClick = (args) => {
    const rowData = args.rowData || args.data;
    if (rowData) {
      const fullSubmittal = itemsData.find(s => s.Id === rowData.Id) || rowData;
      setSelectedSubmittal(fullSubmittal);
      setEditedSubmittal({ ...fullSubmittal, Attachments: [] });
      setActiveTab('submittal');
      setModalOpen(true);
      // Fetch attachments for this submittal
      if (fullSubmittal.Id) {
        fetchSubmittalAttachments(fullSubmittal.Id);
      }
    }
  };

  // Handle input change in modal (required dates normalized to weekdays)
  const handleModalInputChange = (field, value) => {
    if ((field === 'BaselineRequiredDate' || field === 'ActualRequiredDate') && value) {
      value = toWeekdayISO(value) || value;
    }
    setEditedSubmittal(prev => ({ ...prev, [field]: value }));
  };

  // Close modal
  const closeModal = () => {
    setModalOpen(false);
    setSelectedSubmittal(null);
    setEditedSubmittal(null);
    setModalMaximized(false);
    setEditorPanel({ open: false, field: null, label: '' });
    setSelectedAttachment(null);
  };

  // Fetch attachments for a submittal
  const fetchSubmittalAttachments = async (submittalId) => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${SUBMITTAL_ATTACHMENTS_API}/${submittalId}`, { headers });
      if (response.ok) {
        const attachments = await response.json();
        setEditedSubmittal(prev => ({ ...prev, Attachments: attachments }));
      }
    } catch (err) {
      // Error handled silently
    }
  };

  // Handle attachment upload
  const handleAttachmentUpload = async (attachmentType) => {
    const submittalId = selectedSubmittal?.Id || editedSubmittal?.Id;
    if (!submittalId) {
      showNotification('Please save the submittal first before adding attachments', 'error');
      return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      
      const formData = new FormData();
      formData.append('file', file);
      formData.append('attachmentType', attachmentType);
      
      try {
        const response = await fetch(`${SUBMITTAL_ATTACHMENTS_API}/${submittalId}`, {
          method: 'POST',
          headers: await getAuthHeaders(),
          body: formData
        });
        
        if (!response.ok) throw new Error('Upload failed');
        const result = await response.json();
        const newAtt = result.attachment;
        setEditedSubmittal(prev => ({
          ...prev,
          Attachments: [...(prev.Attachments || []), newAtt]
        }));
        showNotification('Attachment uploaded successfully', 'success');
      } catch (err) {
        showNotification('Failed to upload attachment', 'error');
      }
    };
    input.click();
  };

  // Handle attachment view
  const handleAttachmentView = async (attachmentId) => {
    try {
      const response = await fetch(`${SUBMITTAL_ATTACHMENTS_API}/view/${attachmentId}`, {
        headers: await getAuthHeaders()
      });
      const result = await response.json();
      if (response.ok && result.url) window.open(result.url, '_blank');
    } catch (err) {
      // Error handled silently
    }
  };

  // Handle attachment delete
  const handleAttachmentDelete = async (attachmentId) => {
    if (!window.confirm('Are you sure you want to remove this attachment?')) return;
    try {
      const response = await fetch(`${SUBMITTAL_ATTACHMENTS_API}/${attachmentId}`, {
        method: 'DELETE',
        headers: await getAuthHeaders()
      });
      if (!response.ok) throw new Error('Failed to delete attachment');
      setEditedSubmittal(prev => ({
        ...prev,
        Attachments: (prev.Attachments || []).filter(a => a.Id !== attachmentId)
      }));
      showNotification('Attachment deleted', 'success');
    } catch (err) {
      showNotification('Failed to delete attachment', 'error');
    }
  };

  // Render attachment grid for the modal
  const renderAttachmentGrid = (type) => {
    const attachments = (editedSubmittal?.Attachments || []).filter(a => a.AttachmentType === type);
    const canModify = !!(selectedSubmittal?.Id || editedSubmittal?.Id);
    return (
      <div className="submittal-attachments-section">
        <div className="attachments-header">
          <label>Attachments from {type === 'Response' ? 'Responder' : type}</label>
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
          <span className="no-data">Save the submittal first to add attachments</span>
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

  // ===== PDF Print Functions =====
  
  const formatSubmittalNumber = (num) => num || 'SUB-???';
  
  const generateSubmittalPdf = (submittal) => {
    if (!submittal) return null;
    
    const pdfDoc = new PdfDocument();
    
    // Add first page - default is Letter size (612 x 792 points)
    let currentPage = pdfDoc.pages.add();
    let g = currentPage.graphics;
    
    // Page dimensions - Letter size (612 x 792 points)
    const pageWidth = currentPage.getClientSize().width;
    const pageH = currentPage.getClientSize().height;
    const m = 20; // margin from page edge to form border
    const formWidth = pageWidth - 2 * m;
    const pad = 4;
    
    // Fonts and brushes
    const headerFont = new PdfStandardFont(PdfFontFamily.Helvetica, 12, PdfFontStyle.Bold);
    const subHeaderFont = new PdfStandardFont(PdfFontFamily.Helvetica, 10, PdfFontStyle.Bold);
    const sectionHeaderFont = new PdfStandardFont(PdfFontFamily.Helvetica, 9, PdfFontStyle.Bold);
    const labelFont = new PdfStandardFont(PdfFontFamily.Helvetica, 7);
    const valueFont = new PdfStandardFont(PdfFontFamily.Helvetica, 9);
    const valueBoldFont = new PdfStandardFont(PdfFontFamily.Helvetica, 9, PdfFontStyle.Bold);
    const valueStrikeoutFont = new PdfStandardFont(PdfFontFamily.Helvetica, 9, PdfFontStyle.Strikeout);
    const smallFont = new PdfStandardFont(PdfFontFamily.Helvetica, 7);
    const footerFont = new PdfStandardFont(PdfFontFamily.Helvetica, 7, PdfFontStyle.Bold);
    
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
        .replace(/[\u2018\u2019\u201A]/g, "'")
        .replace(/[\u201C\u201D\u201E]/g, '"')
        .replace(/\u2013/g, '-')
        .replace(/\u2014/g, '--')
        .replace(/\u2026/g, '...')
        .replace(/\u2022/g, '-')
        .replace(/\u00A0/g, ' ')
        .replace(/\u2011/g, '-')
        .replace(/\u200B/g, '')
        .replace(/\u00B7/g, '-')
        .replace(/[\uFFFD]/g, '')
        .replace(/[^\x00-\xFF]/g, '')
        // Clean up multiple consecutive newlines (max 2)
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    };
    
    const fmtDate = (d) => {
      if (!d) return '';
      const dt = new Date(d);
      if (isNaN(dt.getTime())) return '';
      return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    };
    
    let y = m;
    
    // Row heights
    const headerH = 36;
    const topRowH = 30;
    const secBarH = 18;
    const fieldRowH = 28;
    const footerH = 20;
    
    // Calculate fixed vs dynamic space allocation
    // Fixed elements: header, 2 top rows, 2 section bars, 4 field rows, footer
    const docs = submittal.Documents || [];
    const docsBaseHeight = Math.max(60, Math.min(180, 28 + docs.length * 14));
    const fixedTotal = headerH + (topRowH * 2) + (secBarH * 2) + (fieldRowH * 4) + docsBaseHeight + footerH;
    const usablePage = pageH - (m * 2);
    const dynamicTotal = Math.max(0, usablePage - fixedTotal);
    
    // Distribute dynamic space among 6 text fields:
    // Description (15%), Variance Remarks (15%), Submittal Remarks (25%), 
    // Submittal Attachments (10%), Review Comments (25%), Response Attachments (10%)
    const dynDescription = Math.max(50, Math.floor(dynamicTotal * 0.15));
    const dynVarianceRemarks = Math.max(40, Math.floor(dynamicTotal * 0.15));
    const dynSubmittalRemarks = Math.max(60, Math.floor(dynamicTotal * 0.25));
    const dynSubmittalAtts = Math.max(40, Math.floor(dynamicTotal * 0.10));
    const dynReviewComments = Math.max(60, Math.floor(dynamicTotal * 0.25));
    const dynResponseAtts = Math.max(40, Math.floor(dynamicTotal * 0.10));
    
    // Ensure space or add new page
    const ensureSpace = (h) => {
      if (y + h > pageH - 20) {
        currentPage = pdfDoc.pages.add();
        g = currentPage.graphics;
        y = m;
      }
    };
    
    // Helper: word-wrap text into visual lines based on available width
    const wordWrapText = (text, widthPx, font) => {
      if (!text) return [''];
      const avgCharW = font.size * 0.48;
      const charsPerLine = Math.max(1, Math.floor(widthPx / avgCharW));
      const visualLines = [];
      text.split('\n').forEach(paragraph => {
        if (paragraph.length === 0) { visualLines.push(''); return; }
        const words = paragraph.split(' ');
        let currentLine = '';
        words.forEach(word => {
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
    
    // Draw a text field with label and value - handles multi-page overflow
    const drawTextField = (label, text, minH) => {
      const textContent = sanitize(text || '');
      const textWidth = formWidth - pad * 2;
      const lineHeight = valueFont.size + 3;
      const labelH = 16;
      
      const allLines = wordWrapText(textContent, textWidth, valueFont);
      const totalTextH = allLines.length * lineHeight + labelH;
      const fieldH = Math.max(minH || 40, totalTextH);
      
      ensureSpace(Math.min(fieldH, 50));
      
      // Single-page case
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
      
      // Multi-page case
      let lineIdx = 0;
      let isFirst = true;
      while (lineIdx < allLines.length) {
        if (!isFirst) {
          currentPage = pdfDoc.pages.add();
          g = currentPage.graphics;
          y = m;
        }
        const availH = pageH - y - 20;
        const linesPerPage = Math.floor((availH - labelH) / lineHeight);
        const linesThisPage = Math.min(linesPerPage, allLines.length - lineIdx);
        const boxH = labelH + linesThisPage * lineHeight + 4;
        
        g.drawRectangle(borderPen, m, y, formWidth, boxH);
        if (isFirst) {
          g.drawString(label, labelFont, null, blackBrush, m + pad, y + 2, null);
        } else {
          g.drawString(`${label} (cont.)`, labelFont, null, grayBrush, m + pad, y + 2, null);
        }
        let lineY = y + labelH;
        for (let i = 0; i < linesThisPage && lineIdx < allLines.length; i++, lineIdx++) {
          g.drawString(allLines[lineIdx], valueFont, null, blackBrush, m + pad, lineY, null);
          lineY += lineHeight;
        }
        y += boxH;
        isFirst = false;
      }
    };
    
    // ======== HEADER ========
    g.drawRectangle(borderPen, m, y, formWidth, headerH);
    g.drawString('INTELIPLANNING', headerFont, null, blackBrush, m, y + 4, formWidth, 14, centerFormat);
    g.drawString('SUBMITTAL FORM', subHeaderFont, null, blackBrush, m, y + 18, formWidth, 12, centerFormat);
    y += headerH;
    
    // ======== Row: Project Info (Project Number | Plant | Customer | Customer Contract Number) ========
    const projCol1W = formWidth * 0.25;
    const projCol2W = formWidth * 0.25;
    const projCol3W = formWidth * 0.25;
    const projCol4W = formWidth - projCol1W - projCol2W - projCol3W;
    g.drawRectangle(borderPen, m, y, projCol1W, topRowH);
    g.drawRectangle(borderPen, m + projCol1W, y, projCol2W, topRowH);
    g.drawRectangle(borderPen, m + projCol1W + projCol2W, y, projCol3W, topRowH);
    g.drawRectangle(borderPen, m + projCol1W + projCol2W + projCol3W, y, projCol4W, topRowH);
    g.drawString('1. Project Number', labelFont, null, blackBrush, m + pad, y + 2, null);
    g.drawString(sanitize(submittal.ProjectNumber || ''), valueFont, null, blackBrush, m + pad, y + 14, null);
    g.drawString('2. Plant', labelFont, null, blackBrush, m + projCol1W + pad, y + 2, null);
    g.drawString(sanitize(submittal.ProjectPlant || ''), valueFont, null, blackBrush, m + projCol1W + pad, y + 14, null);
    g.drawString('3. Customer', labelFont, null, blackBrush, m + projCol1W + projCol2W + pad, y + 2, null);
    g.drawString(sanitize(submittal.ProjectCustomer || ''), valueFont, null, blackBrush, m + projCol1W + projCol2W + pad, y + 14, null);
    g.drawString('4. Customer Contract Number', labelFont, null, blackBrush, m + projCol1W + projCol2W + projCol3W + pad, y + 2, null);
    g.drawString(sanitize(submittal.ProjectContractNumber || ''), valueFont, null, blackBrush, m + projCol1W + projCol2W + projCol3W + pad, y + 14, null);
    y += topRowH;
    
    // ======== Row: Submittal Number | Item Number | Revision | Type | Status ========
    const col1W = formWidth * 0.18; // Submittal Number
    const col2W = formWidth * 0.12; // Item Number
    const col3W = formWidth * 0.10; // Revision
    const col4W = formWidth * 0.35; // Submittal Type
    const col5W = formWidth - col1W - col2W - col3W - col4W; // Status
    g.drawRectangle(borderPen, m, y, col1W, topRowH);
    g.drawRectangle(borderPen, m + col1W, y, col2W, topRowH);
    g.drawRectangle(borderPen, m + col1W + col2W, y, col3W, topRowH);
    g.drawRectangle(borderPen, m + col1W + col2W + col3W, y, col4W, topRowH);
    g.drawRectangle(borderPen, m + col1W + col2W + col3W + col4W, y, col5W, topRowH);
    g.drawString('5. Submittal Number', labelFont, null, blackBrush, m + pad, y + 2, null);
    g.drawString(sanitize(submittal.SubmittalNumber), valueBoldFont, null, blackBrush, m + pad, y + 14, null);
    g.drawString('6. Item Number', labelFont, null, blackBrush, m + col1W + pad, y + 2, null);
    g.drawString(sanitize(submittal.ItemNumber || ''), valueBoldFont, null, blackBrush, m + col1W + pad, y + 14, null);
    g.drawString('7. Revision', labelFont, null, blackBrush, m + col1W + col2W + pad, y + 2, null);
    g.drawString(String(submittal.SubmittalRevision || 0), valueBoldFont, null, blackBrush, m + col1W + col2W + pad, y + 14, null);
    g.drawString('8. Submittal Type', labelFont, null, blackBrush, m + col1W + col2W + col3W + pad, y + 2, null);
    g.drawString(sanitize(submittal.SubmittalType || ''), valueFont, null, blackBrush, m + col1W + col2W + col3W + pad, y + 14, null);
    g.drawString('9. Status', labelFont, null, blackBrush, m + col1W + col2W + col3W + col4W + pad, y + 2, null);
    g.drawString(sanitize(submittal.SubmittalStatus || ''), valueBoldFont, null, blackBrush, m + col1W + col2W + col3W + col4W + pad, y + 14, null);
    y += topRowH;
    
    // ======== SECTION I - SUBMITTAL ========
    g.drawRectangle(lightGrayBrush, m + 0.5, y + 0.5, formWidth - 1, secBarH - 1);
    g.drawRectangle(borderPen, m, y, formWidth, secBarH);
    g.drawString('SECTION I - SUBMITTAL', sectionHeaderFont, null, blackBrush, m, y + 3, formWidth, secBarH, centerFormat);
    y += secBarH;
    
    // ======== Row: Contract Section | Paragraph | Transmittal Number | Date Transmitted ========
    const csW = formWidth * 0.25;
    const paraW = formWidth * 0.25;
    const tnW = formWidth * 0.25;
    const tdW = formWidth - csW - paraW - tnW;
    g.drawRectangle(borderPen, m, y, csW, fieldRowH);
    g.drawRectangle(borderPen, m + csW, y, paraW, fieldRowH);
    g.drawRectangle(borderPen, m + csW + paraW, y, tnW, fieldRowH);
    g.drawRectangle(borderPen, m + csW + paraW + tnW, y, tdW, fieldRowH);
    g.drawString('10. Contract Section', labelFont, null, blackBrush, m + pad, y + 2, null);
    g.drawString(sanitize(submittal.ContractSection || ''), valueFont, null, blackBrush, m + pad, y + 14, null);
    g.drawString('11. Paragraph', labelFont, null, blackBrush, m + csW + pad, y + 2, null);
    g.drawString(sanitize(submittal.ParagraphName || ''), valueFont, null, blackBrush, m + csW + pad, y + 14, null);
    g.drawString('12. Transmittal Number', labelFont, null, blackBrush, m + csW + paraW + pad, y + 2, null);
    g.drawString(sanitize(submittal.TransmittalNumber || ''), valueFont, null, blackBrush, m + csW + paraW + pad, y + 14, null);
    g.drawString('13. Date Transmitted', labelFont, null, blackBrush, m + csW + paraW + tnW + pad, y + 2, null);
    g.drawString(fmtDate(submittal.DateTransmitted), valueFont, null, blackBrush, m + csW + paraW + tnW + pad, y + 14, null);
    y += fieldRowH;
    
    // ======== Row: Review Intent | Variance | Review Due Date | Priority ========
    const riW = formWidth * 0.25;
    const varW = formWidth * 0.25;
    const rdW = formWidth * 0.25;
    const prioW = formWidth - riW - varW - rdW;
    g.drawRectangle(borderPen, m, y, riW, fieldRowH);
    g.drawRectangle(borderPen, m + riW, y, varW, fieldRowH);
    g.drawRectangle(borderPen, m + riW + varW, y, rdW, fieldRowH);
    g.drawRectangle(borderPen, m + riW + varW + rdW, y, prioW, fieldRowH);
    g.drawString('14. Review Intent', labelFont, null, blackBrush, m + pad, y + 2, null);
    g.drawString(sanitize(submittal.ReviewIntent || ''), valueFont, null, blackBrush, m + pad, y + 14, null);
    // Variance - show checkbox with Yes/None text
    g.drawString('15. Variance', labelFont, null, blackBrush, m + riW + pad, y + 2, null);
    g.drawRectangle(borderPen, m + riW + pad, y + 14, 10, 10);
    if (submittal.HasVariance) {
      g.drawLine(borderPen, m + riW + pad + 2, y + 15, m + riW + pad + 8, y + 22);
      g.drawLine(borderPen, m + riW + pad + 8, y + 15, m + riW + pad + 2, y + 22);
      g.drawString('Yes', valueFont, null, blackBrush, m + riW + pad + 14, y + 14, null);
    } else {
      g.drawString('None', valueFont, null, blackBrush, m + riW + pad + 14, y + 14, null);
    }
    g.drawString('16. Review Due Date', labelFont, null, blackBrush, m + riW + varW + pad, y + 2, null);
    g.drawString(fmtDate(submittal.ReviewDueDate), valueFont, null, blackBrush, m + riW + varW + pad, y + 14, null);
    g.drawString('17. Priority', labelFont, null, blackBrush, m + riW + varW + rdW + pad, y + 2, null);
    g.drawString(sanitize(submittal.Priority || ''), valueFont, null, blackBrush, m + riW + varW + rdW + pad, y + 14, null);
    y += fieldRowH;
    
    // ======== Description ========
    drawTextField('18. Description', submittal.Description, dynDescription);
    
    // ======== Documents in Submittal ========
    const docsHeight = docsBaseHeight;
    ensureSpace(docsHeight);
    g.drawRectangle(borderPen, m, y, formWidth, docsHeight);
    g.drawString('19. Documents', labelFont, null, blackBrush, m + pad, y + 2, null);
    // Legend aligned right, above the checkbox columns
    g.drawString('I = Included, R = Revised, X = Removed', smallFont, null, grayBrush, m + formWidth - 135, y + 3, null);
    
    if (docs.length === 0) {
      g.drawString('None', valueFont, null, grayBrush, m + pad + 10, y + 16, null);
    } else {
      // Draw column headers with checkbox columns
      // Single-letter abbreviations (I=Included, R=Revised, X=Removed) maximize Title space
      const colIndent = 10;
      const colNumW = 100; // Doc number column
      const colTypeW = 30; // Type column
      const colRevW = 20; // Rev column
      const colTitleW = 268; // Wide for titles
      const colInclW = 12; // I column (tight)
      const colRevisedW = 12; // R column (tight)
      const colRemovedW = 12; // X column (tight)
      let docY = y + 16;
      
      // Define shared variables for checkbox positions (define early for header alignment)
      const cbSize = 8;
      const cbOffset = 2; // Tight offset to keep boxes close
      const baseX = m + pad + colIndent + colNumW + colTypeW + colRevW + colTitleW;
      
      // Headers - all horizontal with abbreviations for checkbox columns
      // I, R, X headers centered above their checkboxes
      g.drawString('Doc Number', smallFont, null, grayBrush, m + pad + colIndent, docY, null);
      g.drawString('Type', smallFont, null, grayBrush, m + pad + colIndent + colNumW, docY, null);
      g.drawString('Rev', smallFont, null, grayBrush, m + pad + colIndent + colNumW + colTypeW, docY, null);
      g.drawString('Title', smallFont, null, grayBrush, m + pad + colIndent + colNumW + colTypeW + colRevW, docY, null);
      g.drawString('I', smallFont, null, grayBrush, baseX + cbOffset + 2, docY, null);
      g.drawString('R', smallFont, null, grayBrush, baseX + colInclW + cbOffset + 2, docY, null);
      g.drawString('X', smallFont, null, grayBrush, baseX + colInclW + colRevisedW + cbOffset + 2, docY, null);
      
      docY += 12;
      
      // Draw each document row
      docs.forEach(doc => {
        if (docY > y + docsHeight - 10) return; // Don't overflow
        // Combine Prefix-Group-DocNumber format
        const prefix = sanitize(doc.DocumentNumberPrefix || '');
        const group = sanitize(doc.Group || doc.GroupNumber || '');
        const docNumber = sanitize(doc.DocNumber || '');
        const docNum = prefix ? `${prefix}-${group}-${docNumber}` : `${group}-${docNumber}`;
        
        // Use gray color and strikeout font for removed documents
        const textBrush = doc.IsRemoved ? grayBrush : blackBrush;
        const textFont = doc.IsRemoved ? valueStrikeoutFont : valueFont;
        
        // Truncate doc number if too long (max ~18 chars to fit in column)
        const displayDocNum = docNum.length > 18 ? docNum.substring(0, 15) + '...' : docNum;
        g.drawString(displayDocNum, textFont, null, textBrush, m + pad + colIndent, docY, null);
        g.drawString(sanitize(doc.DocTypeId || ''), textFont, null, textBrush, m + pad + colIndent + colNumW, docY, null);
        g.drawString(String(doc.RevInternal || 0), textFont, null, textBrush, m + pad + colIndent + colNumW + colTypeW, docY, null);
        
        // Handle long titles - truncate based on available width (~48 chars)
        let title = sanitize(doc.DocTitle || '');
        if (title.length > 48) title = title.substring(0, 45) + '...';
        g.drawString(title, textFont, null, textBrush, m + pad + colIndent + colNumW + colTypeW + colRevW, docY, null);
        
        // Checkboxes for Included (I), Revised (R), Removed (X)
        // Logic:
        // - I: New document added in this revision (not carried forward, not revised, not removed)
        // - R: Document from previous revision that was updated
        // - X: Document removed from this revision
        // - Blank: Document carried forward unchanged from previous revision
        const rowCbY = docY - 1;
        
        // Checkbox positions aligned with headers
        const inclX = baseX + cbOffset;
        const revisedX = baseX + colInclW + cbOffset;
        const removedX = baseX + colInclW + colRevisedW + cbOffset;
        
        // I checkbox - checked only for NEW documents
        const isIncluded = !doc.CarriedForward && !doc.IsRevised && !doc.IsRemoved;
        g.drawRectangle(borderPen, inclX, rowCbY, cbSize, cbSize);
        if (isIncluded) {
          g.drawLine(borderPen, inclX + 2, rowCbY + 4, inclX + 3, rowCbY + 6);
          g.drawLine(borderPen, inclX + 3, rowCbY + 6, inclX + 6, rowCbY + 2);
        }
        
        // R checkbox - document was revised/updated
        g.drawRectangle(borderPen, revisedX, rowCbY, cbSize, cbSize);
        if (doc.IsRevised) {
          g.drawLine(borderPen, revisedX + 2, rowCbY + 4, revisedX + 3, rowCbY + 6);
          g.drawLine(borderPen, revisedX + 3, rowCbY + 6, revisedX + 6, rowCbY + 2);
        }
        
        // X checkbox - document was removed
        g.drawRectangle(borderPen, removedX, rowCbY, cbSize, cbSize);
        if (doc.IsRemoved) {
          g.drawLine(borderPen, removedX + 2, rowCbY + 4, removedX + 3, rowCbY + 6);
          g.drawLine(borderPen, removedX + 3, rowCbY + 6, removedX + 6, rowCbY + 2);
        }
        
        // Note: If CarriedForward=true && IsRevised=false && IsRemoved=false, no checkbox is checked
        // This represents documents from previous revision that are unchanged
        
        docY += 12;
      });
    }
    y += docsHeight;
    
    // ======== Variance Remarks (always visible) ========
    // Show variance remarks content if variance is active, otherwise show "None"
    const varianceContent = submittal.HasVariance && submittal.VarianceRemarks 
      ? submittal.VarianceRemarks 
      : 'None';
    drawTextField('20. Variance Remarks', varianceContent, dynVarianceRemarks);
    
    // ======== Remarks ========
    let fieldNum = 21;
    drawTextField(`${fieldNum}. Submittal Remarks / Responses to Customer`, submittal.Remarks, dynSubmittalRemarks);
    fieldNum++;
    
    // ======== Submittal Attachments ========
    let submittalAttList = '';
    const submittalAtts = (submittal.Attachments || []).filter(a => a.AttachmentType === 'Submittal');
    if (submittalAtts.length > 0) {
      submittalAtts.forEach(att => { submittalAttList += `     - ${sanitize(att.FileName)}\n`; });
    }
    drawTextField(`${fieldNum}. Submittal Attachments`, submittalAttList || '     None', dynSubmittalAtts);
    fieldNum++;
    
    // ======== SECTION II - REVIEW/RESPONSE ========
    ensureSpace(secBarH);
    g.drawRectangle(lightGrayBrush, m + 0.5, y + 0.5, formWidth - 1, secBarH - 1);
    g.drawRectangle(borderPen, m, y, formWidth, secBarH);
    g.drawString('SECTION II - REVIEW/RESPONSE', sectionHeaderFont, null, blackBrush, m, y + 3, formWidth, secBarH, centerFormat);
    y += secBarH;
    
    // ======== Row: Return Status | Return Date | Returned By ========
    const rsW = formWidth * 0.4;
    const rdtW = formWidth * 0.3;
    const rbW = formWidth - rsW - rdtW;
    g.drawRectangle(borderPen, m, y, rsW, fieldRowH);
    g.drawRectangle(borderPen, m + rsW, y, rdtW, fieldRowH);
    g.drawRectangle(borderPen, m + rsW + rdtW, y, rbW, fieldRowH);
    g.drawString(`${fieldNum}. Return Status`, labelFont, null, blackBrush, m + pad, y + 2, null);
    g.drawString(sanitize(submittal.ReturnStatus || ''), valueBoldFont, null, blackBrush, m + pad, y + 14, null);
    g.drawString(`${fieldNum + 1}. Return Date`, labelFont, null, blackBrush, m + rsW + pad, y + 2, null);
    g.drawString(fmtDate(submittal.ReturnStatusDate), valueFont, null, blackBrush, m + rsW + pad, y + 14, null);
    g.drawString(`${fieldNum + 2}. Returned By`, labelFont, null, blackBrush, m + rsW + rdtW + pad, y + 2, null);
    g.drawString(sanitize(submittal.ReturnStatusBy || ''), valueFont, null, blackBrush, m + rsW + rdtW + pad, y + 14, null);
    y += fieldRowH;
    fieldNum += 3;
    
    // ======== Review Comments ========
    drawTextField(`${fieldNum}. Review Comments`, submittal.ReturnStatusComments, dynReviewComments);
    fieldNum++;
    
    // ======== Response Attachments ========
    let attList = '';
    const atts = (submittal.Attachments || []).filter(a => a.AttachmentType === 'Response');
    if (atts.length > 0) {
      atts.forEach(att => { attList += `     - ${sanitize(att.FileName)}\n`; });
    }
    drawTextField(`${fieldNum}. Response Attachments`, attList || '     None', dynResponseAtts);
    
    // ======== Footer on all pages ========
    const totalPages = pdfDoc.pages.count;
    const rightFormat = new PdfStringFormat();
    rightFormat.alignment = PdfTextAlignment.Right;
    
    for (let i = 0; i < totalPages; i++) {
      const pg = pdfDoc.pages.getPageByIndex(i);
      const pgGraphics = pg.graphics;
      const footerY = pageH - 15;
      pgGraphics.drawString('INTELIPLANNING SUBMITTAL FORM', footerFont, null, blackBrush, m, footerY, null);
      pgGraphics.drawString(`Page ${i + 1} of ${totalPages}`, smallFont, null, grayBrush, m, footerY, formWidth, 10, rightFormat);
    }
    
    const pdfBytes = pdfDoc._docSave();
    pdfDoc.destroy();
    return new Blob([pdfBytes], { type: 'application/pdf' });
  };
  
  const openPrintModal = (submittal) => {
    if (!submittal) return;
    setPrintSubmittalData(submittal);
    const atts = submittal.Attachments || [];
    setPrintSelectedAttachments(atts.map(a => a.Id));
    const sorted = [...atts].sort((a, b) => (a.SortOrder ?? a.Id) - (b.SortOrder ?? b.Id));
    setPrintOrderedAttachments(sorted);
    setPrintModalOpen(true);
  };
  
  const closePrintModal = () => {
    setPrintModalOpen(false);
    setPrintSubmittalData(null);
    setPrintSelectedAttachments([]);
    setPrintOrderedAttachments([]);
  };
  
  const togglePrintAttachmentSelection = (attId) => {
    setPrintSelectedAttachments(prev =>
      prev.includes(attId) ? prev.filter(id => id !== attId) : [...prev, attId]
    );
  };
  
  const toggleAllPrintAttachments = () => {
    const allIds = printOrderedAttachments.map(a => a.Id);
    if (printSelectedAttachments.length === allIds.length) {
      setPrintSelectedAttachments([]);
    } else {
      setPrintSelectedAttachments(allIds);
    }
  };
  
  const movePrintAttachment = (index, direction) => {
    const newOrder = [...printOrderedAttachments];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= newOrder.length) return;
    [newOrder[index], newOrder[targetIndex]] = [newOrder[targetIndex], newOrder[index]];
    setPrintOrderedAttachments(newOrder);
  };
  
  const fetchPrintAttachmentBytes = async (attId) => {
    // Download through server-side proxy (avoids CORS with Azure)
    const res = await fetch(`${API_BASE_URL}/api/upload/submittal-attachment/download/${attId}`, {
      headers: await getAuthHeaders()
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Failed to download attachment: ${errText}`);
    }
    return await res.arrayBuffer();
  };
  
  const uploadSubmittalPdfToBlob = async (submittalId, pdfBlob, fileName) => {
    try {
      const formData = new FormData();
      formData.append('file', pdfBlob, fileName);
      const uploadHeaders = await getAuthHeadersMultipart();
      const uploadRes = await fetch(`${API_BASE_URL}/api/upload/submittal-pdf/${submittalId}`, {
        method: 'POST',
        headers: uploadHeaders,
        body: formData,
      });
      const uploadResult = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadResult.error || 'Upload failed');
      
      const viewHeaders = await getAuthHeaders();
      const viewRes = await fetch(`${API_BASE_URL}/api/upload/submittal-pdf/${submittalId}/view`, { headers: viewHeaders });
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
    if (!printSubmittalData) return;
    setPrintGenerating(true);
    try {
      const selectedInOrder = printOrderedAttachments.filter(a => printSelectedAttachments.includes(a.Id));
      const submittalWithSelectedAtts = {
        ...printSubmittalData,
        Attachments: selectedInOrder
      };
      // Filename format: prefix-submittalnumber-revision.pdf
      const prefix = printSubmittalData.ProjectDocumentPrefix || '';
      const subNum = (printSubmittalData.SubmittalNumber || 'SUB-000').replace(/[^a-zA-Z0-9-]/g, '');
      const rev = printSubmittalData.SubmittalRevision ?? 0;
      const pdfFileName = prefix 
        ? `${prefix}-${subNum}-R${rev}.pdf`
        : `${subNum}-R${rev}.pdf`;
      
      const formBlob = generateSubmittalPdf(submittalWithSelectedAtts);
      if (!formBlob) throw new Error('Failed to generate Submittal form PDF');
      
      if (selectedInOrder.length === 0) {
        await uploadSubmittalPdfToBlob(printSubmittalData.Id, formBlob, pdfFileName);
        closePrintModal();
        return;
      }
      
      // Merge attachments — download all in parallel for speed
      const downloadResults = await Promise.allSettled(
        selectedInOrder.map(async (att) => {
          const fileBytes = await fetchPrintAttachmentBytes(att.Id);
          return { att, bytes: new Uint8Array(fileBytes) };
        })
      );
      
      const formBytes = await formBlob.arrayBuffer();
      const mergedPdf = await PDFLib.load(new Uint8Array(formBytes), { ignoreEncryption: true });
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
                p.drawText(displayName, { x: textX, y: height - 15, size: headerFontSize, font: headerFont, color: headerColor });
              }
            });
            mergedCount++;
          } else if (fileName.match(/\.(jpg|jpeg)$/)) {
            const img = await mergedPdf.embedJpg(uint8);
            const dims = img.scale(1);
            const page = mergedPdf.addPage([dims.width, dims.height + 24]);
            page.drawImage(img, { x: 0, y: 0, width: dims.width, height: dims.height });
            const textWidth = headerFont.widthOfTextAtSize(displayName, headerFontSize);
            page.drawRectangle({ x: 0, y: dims.height, width: dims.width, height: 24, color: headerBg });
            page.drawText(displayName, { x: (dims.width - textWidth) / 2, y: dims.height + 7, size: headerFontSize, font: headerFont, color: headerColor });
            mergedCount++;
          } else if (fileName.endsWith('.png')) {
            const img = await mergedPdf.embedPng(uint8);
            const dims = img.scale(1);
            const page = mergedPdf.addPage([dims.width, dims.height + 24]);
            page.drawImage(img, { x: 0, y: 0, width: dims.width, height: dims.height });
            const textWidth = headerFont.widthOfTextAtSize(displayName, headerFontSize);
            page.drawRectangle({ x: 0, y: dims.height, width: dims.width, height: 24, color: headerBg });
            page.drawText(displayName, { x: (dims.width - textWidth) / 2, y: dims.height + 7, size: headerFontSize, font: headerFont, color: headerColor });
            mergedCount++;
          }
        } catch (attErr) {
          // Error handled silently
        }
      }
      
      const finalPdfBytes = await mergedPdf.save();
      const finalBlob = new Blob([finalPdfBytes], { type: 'application/pdf' });
      await uploadSubmittalPdfToBlob(printSubmittalData.Id, finalBlob, pdfFileName);
      closePrintModal();
    } catch (err) {
      showNotification('Failed to generate PDF: ' + err.message, 'error');
    } finally {
      setPrintGenerating(false);
    }
  };
  
  const printSubmittal = async () => {
    if (!editedSubmittal?.Id) return;
    try {
      const headers = await getAuthHeaders();
      // Fetch full submittal data (with project info), documents (including removed) and attachments
      const [submittalRes, docsRes, attachmentsRes] = await Promise.all([
        fetch(`${SUBMITTALS_API}/${editedSubmittal.Id}`, { headers }),
        fetch(`${SUBMITTAL_DOCUMENTS_API}/by-submittal/${editedSubmittal.Id}?includeRemoved=true`, { headers }),
        fetch(`${SUBMITTAL_ATTACHMENTS_API}/${editedSubmittal.Id}`, { headers })
      ]);
      const fullSubmittal = submittalRes.ok ? await submittalRes.json() : editedSubmittal;
      const docs = docsRes.ok ? await docsRes.json() : [];
      const attachments = attachmentsRes.ok ? await attachmentsRes.json() : [];
      openPrintModal({ ...fullSubmittal, Documents: docs, Attachments: attachments });
    } catch (err) {
      openPrintModal(editedSubmittal);
    }
  };
  
  const handleGridPdfClick = async (submittalRow) => {
    try {
      const headers = await getAuthHeaders();
      // Fetch full submittal data (with project info), attachments and documents (including removed) for the print modal
      const [submittalRes, attachmentsRes, docsRes] = await Promise.all([
        fetch(`${SUBMITTALS_API}/${submittalRow.Id}`, { headers }),
        fetch(`${SUBMITTAL_ATTACHMENTS_API}/${submittalRow.Id}`, { headers }),
        fetch(`${SUBMITTAL_DOCUMENTS_API}/by-submittal/${submittalRow.Id}?includeRemoved=true`, { headers })
      ]);
      const fullSubmittal = submittalRes.ok ? await submittalRes.json() : submittalRow;
      const attachments = attachmentsRes.ok ? await attachmentsRes.json() : [];
      const docs = docsRes.ok ? await docsRes.json() : [];
      openPrintModal({ ...fullSubmittal, Attachments: attachments, Documents: docs });
    } catch (err) {
      openPrintModal(submittalRow);
    }
  };
  
  // PDF icon template for grid
  const pdfIconTemplate = (props) => (
    <div
      onClick={(e) => { e.stopPropagation(); handleGridPdfClick(props); }}
      style={{ cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}
      title={`Print ${formatSubmittalNumber(props.SubmittalNumber)} as PDF`}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ color: '#666' }}>
        <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
        <path d="M14 2V8H20L14 2Z" fill="currentColor"/>
        <text x="12" y="17" fontSize="6" fontWeight="bold" fill="currentColor" textAnchor="middle">PDF</text>
      </svg>
    </div>
  );

  // Save submittal from modal
  const saveSubmittalFromModal = async () => {
    if (!editedSubmittal) return;

    // Validation
    const isNew = !editedSubmittal.Id;
    if (!editedSubmittal.SubmittalType) {
      showNotification('Submittal Type is required', 'error');
      return;
    }
    if (!editedSubmittal.ContractSection) {
      showNotification('Contract Section is required', 'error');
      return;
    }
    if (!editedSubmittal.ParagraphName) {
      showNotification('Paragraph is required', 'error');
      return;
    }
    if (!editedSubmittal.Description) {
      showNotification('Description is required', 'error');
      return;
    }
    if (!editedSubmittal.ReviewIntent) {
      showNotification('Review Intent is required', 'error');
      return;
    }
    if (!editedSubmittal.FunctionId) {
      showNotification('Function is required', 'error');
      return;
    }

    // Validate Return Status change requires Return Status Date and Return Status By
    if (!isNew && editedSubmittal.ReturnStatusId !== selectedSubmittal.ReturnStatusId) {
      if (!editedSubmittal.ReturnStatusDate) {
        showNotification('Return Status Date is required when changing Return Status', 'error');
        return;
      }
      if (!editedSubmittal.ReturnStatusBy?.trim()) {
        showNotification('Return Status By is required when changing Return Status', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const url = isNew ? SUBMITTALS_API : `${SUBMITTALS_API}/${editedSubmittal.Id}`;
      const method = isNew ? 'POST' : 'PUT';

      let payload = { ...editedSubmittal };
      if (payload.BaselineRequiredDate != null) payload.BaselineRequiredDate = toWeekdayISO(payload.BaselineRequiredDate) ?? payload.BaselineRequiredDate;
      if (payload.ActualRequiredDate != null) payload.ActualRequiredDate = toWeekdayISO(payload.ActualRequiredDate) ?? payload.ActualRequiredDate;
      if (!isNew && selectedSubmittal) {
        const transmittedStatus = submittalStatusesRef.current.find(s => s.StatusName === 'Transmitted');
        const transmittedStatusId = transmittedStatus?.Id ?? null;
        const isTransmitted = transmittedStatusId != null && editedSubmittal.SubmittalStatusId === transmittedStatusId;
        if (!isTransmitted) {
          payload.ReturnStatusId = selectedSubmittal.ReturnStatusId;
          payload.ReturnStatus = selectedSubmittal.ReturnStatus;
          payload.ReturnStatusDate = selectedSubmittal.ReturnStatusDate;
          payload.ReturnStatusBy = selectedSubmittal.ReturnStatusBy;
          payload.ReturnStatusComments = selectedSubmittal.ReturnStatusComments;
        }
      }

      const response = await fetch(url, {
        method,
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${response.status}`);
      }

      showNotification(`Submittal ${isNew ? 'created' : 'updated'} successfully`, 'success');
      closeModal();
      await fetchItems();
    } catch (error) {
      showNotification(`Failed to save submittal: ${error.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Format date for display
  const formatDateDisplay = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', { year: 'numeric', month: '2-digit', day: '2-digit' });
  };

  // Handle data bound: fix template rendering, restore scroll and collapsed groups
  const handleDataBound = useCallback(() => {
    if (!gridRef.current) return;

    // Fix template rendering in grouped grid on first data load
    if (initialLoadRef.current) {
      initialLoadRef.current = false;
      setTimeout(() => {
        if (gridRef.current) {
          gridRef.current.refreshColumns();
        }
      }, 200);
    }

    // If we're in navigation mode (opened from Documents grid), re-expand the target submittal
    if (navigationModeRef.current && targetSubmittalIdRef.current) {
      setTimeout(() => {
        expandTargetSubmittal();
      }, 300);
      return;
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
  }, [expandTargetSubmittal]);

  // Detail template for showing documents assigned to a submittal
  const detailTemplate = (props) => {
    return <SubmittalDocumentsDetail submittalItemId={props.Id} />;
  };

  if (loading && itemsData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading submittals from database...</p>
        </div>
      </div>
    );
  }

  if (error && itemsData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to load submittals: {error}</p>
          <button onClick={fetchItems} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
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
        <div style={{
          display: 'flex', alignItems: 'center', gap: '10px',
          padding: '6px 12px', backgroundColor: '#f8f9fa',
          borderBottom: '1px solid #e0e0e0', fontSize: '13px', color: '#555'
        }}>
          <label
            onClick={() => setShowObsolete(prev => !prev)}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}
          >
            <div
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
            <span>Show Obsolete Submittals</span>
          </label>
        </div>
        <GridComponent
          ref={gridRef}
          dataSource={itemsData}
          height='100%'
          allowSorting={true}
          allowFiltering={true}
          filterSettings={filterSettings}
          allowGrouping={true}
          groupSettings={groupSettings}
          allowResizing={true}
          allowSelection={true}
          selectionSettings={{ type: 'Single' }}
          toolbar={toolbar}
          toolbarClick={handleToolbarClick}
          actionBegin={handleActionBegin}
          actionComplete={handleActionComplete}
          editSettings={editSettings}
          detailTemplate={detailTemplate}
          dataBound={handleDataBound}
          recordDoubleClick={handleRowClick}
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
              headerText='PDF'
              width='50'
              template={pdfIconTemplate}
              allowEditing={false}
              allowFiltering={false}
              allowSorting={false}
              textAlign='Center'
            />
            <ColumnDirective
              headerText='Status'
              width='90'
              template={combinedStatusTemplate}
              allowEditing={false}
              allowFiltering={false}
              textAlign='Center'
            />
            <ColumnDirective
              field='SubmittalType'
              headerText='Submittal Type'
              width='200'
              editType='dropdownedit'
              edit={submittalTypeEdit}
              validationRules={{ required: true }}
            />
            <ColumnDirective
              field='FunctionId'
              headerText='Function'
              width='180'
              editType='dropdownedit'
              edit={functionIdEdit}
              valueAccessor={functionNameAccessor}
              validationRules={{ required: true }}
            />
            <ColumnDirective
              field='SubmittalNumber'
              headerText='Submittal #'
              width='120'
              validationRules={{ required: true }}
            />
            <ColumnDirective
              field='ItemNumber'
              headerText='Item #'
              width='80'
              validationRules={{ required: true }}
            />
            <ColumnDirective
              field='SubmittalRevision'
              headerText='Submittal Revision'
              width='130'
              allowEditing={false}
            />
            <ColumnDirective
              field='ContractSection'
              headerText='Contract Section'
              width='250'
              editType='dropdownedit'
              edit={contractSectionEdit}
            />
            <ColumnDirective
              field='Description'
              headerText='Description'
              width='250'
              clipMode='EllipsisWithTooltip'
            />
            <ColumnDirective
              field='ParagraphName'
              headerText='Paragraph #'
              width='120'
              editType='dropdownedit'
              edit={paragraphEdit}
            />
            <ColumnDirective
              field='Priority'
              headerText='Priority'
              width='100'
              editType='dropdownedit'
            />
            <ColumnDirective
              field='BaselineRequiredDate'
              headerText='Baseline Required Date'
              width='160'
              type='date'
              format='yMd'
              textAlign='Right'
              editType='datepickeredit'
            />
            <ColumnDirective
              field='ActualRequiredDate'
              headerText='Replanned Required Date'
              width='150'
              type='date'
              format='yMd'
              textAlign='Right'
              editType='datepickeredit'
            />
            <ColumnDirective
              field='ReviewDueDate'
              headerText='Review Due'
              width='120'
              type='date'
              format='yMd'
              textAlign='Right'
              editType='datepickeredit'
            />
            <ColumnDirective
              field='ReturnStatusDate'
              headerText='Return Date'
              width='130'
              type='date'
              format='yMd'
              textAlign='Right'
              allowEditing={false}
            />
            <ColumnDirective
              field='ReturnStatusBy'
              headerText='Return By'
              width='130'
              allowEditing={false}
            />
            <ColumnDirective
              field='DateReleased'
              headerText='Date Released'
              width='130'
              type='date'
              format='yMd'
              textAlign='Right'
              allowEditing={false}
            />
            <ColumnDirective
              field='ReleasedBy'
              headerText='Released By'
              width='130'
              allowEditing={false}
            />
            <ColumnDirective
              field='DateRevised'
              headerText='Date Revised'
              width='130'
              type='date'
              format='yMd'
              textAlign='Right'
              allowEditing={false}
            />
            <ColumnDirective
              field='RevisedBy'
              headerText='Revised By'
              width='130'
              allowEditing={false}
            />
            <ColumnDirective
              field='TransmittedBy'
              headerText='Transmitted By'
              width='130'
              allowEditing={false}
            />
            <ColumnDirective
              field='Predecessor'
              headerText='Predecessor'
              width='120'
            />
            <ColumnDirective
              field='Lag'
              headerText='Lag'
              width='80'
              textAlign='Right'
            />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection, Group, DetailRow]} />
        </GridComponent>

        {/* Submittal Detail Modal */}
        {modalOpen && editedSubmittal && (
          <div className="submittal-modal-overlay" onClick={closeModal}>
            <div className={`submittal-modal${modalMaximized ? ' submittal-modal-maximized' : ''}`} onClick={(e) => e.stopPropagation()}>
              <div className="submittal-modal-window-btns">
                <button
                  className="submittal-modal-maximize"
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
                <button className="submittal-modal-close" onClick={closeModal}>&times;</button>
              </div>
              
              {notification && (
                <div className={`notification-banner modal-notification ${notification.type}`}>
                  <span>{notification.message}</span>
                  <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
                </div>
              )}

              <div className="submittal-modal-header">
                <span className="submittal-header-title">{selectedSubmittal?.SubmittalNumber || 'New Submittal'}</span>
              </div>

              <div className="submittal-modal-tabs">
                <button 
                  className={`tab-btn ${activeTab === 'submittal' ? 'active' : ''}`}
                  onClick={() => setActiveTab('submittal')}
                >
                  Section I - Submittal
                </button>
                <button 
                  className={`tab-btn ${activeTab === 'review' ? 'active' : ''}`}
                  onClick={() => setActiveTab('review')}
                >
                  Section II - Review/Response
                </button>
              </div>

              <div className="submittal-modal-content">
                {activeTab === 'submittal' && (
                  <div className="submittal-section-content">
                    {/* Section I: when status is not Pending (Released/Transmitted/Obsolete), only attachments, remarks, variance remain editable. */}
                    <div className="submittal-field-row">
                      <div className="submittal-field" style={{ flex: '0 0 13%' }}>
                        <label>Submittal Number</label>
                        <input 
                          type="text" 
                          value={selectedSubmittal?.Id ? (editedSubmittal?.SubmittalNumber || '') : 'Auto'} 
                          disabled
                          style={{ backgroundColor: '#f5f5f5', color: '#666' }}
                        />
                      </div>
                      <div className="submittal-field" style={{ flex: '0 0 22%' }}>
                        <label>Submittal Type <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                        <select 
                          value={editedSubmittal.SubmittalType || ''}
                          onChange={(e) => handleModalInputChange('SubmittalType', e.target.value)}
                          disabled={editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending'}
                          style={(editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? { backgroundColor: '#f5f5f5', color: '#666' } : {}}
                        >
                          <option value="">Select type</option>
                          {submittalTypesRef.current.map(t => (
                            <option key={t.Id} value={t.SubmittalType}>{t.SubmittalType}</option>
                          ))}
                        </select>
                      </div>
                      <div className="submittal-field" style={{ flex: '0 0 11%' }}>
                        <label>Item Number</label>
                        <input 
                          type="text"
                          value={editedSubmittal.ItemNumber || ''}
                          onChange={(e) => handleModalInputChange('ItemNumber', e.target.value)}
                          placeholder="Item #"
                          disabled={editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending'}
                          style={(editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? { backgroundColor: '#f5f5f5', color: '#666' } : {}}
                        />
                      </div>
                      <div className="submittal-field" style={{ flex: '0 0 8%' }}>
                        <label>Revision</label>
                        <input type="text" value={editedSubmittal.SubmittalRevision || '0'} disabled />
                      </div>
                      <div className="submittal-field" style={{ flex: '0 0 13%' }}>
                        <label>Priority</label>
                        <select 
                          value={editedSubmittal.Priority || 'Medium'}
                          onChange={(e) => handleModalInputChange('Priority', e.target.value)}
                          disabled={editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending'}
                          style={(editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? { backgroundColor: '#f5f5f5', color: '#666' } : {}}
                        >
                          {PRIORITY_OPTIONS.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Row: Contract Section | Paragraph */}
                    <div className="submittal-field-row">
                      <div className="submittal-field" style={{ flex: '0 0 50%' }}>
                        <label>Contract Section <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                        <select 
                          value={editedSubmittal.ContractSection || ''}
                          onChange={(e) => {
                            const sectionName = e.target.value;
                            handleModalInputChange('ContractSection', sectionName);
                            handleModalInputChange('ParagraphName', '');
                          }}
                          disabled={editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending'}
                          style={(editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? { backgroundColor: '#f5f5f5', color: '#666' } : {}}
                        >
                          <option value="">Select section</option>
                          {[...new Set(contractSectionsDataRef.current.map(cs => cs.SectionName).filter(Boolean))].sort().map(name => (
                            <option key={name} value={name}>{name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="submittal-field" style={{ flex: '0 0 50%' }}>
                        <label>Paragraph <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                        <select
                          value={editedSubmittal.ParagraphName || ''}
                          onChange={(e) => handleModalInputChange('ParagraphName', e.target.value)}
                          disabled={editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending'}
                          style={(editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? { backgroundColor: '#f5f5f5', color: '#666' } : {}}
                        >
                          <option value="">Select paragraph</option>
                          {contractSectionsDataRef.current
                            .filter(cs => cs.SectionName === editedSubmittal.ContractSection)
                            .sort((a, b) => (a.ParagraphName || '').localeCompare(b.ParagraphName || ''))
                            .map(cs => (
                              <option key={cs.Id} value={cs.ParagraphName}>{cs.ParagraphName}</option>
                            ))
                          }
                        </select>
                      </div>
                    </div>

                    {/* Description and Review Intent */}
                    <div className="submittal-field-row">
                      <div className="submittal-field" style={{ flex: '0 0 70%' }}>
                        <label>Description <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                        <input 
                          type="text"
                          value={editedSubmittal.Description || ''}
                          onChange={(e) => handleModalInputChange('Description', e.target.value)}
                          placeholder="Enter submittal description"
                          disabled={editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending'}
                          style={(editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? { backgroundColor: '#f5f5f5', color: '#666' } : {}}
                        />
                      </div>
                      <div className="submittal-field" style={{ flex: '0 0 30%' }}>
                        <label>Review Intent</label>
                        <select 
                          value={editedSubmittal.ReviewIntent || ''}
                          onChange={(e) => handleModalInputChange('ReviewIntent', e.target.value)}
                          disabled={editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending'}
                          style={(editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? { backgroundColor: '#f5f5f5', color: '#666' } : {}}
                        >
                          <option value="">Select intent</option>
                          {REVIEW_INTENT_OPTIONS.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Transmittal Information */}
                    <div className="submittal-review-divider">Transmittal Information</div>
                    <div className="submittal-field-row" style={{ alignItems: 'center', marginBottom: '10px' }}>
                      <div className="submittal-field" style={{ flex: '0 0 auto' }}>
                        <label
                          onClick={() => editedSubmittal?.SubmittalStatus === 'Pending' && setAutoTransmittalNumber(!autoTransmittalNumber)}
                          style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: (editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? 'default' : 'pointer', userSelect: 'none' }}
                        >
                          <div
                            style={{
                              width: '40px', height: '22px', borderRadius: '11px',
                              backgroundColor: autoTransmittalNumber ? '#1976d2' : '#ccc',
                              position: 'relative', transition: 'background 0.2s',
                              opacity: (editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? 0.5 : 1
                            }}
                          >
                            <div
                              style={{
                                width: '18px', height: '18px', borderRadius: '50%',
                                backgroundColor: '#fff', position: 'absolute', top: '2px',
                                left: autoTransmittalNumber ? '20px' : '2px', transition: 'left 0.2s',
                                boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                              }}
                            />
                          </div>
                          Auto Transmittal Number
                        </label>
                        {autoTransmittalNumber && editedSubmittal?.SubmittalStatus === 'Pending' && (
                          <span style={{ fontSize: '11px', color: '#666', marginLeft: '50px' }}>
                            Format: {editedSubmittal?.ContractSection || '[ContractSection]'}-{editedSubmittal?.ItemNumber || '[ItemNumber]'}-R{editedSubmittal?.SubmittalRevision ?? 0}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="submittal-field-row">
                      <div className="submittal-field">
                        <label>Transmittal Number {!autoTransmittalNumber && editedSubmittal?.SubmittalStatus !== 'Transmitted' && <span style={{ color: '#c62828', fontSize: '11px' }}> (required)</span>}</label>
                        <input 
                          type="text"
                          value={autoTransmittalNumber 
                            ? (editedSubmittal?.SubmittalStatus === 'Transmitted' 
                                ? (editedSubmittal.TransmittalNumber || '') 
                                : `${editedSubmittal?.ContractSection || ''}-${editedSubmittal?.ItemNumber || ''}-R${editedSubmittal?.SubmittalRevision ?? 0}`)
                            : (editedSubmittal.TransmittalNumber || '')}
                          onChange={(e) => handleModalInputChange('TransmittalNumber', e.target.value)}
                          placeholder={autoTransmittalNumber ? 'Auto-generated on transmit' : 'Enter transmittal number'}
                          disabled={(editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') || autoTransmittalNumber}
                          style={((editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') || autoTransmittalNumber) ? { backgroundColor: '#f5f5f5' } : {}}
                        />
                        {!autoTransmittalNumber && editedSubmittal?.SubmittalStatus !== 'Pending' && (
                          <span style={{ fontSize: '11px', color: '#888' }}>Transmittal number can only be set when status is Pending.</span>
                        )}
                      </div>
                      <div className="submittal-field">
                        <label>Date Transmitted</label>
                        <input 
                          type="text"
                          value={editedSubmittal.DateTransmitted ? new Date(editedSubmittal.DateTransmitted).toLocaleDateString() : 'Auto (on transmit)'}
                          disabled
                          style={{ backgroundColor: '#f5f5f5', color: editedSubmittal.DateTransmitted ? '#333' : '#999' }}
                        />
                      </div>
                      <div className="submittal-field">
                        <label>Transmitted By</label>
                        <input 
                          type="text"
                          value={editedSubmittal.TransmittedBy || 'Auto (on transmit)'}
                          disabled
                          style={{ backgroundColor: '#f5f5f5', color: editedSubmittal.TransmittedBy ? '#333' : '#999' }}
                        />
                      </div>
                      <div className="submittal-field">
                        <label>Review Due Date</label>
                        <input 
                          type="text"
                          value={editedSubmittal.ReviewDueDate ? new Date(editedSubmittal.ReviewDueDate).toLocaleDateString() : 'Auto (on transmit)'}
                          disabled
                          style={{ backgroundColor: '#f5f5f5', color: editedSubmittal.ReviewDueDate ? '#333' : '#999' }}
                        />
                      </div>
                    </div>

                    {/* Row: Function | Baseline Required Date | Replanned Required Date */}
                    <div className="submittal-field-row">
                      <div className="submittal-field" style={{ flex: '1 1 0' }}>
                        <label>Function <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                        <select
                          value={editedSubmittal.FunctionId || ''}
                          onChange={(e) => handleModalInputChange('FunctionId', e.target.value ? parseInt(e.target.value) : null)}
                          disabled={editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending'}
                          style={(editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? { backgroundColor: '#f5f5f5', color: '#666' } : {}}
                        >
                          <option value="">Select function</option>
                          {functionsRef.current.filter(f => f.Status === 'Active').map(f => (
                            <option key={f.Id} value={f.Id}>{f.FunctionName}</option>
                          ))}
                        </select>
                      </div>
                      <div className="submittal-field" style={{ flex: '1 1 0' }}>
                        <label>Baseline Required Date</label>
                        <input 
                          type="date"
                          value={editedSubmittal.BaselineRequiredDate ? new Date(editedSubmittal.BaselineRequiredDate).toISOString().split('T')[0] : ''}
                          onChange={(e) => handleModalInputChange('BaselineRequiredDate', e.target.value || null)}
                          disabled={editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending'}
                          style={(editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? { backgroundColor: '#f5f5f5', color: '#666' } : {}}
                        />
                      </div>
                      <div className="submittal-field" style={{ flex: '1 1 0' }}>
                        <label>Replanned Required Date</label>
                        <input 
                          type="date"
                          value={editedSubmittal.ActualRequiredDate ? new Date(editedSubmittal.ActualRequiredDate).toISOString().split('T')[0] : ''}
                          onChange={(e) => handleModalInputChange('ActualRequiredDate', e.target.value || null)}
                          disabled={editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending'}
                          style={(editedSubmittal?.SubmittalStatus && editedSubmittal.SubmittalStatus !== 'Pending') ? { backgroundColor: '#f5f5f5', color: '#666' } : {}}
                        />
                      </div>
                    </div>

                    {/* Variance Toggle and Remarks */}
                    <div className="submittal-review-divider">Variance</div>
                    <div className="submittal-field-row" style={{ alignItems: 'center' }}>
                      <div className="submittal-field" style={{ flex: '0 0 auto' }}>
                        <label
                          onClick={() => handleModalInputChange('HasVariance', !editedSubmittal.HasVariance)}
                          style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', userSelect: 'none' }}
                        >
                          <div
                            style={{
                              width: '40px', height: '22px', borderRadius: '11px',
                              backgroundColor: editedSubmittal.HasVariance ? '#1976d2' : '#ccc',
                              position: 'relative', cursor: 'pointer',
                              transition: 'background-color 0.2s'
                            }}
                          >
                            <div style={{
                              width: '18px', height: '18px', borderRadius: '50%',
                              backgroundColor: '#fff', position: 'absolute',
                              top: '2px', left: editedSubmittal.HasVariance ? '20px' : '2px',
                              transition: 'left 0.2s',
                              boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                            }} />
                          </div>
                          <span style={{ fontSize: '13px', color: '#333' }}>Has Variance</span>
                        </label>
                      </div>
                    </div>
                    {editedSubmittal.HasVariance && (
                      <div className="submittal-field">
                        <label>Variance Remarks</label>
                        <RichTextPreview
                          value={editedSubmittal.VarianceRemarks}
                          label="Variance Remarks"
                          onExpand={() => setEditorPanel({ open: true, field: 'VarianceRemarks', label: 'Variance Remarks' })}
                        />
                      </div>
                    )}

                    {/* Submittal Remarks */}
                    <div className="submittal-review-divider">Remarks</div>
                    <div className="submittal-field">
                      <label>Submittal Remarks</label>
                      <RichTextPreview
                        value={editedSubmittal.Remarks}
                        label="Submittal Remarks"
                        onExpand={() => setEditorPanel({ open: true, field: 'Remarks', label: 'Submittal Remarks' })}
                      />
                    </div>

                    {/* Attachments from Submittal (Requestor) */}
                    <div className="submittal-review-divider">Attachments</div>
                    {renderAttachmentGrid('Submittal')}

                    {/* Documents in Submittal */}
                    <div className="submittal-review-divider">Documents</div>
                    {selectedSubmittal?.Id && (
                      <SubmittalDocumentsSection submittalItemId={selectedSubmittal.Id} revision={selectedSubmittal.SubmittalRevision || 0} />
                    )}
                  </div>
                )}

                {activeTab === 'review' && (
                  <div className="submittal-section-content">
                    {/* Return Status Section - only editable when submittal workflow status is Transmitted (by Id) */}
                    {(() => {
                      const transmittedStatus = submittalStatusesRef.current.find(s => s.StatusName === 'Transmitted');
                      const transmittedStatusId = transmittedStatus?.Id ?? null;
                      const isTransmitted = transmittedStatusId != null && editedSubmittal.SubmittalStatusId === transmittedStatusId;
                      const returnStatusChanged = selectedSubmittal?.Id && editedSubmittal.ReturnStatusId !== selectedSubmittal.ReturnStatusId;
                      return (
                        <>
                          {!isTransmitted && (
                            <div className="submittal-field" style={{ marginBottom: '12px', padding: '10px', background: '#fff3e0', borderRadius: '4px', fontSize: '13px', color: '#e65100' }}>
                              Return status can only be set when the submittal status is <strong>Transmitted</strong>. Current status is determined by the workflow status above.
                            </div>
                          )}
                          <div className="submittal-field-row">
                            <div className="submittal-field" style={{ flex: '0 0 50%' }}>
                              <label>Return Status</label>
                              <select 
                                value={editedSubmittal.ReturnStatusId || ''}
                                onChange={(e) => {
                                  const selectedId = e.target.value ? parseInt(e.target.value, 10) : null;
                                  const selectedStatus = returnStatusesRef.current.find(s => s.Id === selectedId);
                                  setEditedSubmittal(prev => ({
                                    ...prev,
                                    ReturnStatusId: selectedId,
                                    ReturnStatus: selectedStatus?.StatusName || ''
                                  }));
                                }}
                                disabled={!isTransmitted}
                                style={!isTransmitted ? { backgroundColor: '#f5f5f5', cursor: 'not-allowed' } : {}}
                              >
                                <option value="">Select status</option>
                                {returnStatusesRef.current.map(s => (
                                  <option key={s.Id} value={s.Id}>{s.StatusName}</option>
                                ))}
                              </select>
                            </div>
                            <div className="submittal-field" style={{ flex: '0 0 50%' }}>
                              <label>
                                Return Status Date
                                {returnStatusChanged && <span style={{ color: '#c62828', fontSize: '11px' }}> (required)</span>}
                              </label>
                              <input 
                                type="date"
                                value={editedSubmittal.ReturnStatusDate ? editedSubmittal.ReturnStatusDate.split('T')[0] : ''}
                                onChange={(e) => handleModalInputChange('ReturnStatusDate', e.target.value || null)}
                                disabled={!isTransmitted}
                                style={!isTransmitted ? { backgroundColor: '#f5f5f5', cursor: 'not-allowed' } : {}}
                              />
                            </div>
                          </div>

                          {/* Return Status By */}
                          <div className="submittal-field-row">
                            <div className="submittal-field">
                              <label>
                                Return Status By
                                {returnStatusChanged && <span style={{ color: '#c62828', fontSize: '11px' }}> (required)</span>}
                              </label>
                              <input 
                                type="text"
                                value={editedSubmittal.ReturnStatusBy || ''}
                                onChange={(e) => handleModalInputChange('ReturnStatusBy', e.target.value)}
                                placeholder="Reviewer name"
                                disabled={!isTransmitted}
                                style={!isTransmitted ? { backgroundColor: '#f5f5f5', cursor: 'not-allowed' } : {}}
                              />
                            </div>
                          </div>
                        </>
                      );
                    })()}

                    {/* Response Comments */}
                    <div className="submittal-field">
                      <label>Review Comments / Response</label>
                      <RichTextPreview
                        value={editedSubmittal.ReturnStatusComments}
                        label="Review Comments"
                        onExpand={() => setEditorPanel({ open: true, field: 'ReturnStatusComments', label: 'Review Comments / Response' })}
                      />
                    </div>

                    {/* Attachments from Responder */}
                    <div className="submittal-review-divider">Attachments</div>
                    {renderAttachmentGrid('Response')}
                  </div>
                )}
              </div>

              {/* Tracking: Last modified by / when */}
              {selectedSubmittal?.Id && (
                <div style={{ padding: '0 20px 12px 20px' }}>
                  <div className="submittal-field-row">
                    <div className="submittal-field">
                      <label style={{ fontSize: '11px', color: '#888' }}>Last Modified By</label>
                      <input type="text" value={editedSubmittal.ModifiedBy || ''} disabled style={{ fontSize: '12px', color: '#888', background: '#f5f5f5' }} />
                    </div>
                    <div className="submittal-field">
                      <label style={{ fontSize: '11px', color: '#888' }}>Last Modified Date</label>
                      <input type="text" value={editedSubmittal.ModifiedDate ? formatDateDisplay(editedSubmittal.ModifiedDate) : ''} disabled style={{ fontSize: '12px', color: '#888', background: '#f5f5f5' }} />
                    </div>
                  </div>
                </div>
              )}

              <div className="submittal-modal-footer">
                {selectedSubmittal?.Id && (
                  <>
                    <button className="print-btn" onClick={printSubmittal} title="Print Submittal as PDF">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M19 8H5C3.34 8 2 9.34 2 11V17H6V21H18V17H22V11C22 9.34 20.66 8 19 8ZM16 19H8V14H16V19ZM19 12C18.45 12 18 11.55 18 11C18 10.45 18.45 10 19 10C19.55 10 20 10.45 20 11C20 11.55 19.55 12 19 12ZM18 3H6V7H18V3Z"/>
                      </svg>
                      Print PDF
                    </button>
                    <button 
                      className="action-btn release-btn" 
                      onClick={handleReleaseSubmittal} 
                      title="Release Submittal"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                      </svg>
                      Release
                    </button>
                    <button className="action-btn revise-btn" onClick={handleReviseSubmittal} title="Revise Submittal">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z"/>
                      </svg>
                      Revise
                    </button>
                    <button 
                      className="action-btn" 
                      onClick={handleCancelRevision} 
                      title="Cancel Revision"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12.5 6.9c1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-.53.12-1.03.3-1.48.54l1.47 1.47c.41-.17.91-.27 1.51-.27zM5.33 4.06L4.06 5.33 7.5 8.77c0 2.08 1.56 3.22 3.91 3.91l3.51 3.51c-.34.49-1.05.91-2.42.91-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c.96-.18 1.83-.55 2.46-1.12l2.22 2.22 1.27-1.27L5.33 4.06z"/>
                      </svg>
                      Cancel Revision
                    </button>
                    <button className="action-btn transmit-btn" onClick={handleTransmitSubmittal} title="Transmit Submittal">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
                      </svg>
                      Transmit
                    </button>
                    {editedSubmittal?.SubmittalStatus === 'Pending' && (editedSubmittal?.SubmittalRevision ?? 0) === 0 && (
                      <button
                        className="action-btn"
                        onClick={handleDeleteSubmittal}
                        title="Delete Submittal (only when Pending and revision 0)"
                        style={{ backgroundColor: '#c62828', color: '#fff' }}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                        </svg>
                        Delete
                      </button>
                    )}
                  </>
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
                  onClick={saveSubmittalFromModal}
                  disabled={saving}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"></path>
                    <polyline points="17 21 17 13 7 13 7 21"></polyline>
                    <polyline points="7 3 7 8 15 8"></polyline>
                  </svg>
                  {saving ? 'Saving...' : (selectedSubmittal?.Id ? 'Save' : 'Create')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Rich Text Full Editor Modal */}
        {editorPanel.open && editedSubmittal && (
          <SubmittalRichTextEditorModal
            isOpen={editorPanel.open}
            label={editorPanel.label}
            value={editedSubmittal[editorPanel.field] || ''}
            onChange={(val) => handleModalInputChange(editorPanel.field, val)}
            onClose={() => setEditorPanel({ open: false, field: null, label: '' })}
          />
        )}

        {/* Print Options Modal */}
        {printModalOpen && printSubmittalData && (() => {
          const subAtts = printOrderedAttachments.filter(a => a.AttachmentType === 'Submittal');
          const respAtts = printOrderedAttachments.filter(a => a.AttachmentType === 'Response');
          const renderPrintAttRow = (att) => {
            const globalIdx = printOrderedAttachments.findIndex(a => a.Id === att.Id);
            return (
              <div key={att.Id} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '5px 0', borderBottom: '1px solid #f5f5f5' }}>
                <input
                  type="checkbox"
                  checked={printSelectedAttachments.includes(att.Id)}
                  onChange={() => togglePrintAttachmentSelection(att.Id)}
                  style={{ width: '15px', height: '15px', accentColor: '#1976d2', flexShrink: 0 }}
                />
                <svg width="14" height="14" viewBox="0 0 24 24" fill="#666" style={{ flexShrink: 0 }}>
                  <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2ZM16 18H8V16H16V18ZM16 14H8V12H16V14ZM13 9V3.5L18.5 9H13Z"/>
                </svg>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '13px' }}>
                  {att.FileName}
                </span>
                <button
                  onClick={() => movePrintAttachment(globalIdx, -1)}
                  disabled={globalIdx === 0}
                  title="Move up"
                  style={{
                    border: 'none', background: 'none', cursor: globalIdx === 0 ? 'default' : 'pointer',
                    opacity: globalIdx === 0 ? 0.25 : 0.7, padding: '2px', lineHeight: 1, fontSize: '16px', color: '#333'
                  }}
                >&#9650;</button>
                <button
                  onClick={() => movePrintAttachment(globalIdx, 1)}
                  disabled={globalIdx === printOrderedAttachments.length - 1}
                  title="Move down"
                  style={{
                    border: 'none', background: 'none', cursor: globalIdx === printOrderedAttachments.length - 1 ? 'default' : 'pointer',
                    opacity: globalIdx === printOrderedAttachments.length - 1 ? 0.25 : 0.7, padding: '2px', lineHeight: 1, fontSize: '16px', color: '#333'
                  }}
                >&#9660;</button>
              </div>
            );
          };
          return (
          <div className="submittal-modal-overlay" style={{ zIndex: 1100 }} onClick={closePrintModal}>
            <div className="submittal-modal submittal-modal-compact" onClick={(e) => e.stopPropagation()}>
              {notification && (
                <div className={`notification-banner modal-notification ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                  <span>{notification.message}</span>
                  <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
                </div>
              )}
              <div className="submittal-modal-window-btns">
                <button className="submittal-modal-close" onClick={closePrintModal}>&times;</button>
              </div>
              <div className="submittal-modal-header">
                <h2 style={{ margin: 0, fontSize: '16px' }}>
                  Print {formatSubmittalNumber(printSubmittalData.SubmittalNumber)} — Include Attachments
                </h2>
              </div>
              <div style={{ padding: '16px 20px' }}>
                {printOrderedAttachments.length === 0 ? (
                  <p style={{ color: '#888', margin: '8px 0' }}>No attachments available for this Submittal.</p>
                ) : (
                  <>
                    <div style={{ marginBottom: '12px', paddingBottom: '8px', borderBottom: '1px solid #eee', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '13px' }}>
                        <input
                          type="checkbox"
                          checked={printSelectedAttachments.length === printOrderedAttachments.length}
                          onChange={toggleAllPrintAttachments}
                          style={{ width: '16px', height: '16px', accentColor: '#1976d2' }}
                        />
                        Select All ({printOrderedAttachments.length})
                      </label>
                      <span style={{ fontSize: '11px', color: '#999' }}>Use arrows to reorder</span>
                    </div>

                    {/* Submittal (Requestor) Attachments */}
                    {subAtts.length > 0 && (
                      <div style={{ marginBottom: '12px' }}>
                        <div style={{
                          fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px',
                          color: '#1976d2', padding: '6px 0 4px', borderBottom: '2px solid #1976d2', marginBottom: '4px'
                        }}>
                          Submittal Attachments ({subAtts.length})
                        </div>
                        {subAtts.map(renderPrintAttRow)}
                      </div>
                    )}

                    {/* Responder Attachments */}
                    {respAtts.length > 0 && (
                      <div>
                        <div style={{
                          fontSize: '11px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px',
                          color: '#e65100', padding: '6px 0 4px', borderBottom: '2px solid #e65100', marginBottom: '4px'
                        }}>
                          Responder Attachments ({respAtts.length})
                        </div>
                        {respAtts.map(renderPrintAttRow)}
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="submittal-modal-footer">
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

        {/* Revise Options Modal */}
        {reviseModalOpen && (
          <div className="submittal-modal-overlay" style={{ zIndex: 1100 }} onClick={() => setReviseModalOpen(false)}>
            <div className="submittal-modal submittal-modal-compact" onClick={(e) => e.stopPropagation()}>
              {notification && (
                <div className={`notification-banner modal-notification ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                  <span>{notification.message}</span>
                  <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
                </div>
              )}
              <div className="submittal-modal-window-btns">
                <button className="submittal-modal-close" onClick={() => setReviseModalOpen(false)}>&times;</button>
              </div>
              <div className="submittal-modal-header">
                <h2 style={{ margin: 0, fontSize: '16px' }}>
                  Revision Options
                </h2>
              </div>
              <div style={{ padding: '20px' }}>
                <p style={{ margin: '0 0 16px 0', color: '#666', fontSize: '13px' }}>
                  Select which fields to carry over to the new revision:
                </p>
                
                {/* Submittal Remarks Toggle */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #eee' }}>
                  <span style={{ fontSize: '14px', color: '#333' }}>Submittal Remarks</span>
                  <div
                    onClick={() => setReviseOptions(prev => ({ ...prev, copyRemarks: !prev.copyRemarks }))}
                    style={{
                      width: '44px', height: '24px', borderRadius: '12px',
                      backgroundColor: reviseOptions.copyRemarks ? '#1976d2' : '#ccc',
                      position: 'relative', cursor: 'pointer',
                      transition: 'background-color 0.2s'
                    }}
                  >
                    <div style={{
                      width: '20px', height: '20px', borderRadius: '50%',
                      backgroundColor: '#fff', position: 'absolute',
                      top: '2px', left: reviseOptions.copyRemarks ? '22px' : '2px',
                      transition: 'left 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                    }} />
                  </div>
                </div>

                {/* Review Intent Toggle */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #eee' }}>
                  <span style={{ fontSize: '14px', color: '#333' }}>Review Intent</span>
                  <div
                    onClick={() => setReviseOptions(prev => ({ ...prev, copyReviewIntent: !prev.copyReviewIntent }))}
                    style={{
                      width: '44px', height: '24px', borderRadius: '12px',
                      backgroundColor: reviseOptions.copyReviewIntent ? '#1976d2' : '#ccc',
                      position: 'relative', cursor: 'pointer',
                      transition: 'background-color 0.2s'
                    }}
                  >
                    <div style={{
                      width: '20px', height: '20px', borderRadius: '50%',
                      backgroundColor: '#fff', position: 'absolute',
                      top: '2px', left: reviseOptions.copyReviewIntent ? '22px' : '2px',
                      transition: 'left 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                    }} />
                  </div>
                </div>

                {/* Variance Section - Only show if current submittal has variance */}
                {editedSubmittal?.HasVariance && (
                  <>
                    <div style={{ marginTop: '16px', marginBottom: '8px', fontSize: '13px', fontWeight: 600, color: '#666', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      Variance
                    </div>
                    
                    {/* Has Variance Toggle */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #eee' }}>
                      <span style={{ fontSize: '14px', color: '#333' }}>Keep Variance Toggle</span>
                      <div
                        onClick={() => setReviseOptions(prev => ({ 
                          ...prev, 
                          copyVariance: !prev.copyVariance,
                          // If turning off variance, also turn off variance remarks
                          copyVarianceRemarks: !prev.copyVariance ? prev.copyVarianceRemarks : false
                        }))}
                        style={{
                          width: '44px', height: '24px', borderRadius: '12px',
                          backgroundColor: reviseOptions.copyVariance ? '#1976d2' : '#ccc',
                          position: 'relative', cursor: 'pointer',
                          transition: 'background-color 0.2s'
                        }}
                      >
                        <div style={{
                          width: '20px', height: '20px', borderRadius: '50%',
                          backgroundColor: '#fff', position: 'absolute',
                          top: '2px', left: reviseOptions.copyVariance ? '22px' : '2px',
                          transition: 'left 0.2s',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                        }} />
                      </div>
                    </div>

                    {/* Variance Remarks Toggle - Only enabled if copyVariance is true */}
                    <div style={{ 
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #eee',
                      opacity: reviseOptions.copyVariance ? 1 : 0.5
                    }}>
                      <span style={{ fontSize: '14px', color: '#333', paddingLeft: '16px' }}>Copy Variance Remarks</span>
                      <div
                        onClick={() => reviseOptions.copyVariance && setReviseOptions(prev => ({ ...prev, copyVarianceRemarks: !prev.copyVarianceRemarks }))}
                        style={{
                          width: '44px', height: '24px', borderRadius: '12px',
                          backgroundColor: reviseOptions.copyVarianceRemarks && reviseOptions.copyVariance ? '#1976d2' : '#ccc',
                          position: 'relative', cursor: reviseOptions.copyVariance ? 'pointer' : 'not-allowed',
                          transition: 'background-color 0.2s'
                        }}
                      >
                        <div style={{
                          width: '20px', height: '20px', borderRadius: '50%',
                          backgroundColor: '#fff', position: 'absolute',
                          top: '2px', left: (reviseOptions.copyVarianceRemarks && reviseOptions.copyVariance) ? '22px' : '2px',
                          transition: 'left 0.2s',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                        }} />
                      </div>
                    </div>
                  </>
                )}
              </div>
              
              <div className="submittal-modal-footer">
                <div style={{ flex: 1 }}></div>
                <button className="cancel-btn" onClick={() => setReviseModalOpen(false)}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                  Cancel
                </button>
                <button className="action-btn revise-btn" onClick={performRevision}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z"/>
                  </svg>
                  Confirm Revise
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Cancel Revision Confirmation Modal */}
        {cancelRevisionModalOpen && cancelRevisionInfo && (
          <div className="submittal-modal-overlay" style={{ zIndex: 1100 }} onClick={() => setCancelRevisionModalOpen(false)}>
            <div className="submittal-modal submittal-modal-compact" onClick={(e) => e.stopPropagation()}>
              {notification && (
                <div className={`notification-banner modal-notification ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                  <span>{notification.message}</span>
                  <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
                </div>
              )}
              <div className="submittal-modal-window-btns">
                <button className="submittal-modal-close" onClick={() => setCancelRevisionModalOpen(false)}>&times;</button>
              </div>
              <div className="submittal-modal-header" style={{ backgroundColor: '#ffebee' }}>
                <h2 style={{ margin: 0, fontSize: '16px', color: '#c62828' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="#c62828" style={{ verticalAlign: 'middle', marginRight: '8px' }}>
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>
                  </svg>
                  {cancelRevisionInfo?.type === 'delete' ? 'Delete Submittal' : 'Cancel Revision'}
                </h2>
              </div>
              <div style={{ padding: '20px' }}>
                {cancelRevisionInfo.canCancel ? (
                  <>
                    <p style={{ margin: '0 0 16px 0', color: '#333', fontSize: '14px' }}>
                      {cancelRevisionInfo.type === 'delete' ? (
                        <>Are you sure you want to <strong>permanently delete</strong> this submittal?</>
                      ) : (
                        <>
                          Are you sure you want to cancel <strong>Revision {cancelRevisionInfo.currentRevision}</strong>?
                          {cancelRevisionInfo.currentStatus && (
                            <span style={{ color: '#666' }}> (Current status: {cancelRevisionInfo.currentStatus})</span>
                          )}
                        </>
                      )}
                    </p>
                    
                    {/* Warning for in-place revisions (data loss) */}
                    {cancelRevisionInfo.warning && (
                      <div style={{ backgroundColor: '#ffebee', padding: '12px', borderRadius: '6px', marginBottom: '16px', border: '1px solid #ffcdd2' }}>
                        <p style={{ margin: '0 0 8px 0', color: '#c62828', fontSize: '13px', fontWeight: 600 }}>
                          ⚠️ Data Loss Warning
                        </p>
                        <p style={{ margin: 0, color: '#333', fontSize: '13px' }}>
                          {cancelRevisionInfo.warning}
                        </p>
                      </div>
                    )}
                    
                    <div style={{ backgroundColor: '#fff3e0', padding: '12px', borderRadius: '6px', marginBottom: '16px' }}>
                      <p style={{ margin: '0 0 8px 0', color: '#e65100', fontSize: '13px', fontWeight: 600 }}>
                        This action will:
                      </p>
                      <ul style={{ margin: 0, paddingLeft: '20px', color: '#333', fontSize: '13px' }}>
                        {cancelRevisionInfo.type === 'delete' ? (
                          <>
                            <li>Permanently delete this submittal</li>
                            <li>Remove all document links and attachments</li>
                          </>
                        ) : cancelRevisionInfo.type === 'transmitted' ? (
                          <>
                            <li>Delete the current revision (Rev {cancelRevisionInfo.currentRevision}) and its record</li>
                            <li>Remove {cancelRevisionInfo.documentCount} document link(s) from this revision</li>
                            <li>Restore the previous revision (Rev {cancelRevisionInfo.previousRevision}) to "{cancelRevisionInfo.previousStatus}" status</li>
                          </>
                        ) : (
                          <>
                            <li>Revert to Revision {cancelRevisionInfo.previousRevision}</li>
                            <li>Set status back to "{cancelRevisionInfo.previousStatus}"</li>
                          </>
                        )}
                      </ul>
                    </div>
                    
                    {cancelRevisionInfo.type === 'transmitted' && cancelRevisionInfo.attachmentCount > 0 && (
                      <div style={{ backgroundColor: '#fce4ec', padding: '12px', borderRadius: '6px', marginBottom: '16px' }}>
                        <p style={{ margin: 0, color: '#c62828', fontSize: '13px' }}>
                          <strong>Warning:</strong> {cancelRevisionInfo.attachmentCount} attachment(s) will also be deleted.
                        </p>
                      </div>
                    )}
                    
                    <p style={{ margin: 0, color: '#666', fontSize: '12px', fontStyle: 'italic' }}>
                      This action cannot be undone.
                    </p>
                  </>
                ) : (
                  <>
                    <div style={{ backgroundColor: '#ffebee', padding: '12px', borderRadius: '6px', marginBottom: '16px' }}>
                      <p style={{ margin: 0, color: '#c62828', fontSize: '13px' }}>
                        <strong>Cannot Cancel Revision</strong>
                      </p>
                      <p style={{ margin: '8px 0 0 0', color: '#333', fontSize: '13px' }}>
                        {cancelRevisionInfo.reason}
                      </p>
                    </div>
                  </>
                )}
              </div>
              
              <div className="submittal-modal-footer">
                <div style={{ flex: 1 }}></div>
                <button className="cancel-btn" onClick={() => { setCancelRevisionModalOpen(false); setCancelRevisionInfo(null); }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                  {cancelRevisionInfo.canCancel ? 'Keep Revision' : 'Close'}
                </button>
                {cancelRevisionInfo.canCancel && (
                  <button className="action-btn" onClick={performCancelRevision}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      {cancelRevisionInfo.type === 'delete' ? (
                        <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                      ) : (
                        <path d="M5.33 4.06L4.06 5.33 7.5 8.77c0 2.08 1.56 3.22 3.91 3.91l3.51 3.51c-.34.49-1.05.91-2.42.91-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c.96-.18 1.83-.55 2.46-1.12l2.22 2.22 1.27-1.27L5.33 4.06z"/>
                      )}
                    </svg>
                    {cancelRevisionInfo.type === 'delete' ? 'Delete Submittal' : 'Confirm Cancel'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Identical Submittal Confirmation Modal */}
        {identicalConfirmModalOpen && identicalConfirmInfo && (
          <div className="submittal-modal-overlay" style={{ zIndex: 1100 }} onClick={handleCancelIdenticalConfirm}>
            <div className="submittal-modal submittal-modal-compact" onClick={(e) => e.stopPropagation()}>
              {notification && (
                <div className={`notification-banner modal-notification ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                  <span>{notification.message}</span>
                  <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
                </div>
              )}
              <div className="submittal-modal-window-btns">
                <button className="submittal-modal-close" onClick={handleCancelIdenticalConfirm}>&times;</button>
              </div>
              <div className="submittal-modal-header" style={{ backgroundColor: '#fff3e0' }}>
                <h2 style={{ margin: 0, fontSize: '16px', color: '#e65100' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="#e65100" style={{ verticalAlign: 'middle', marginRight: '8px' }}>
                    <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>
                  </svg>
                  Confirm {identicalConfirmInfo.action === 'release' ? 'Release' : 'Transmit'}
                </h2>
              </div>
              <div style={{ padding: '20px' }}>
                <p style={{ margin: '0 0 16px 0', color: '#333', fontSize: '14px' }}>
                  {identicalConfirmInfo.message}
                </p>
                <div style={{ backgroundColor: '#fff3e0', padding: '12px', borderRadius: '6px', marginBottom: '16px', border: '1px solid #ffe0b2' }}>
                  <p style={{ margin: 0, color: '#e65100', fontSize: '13px' }}>
                    <strong>Note:</strong> This submittal appears identical to the previous revision. Are you sure you want to proceed?
                  </p>
                </div>
              </div>
              
              <div className="submittal-modal-footer">
                <div style={{ flex: 1 }}></div>
                <button className="cancel-btn" onClick={handleCancelIdenticalConfirm}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                  Cancel
                </button>
                {identicalConfirmInfo.action === 'release' ? (
                  <button className="action-btn release-btn" onClick={handleConfirmIdenticalSubmittal}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                    </svg>
                    Release Anyway
                  </button>
                ) : (
                  <button className="action-btn transmit-btn" onClick={handleConfirmIdenticalSubmittal}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/>
                    </svg>
                    Transmit Anyway
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Copy Submittal Modal */}
        {copyModalOpen && copySource && (
          <div className="submittal-modal-overlay" style={{ zIndex: 1100 }} onClick={() => setCopyModalOpen(false)}>
            <div className="submittal-modal submittal-modal-compact" onClick={(e) => e.stopPropagation()}>
              {notification && (
                <div className={`notification-banner modal-notification ${notification.type}`} style={{ margin: 0, borderRadius: '8px 8px 0 0' }}>
                  <span>{notification.message}</span>
                  <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
                </div>
              )}
              <div className="submittal-modal-window-btns">
                <button className="submittal-modal-close" onClick={() => setCopyModalOpen(false)}>&times;</button>
              </div>
              <div className="submittal-modal-header">
                <h2 style={{ margin: 0, fontSize: '16px' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" style={{ verticalAlign: 'middle', marginRight: '8px' }}>
                    <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>
                  </svg>
                  Copy Submittal — {copySource.SubmittalNumber}
                </h2>
              </div>
              <div style={{ padding: '16px 20px' }}>
                <p style={{ margin: '0 0 16px 0', color: '#666', fontSize: '13px' }}>
                  Creating a new submittal based on <strong>{copySource.SubmittalNumber}</strong> (Item: {copySource.ItemNumber}).
                </p>

                {/* Contract Section */}
                <div className="submittal-field" style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Contract Section</label>
                  <select
                    value={copyFields.ContractSection}
                    onChange={(e) => {
                      const newSection = e.target.value;
                      const paragraphs = contractSectionsDataRef.current
                        .filter(cs => cs.SectionName === newSection)
                        .map(cs => cs.ParagraphName)
                        .filter(Boolean);
                      const firstPara = paragraphs[0] || '';
                      const match = contractSectionsDataRef.current.find(
                        cs => cs.SectionName === newSection && cs.ParagraphName === firstPara
                      );
                      setCopyFields(prev => ({
                        ...prev,
                        ContractSection: newSection,
                        ParagraphName: firstPara,
                        ParagraphDescription: match?.ParagraphDescription || '',
                      }));
                    }}
                    style={{ width: '100%', padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid #ccc' }}
                  >
                    <option value="">Select section</option>
                    {contractSectionsRef.current.map(sec => (
                      <option key={sec} value={sec}>{sec}</option>
                    ))}
                  </select>
                </div>

                {/* Paragraph */}
                <div className="submittal-field" style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Paragraph</label>
                  <select
                    value={copyFields.ParagraphName}
                    onChange={(e) => {
                      const para = e.target.value;
                      const match = contractSectionsDataRef.current.find(
                        cs => cs.SectionName === copyFields.ContractSection && cs.ParagraphName === para
                      );
                      setCopyFields(prev => ({
                        ...prev,
                        ParagraphName: para,
                        ParagraphDescription: match?.ParagraphDescription || '',
                      }));
                    }}
                    style={{ width: '100%', padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid #ccc' }}
                  >
                    <option value="">Select paragraph</option>
                    {contractSectionsDataRef.current
                      .filter(cs => cs.SectionName === copyFields.ContractSection)
                      .map(cs => cs.ParagraphName)
                      .filter(Boolean)
                      .filter((v, i, a) => a.indexOf(v) === i)
                      .map(para => (
                        <option key={para} value={para}>{para}</option>
                      ))
                    }
                  </select>
                </div>

                {/* Item Number */}
                <div className="submittal-field" style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>
                    Item Number <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span>
                  </label>
                  <input
                    type="text"
                    value={copyFields.ItemNumber}
                    onChange={(e) => setCopyFields(prev => ({ ...prev, ItemNumber: e.target.value }))}
                    placeholder="Enter unique item number"
                    style={{ width: '100%', padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid #ccc', boxSizing: 'border-box' }}
                  />
                  {copyFields.ItemNumber.trim() && itemsData.find(s => 
                    s.ItemNumber === copyFields.ItemNumber.trim() && 
                    s.ContractSection === copyFields.ContractSection &&
                    s.ParagraphName === copyFields.ParagraphName
                  ) && (
                    <div style={{ color: '#c62828', fontSize: '12px', marginTop: '4px' }}>
                      This item number already exists for this paragraph/section.
                    </div>
                  )}
                </div>

                {/* Submittal Type */}
                <div className="submittal-field" style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Submittal Type</label>
                  <select
                    value={copyFields.SubmittalType}
                    onChange={(e) => setCopyFields(prev => ({ ...prev, SubmittalType: e.target.value }))}
                    style={{ width: '100%', padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid #ccc' }}
                  >
                    <option value="">Select type</option>
                    {submittalTypesRef.current.map(t => (
                      <option key={t.Id} value={t.SubmittalType}>{t.SubmittalType}</option>
                    ))}
                  </select>
                </div>

                {/* Function */}
                <div className="submittal-field" style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Function <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></label>
                  <select
                    value={copyFields.FunctionId || ''}
                    onChange={(e) => setCopyFields(prev => ({ ...prev, FunctionId: e.target.value ? parseInt(e.target.value) : null }))}
                    style={{ width: '100%', padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid #ccc' }}
                  >
                    <option value="">Select function</option>
                    {functionsRef.current.filter(f => f.Status === 'Active').map(f => (
                      <option key={f.Id} value={f.Id}>{f.FunctionName}</option>
                    ))}
                  </select>
                </div>

                {/* Description */}
                <div className="submittal-field" style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>
                    Description <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span>
                  </label>
                  <textarea
                    value={copyFields.Description}
                    onChange={(e) => setCopyFields(prev => ({ ...prev, Description: e.target.value }))}
                    placeholder="Enter description for the new submittal"
                    rows={3}
                    style={{ width: '100%', padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid #ccc', resize: 'vertical', boxSizing: 'border-box' }}
                  />
                </div>

                {/* Priority */}
                <div className="submittal-field" style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, marginBottom: '4px', display: 'block' }}>Priority</label>
                  <select
                    value={copyFields.Priority}
                    onChange={(e) => setCopyFields(prev => ({ ...prev, Priority: e.target.value }))}
                    style={{ width: '100%', padding: '8px', fontSize: '13px', borderRadius: '4px', border: '1px solid #ccc' }}
                  >
                    {PRIORITY_OPTIONS.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                {/* Keep Variance toggle */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid #eee' }}>
                  <span style={{ fontSize: '14px', color: '#333' }}>
                    Has Variance
                    {copySource.HasVariance && (
                      <span style={{ color: '#666', fontSize: '12px', marginLeft: '6px' }}>(source has variance)</span>
                    )}
                  </span>
                  <div
                    onClick={() => setCopyFields(prev => ({ ...prev, keepVariance: !prev.keepVariance }))}
                    style={{
                      width: '44px', height: '24px', borderRadius: '12px',
                      backgroundColor: copyFields.keepVariance ? '#1976d2' : '#ccc',
                      position: 'relative', cursor: 'pointer',
                      transition: 'background-color 0.2s'
                    }}
                  >
                    <div style={{
                      width: '20px', height: '20px', borderRadius: '50%',
                      backgroundColor: '#fff', position: 'absolute',
                      top: '2px', left: copyFields.keepVariance ? '22px' : '2px',
                      transition: 'left 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                    }} />
                  </div>
                </div>

                {/* Keep Review Intent toggle */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid #eee' }}>
                  <span style={{ fontSize: '14px', color: '#333' }}>
                    Copy Review Intent
                    {copySource.ReviewIntent && (
                      <span style={{ color: '#666', fontSize: '12px', marginLeft: '6px' }}>({copySource.ReviewIntent})</span>
                    )}
                  </span>
                  <div
                    onClick={() => setCopyFields(prev => ({ ...prev, keepReviewIntent: !prev.keepReviewIntent }))}
                    style={{
                      width: '44px', height: '24px', borderRadius: '12px',
                      backgroundColor: copyFields.keepReviewIntent ? '#1976d2' : '#ccc',
                      position: 'relative', cursor: 'pointer',
                      transition: 'background-color 0.2s'
                    }}
                  >
                    <div style={{
                      width: '20px', height: '20px', borderRadius: '50%',
                      backgroundColor: '#fff', position: 'absolute',
                      top: '2px', left: copyFields.keepReviewIntent ? '22px' : '2px',
                      transition: 'left 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                    }} />
                  </div>
                </div>

                {/* Auto Transmittal Number toggle */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderTop: '1px solid #eee' }}>
                  <div>
                    <span style={{ fontSize: '14px', color: '#333' }}>Auto Transmittal Number</span>
                    {copyFields.autoTransmittalNumber && copyFields.ItemNumber.trim() && (
                      <div style={{ fontSize: '11px', color: '#666', marginTop: '2px' }}>
                        Preview: {copyFields.ContractSection}-{copyFields.ItemNumber.trim()}-R0
                      </div>
                    )}
                  </div>
                  <div
                    onClick={() => setCopyFields(prev => ({ ...prev, autoTransmittalNumber: !prev.autoTransmittalNumber }))}
                    style={{
                      width: '44px', height: '24px', borderRadius: '12px',
                      backgroundColor: copyFields.autoTransmittalNumber ? '#1976d2' : '#ccc',
                      position: 'relative', cursor: 'pointer',
                      transition: 'background-color 0.2s'
                    }}
                  >
                    <div style={{
                      width: '20px', height: '20px', borderRadius: '50%',
                      backgroundColor: '#fff', position: 'absolute',
                      top: '2px', left: copyFields.autoTransmittalNumber ? '22px' : '2px',
                      transition: 'left 0.2s',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                    }} />
                  </div>
                </div>
              </div>
              
              <div className="submittal-modal-footer">
                <div style={{ flex: 1 }}></div>
                <button className="cancel-btn" onClick={() => { setCopyModalOpen(false); setCopySource(null); }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                  Cancel
                </button>
                <button className="action-btn" onClick={handleConfirmCopy}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>
                  </svg>
                  Copy Submittal
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default Submittals;
