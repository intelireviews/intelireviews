import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection } from '@syncfusion/ej2-react-grids';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import './RFI.css';
import API_BASE_URL from '../config/api';
import { getCurrentUser, getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/rfi-statuses`;
const PROJECTS_URL = `${API_BASE_URL}/api/projects`;

const RFI_ICON_OPTIONS = [
  { value: 'draft', label: 'Draft', iconClass: 'e-edit' },
  { value: 'waiting', label: 'Waiting for Submission', iconClass: 'e-clock' },
  { value: 'review', label: 'Under Review', iconClass: 'e-description' },
  { value: 'check', label: 'Closed', iconClass: 'e-circle-check' },
];

// getCurrentUser imported from utils/auth

function RFIStatusMgmt({ projectId = 1 }) {
  const gridRef = useRef(null);
  const [statusData, setStatusData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [projects, setProjects] = useState([]);
  const [selectedSourceProject, setSelectedSourceProject] = useState('');
  const [copyLoading, setCopyLoading] = useState(false);
  const [initialLoadDone, setInitialLoadDone] = useState(false);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const apiHeaders = {
    'Content-Type': 'application/json',
    'x-username': getCurrentUser(),
  };

  const fetchStatuses = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const url = projectId ? `${API_URL}?projectId=${projectId}` : API_URL;
      const response = await fetch(url, {
        headers: { 'x-username': getCurrentUser() },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      setStatusData(data);
      if (!initialLoadDone) setInitialLoadDone(true);
      // Force grid to re-render templates after data update
      setTimeout(() => {
        if (gridRef.current) {
          gridRef.current.refresh();
        }
      }, 50);
    } catch (err) {
      setError(err.message);
      if (!initialLoadDone) setInitialLoadDone(true);
    } finally {
      setLoading(false);
    }
  }, [projectId, initialLoadDone]);

  useEffect(() => {
    fetchStatuses();
  }, [fetchStatuses]);

  // Fetch projects for the Copy from Project modal
  useEffect(() => {
    const fetchProjects = async () => {
      try {
        const response = await fetch(PROJECTS_URL, {
          headers: { 'x-username': getCurrentUser() },
        });
        if (response.ok) {
          const data = await response.json();
          setProjects(data);
        }
      } catch (err) {
        // Error handled silently
      }
    };
    fetchProjects();
  }, []);

  // Auto-refresh every 30 seconds (pauses during editing)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing) {
        fetchStatuses();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchStatuses, isEditing]);

  const handleCopyFromProject = async () => {
    if (!selectedSourceProject) {
      showNotification('Please select a source project.');
      return;
    }
    setCopyLoading(true);
    try {
      const response = await fetch(`${API_URL}/copy-from-project`, {
        method: 'POST',
        headers: apiHeaders,
        body: JSON.stringify({
          sourceProjectId: parseInt(selectedSourceProject),
          targetProjectId: projectId,
        }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to copy statuses');
      }
      const result = await response.json();
      showNotification(`Successfully copied ${result.copiedCount} status(es) from the selected project.`, 'success');
      setShowCopyModal(false);
      setSelectedSourceProject('');
      await fetchStatuses();
    } catch (err) {
      showNotification(err.message);
    } finally {
      setCopyLoading(false);
    }
  };

  const filterSettings = { type: 'Excel' };
  const toolbar = [
    'Add',
    'Edit',
    { text: 'Copy', tooltipText: 'Copy Selected Status', id: 'copyStatus', prefixIcon: 'e-copy' },
    { text: 'Copy from Project', tooltipText: 'Copy all statuses from another project', id: 'copyFromProject', prefixIcon: 'e-copy' },
    'Delete',
    'Update',
    'Cancel'
  ];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: true };

  const iconStyle = (color) => ({
    fontSize: '18px',
    color: color || '#666',
    textShadow: '0 0 1px rgba(0,0,0,0.4)',
    WebkitTextStroke: '0.5px rgba(0,0,0,0.25)',
    lineHeight: 1,
    flexShrink: 0
  });

  // Icon display template - renders Syncfusion icon in the row's Color
  const iconTemplate = (props) => {
    if (!props.Icon) return null;
    const opt = RFI_ICON_OPTIONS.find(o => o.value === props.Icon);
    if (!opt) return null;
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <span
          className={`e-icons ${opt.iconClass}`}
          style={iconStyle(props.Color)}
          title={opt.label}
        />
      </div>
    );
  };

  // Icon dropdown edit template
  const iconEdit = {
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
        dataSource: RFI_ICON_OPTIONS.map(o => o.value),
        value: args.rowData[args.column.field] || '',
        placeholder: 'Select Icon',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  };

  // Color template to show color swatch in read mode
  const colorTemplate = (props) => {
    if (!props.Color) return null;
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <div
          style={{
            width: '18px',
            height: '18px',
            borderRadius: '4px',
            backgroundColor: props.Color,
            border: '1px solid #ccc'
          }}
        />
        <span>{props.Color}</span>
      </div>
    );
  };

  // Status name template - icon + text
  const statusNameTemplate = (props) => {
    const opt = props.Icon ? RFI_ICON_OPTIONS.find(o => o.value === props.Icon) : null;
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {opt ? (
          <span
            className={`e-icons ${opt.iconClass}`}
            style={iconStyle(props.Color)}
          />
        ) : props.Color ? (
          <div
            style={{
              width: '13px',
              height: '13px',
              borderRadius: '50%',
              backgroundColor: props.Color,
              border: '2px solid rgba(0,0,0,0.15)',
              flexShrink: 0,
              boxSizing: 'border-box'
            }}
          />
        ) : null}
        <span>{props.StatusName}</span>
      </div>
    );
  };

  // Windows "Basic colors" palette (8 columns x 6 rows = 48 colors)
  const COLOR_PALETTE = [
    '#FF8080', '#FFFF80', '#80FF80', '#00FF80', '#80FFFF', '#0080FF', '#FF80C0', '#FF80FF',
    '#FF0000', '#FFFF00', '#80FF00', '#00FF40', '#00FFFF', '#0080C0', '#8080C0', '#FF00FF',
    '#804040', '#FF8040', '#00FF00', '#008080', '#004080', '#8080FF', '#800040', '#FF0080',
    '#800000', '#FF8000', '#008000', '#008040', '#0000FF', '#0000A0', '#800080', '#8000FF',
    '#400000', '#804000', '#004000', '#004040', '#000080', '#000040', '#400040', '#400080',
    '#000000', '#808000', '#808040', '#808080', '#408080', '#C0C0C0', '#400040', '#FFFFFF',
  ];

  // Color picker edit template - traditional palette style
  const colorEditTemplate = {
    create: () => {
      const container = document.createElement('div');
      container.style.position = 'relative';
      return container;
    },
    read: (container) => {
      const hiddenInput = container.querySelector('input[type="hidden"]');
      return hiddenInput ? hiddenInput.value : '';
    },
    destroy: () => {},
    write: (args) => {
      const container = args.element;
      container.innerHTML = '';
      const currentColor = (args.rowData.Color || '#f5a623').toUpperCase();

      // Hidden input to store the value
      const hiddenInput = document.createElement('input');
      hiddenInput.type = 'hidden';
      hiddenInput.value = currentColor;
      container.appendChild(hiddenInput);

      // "Basic colors" label
      const label = document.createElement('div');
      label.textContent = 'Basic colors';
      label.style.cssText = 'font-size:12px;color:#555;margin-bottom:6px;font-weight:500;';
      container.appendChild(label);

      // Color palette grid (8 cols)
      const palette = document.createElement('div');
      palette.style.cssText = 'display:grid;grid-template-columns:repeat(8,1fr);gap:3px;padding:6px;border:1px solid #ddd;border-radius:4px;background:#f0f0f0;width:fit-content;margin-bottom:10px;';

      COLOR_PALETTE.forEach((color) => {
        const swatch = document.createElement('div');
        const isSelected = color === currentColor;
        swatch.style.cssText = `width:22px;height:22px;background-color:${color};border:${isSelected ? '2px solid #000' : '1px solid #999'};cursor:pointer;box-sizing:border-box;${isSelected ? 'outline:1px solid #fff;outline-offset:-3px;' : ''}`;
        swatch.title = color;
        swatch.addEventListener('click', () => {
          hiddenInput.value = color;
          previewSwatch.style.backgroundColor = color;
          hexInput.value = color;
          palette.querySelectorAll('div').forEach(s => {
            const match = s.title === color;
            s.style.border = match ? '2px solid #000' : '1px solid #999';
            s.style.outline = match ? '1px solid #fff' : 'none';
            s.style.outlineOffset = match ? '-3px' : '0';
          });
        });
        palette.appendChild(swatch);
      });
      container.appendChild(palette);

      // Preview + hex display row
      const previewRow = document.createElement('div');
      previewRow.style.cssText = 'display:flex;align-items:center;gap:8px;';

      const previewLabel = document.createElement('span');
      previewLabel.textContent = 'Color:';
      previewLabel.style.cssText = 'font-size:12px;color:#555;font-weight:500;';

      const previewSwatch = document.createElement('div');
      previewSwatch.style.cssText = `width:28px;height:28px;border:1px solid #999;background-color:${currentColor};flex-shrink:0;`;

      const hexInput = document.createElement('input');
      hexInput.type = 'text';
      hexInput.value = currentColor;
      hexInput.style.cssText = 'width:80px;padding:4px 6px;border:1px solid #ccc;border-radius:3px;font-size:12px;font-family:monospace;';

      previewRow.appendChild(previewLabel);
      previewRow.appendChild(previewSwatch);
      previewRow.appendChild(hexInput);
      container.appendChild(previewRow);

      // Sync hex input
      hexInput.addEventListener('input', (e) => {
        const val = e.target.value.toUpperCase();
        if (/^#[0-9A-Fa-f]{6}$/i.test(val)) {
          hiddenInput.value = val;
          previewSwatch.style.backgroundColor = val;
          palette.querySelectorAll('div').forEach(s => {
            const match = s.title === val;
            s.style.border = match ? '2px solid #000' : '1px solid #999';
            s.style.outline = match ? '1px solid #fff' : 'none';
            s.style.outlineOffset = match ? '-3px' : '0';
          });
        }
      });
    }
  };

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') {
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
          const response = await fetch(API_URL, {
            method: 'POST',
            headers: apiHeaders,
            body: JSON.stringify({
              StatusName: args.data.StatusName,
              StatusDescription: args.data.StatusDescription,
              DisplayOrder: args.data.DisplayOrder,
              Color: args.data.Color,
              Icon: args.data.Icon,
              ProjectId: projectId,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create RFI status');
          }
        } else if (args.action === 'edit') {
          const response = await fetch(`${API_URL}/${args.data.Id}`, {
            method: 'PUT',
            headers: apiHeaders,
            body: JSON.stringify({
              StatusName: args.data.StatusName,
              StatusDescription: args.data.StatusDescription,
              DisplayOrder: args.data.DisplayOrder,
              Color: args.data.Color,
              Icon: args.data.Icon,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update RFI status');
          }
        }
        await fetchStatuses();
      } catch (err) {
        showNotification(err.message);
        await fetchStatuses();
      }
    } else if (args.requestType === 'delete') {
      try {
        const deletedRecords = args.data;
        for (const record of deletedRecords) {
          const response = await fetch(`${API_URL}/${record.Id}`, {
            method: 'DELETE',
            headers: { 'x-username': getCurrentUser() },
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to delete RFI status');
          }
        }
        await fetchStatuses();
      } catch (err) {
        showNotification(err.message);
        await fetchStatuses();
      }
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'copyFromProject') {
      setSelectedSourceProject('');
      setShowCopyModal(true);
      return;
    }
    if (args.item.id === 'copyStatus') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const selected = selectedRecords[0];
        try {
          const response = await fetch(API_URL, {
            method: 'POST',
            headers: apiHeaders,
            body: JSON.stringify({
              StatusName: `${selected.StatusName} (Copy)`,
              StatusDescription: selected.StatusDescription,
              DisplayOrder: (selected.DisplayOrder || 0) + 1,
              Color: selected.Color,
              Icon: selected.Icon,
              ProjectId: projectId,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to copy RFI status');
          }
          await fetchStatuses();
        } catch (err) {
          showNotification(err.message);
        }
      } else {
        showNotification('Please select a status to copy.');
      }
    }
  };

  if (!initialLoadDone) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading RFI statuses from database...</p>
        </div>
      </div>
    );
  }

  if (error && statusData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to connect to database: {error}</p>
          <button onClick={fetchStatuses} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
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
        {/* Copy from Project Modal */}
        {showCopyModal && (
          <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', zIndex: 10000
          }}
            onClick={() => setShowCopyModal(false)}
          >
            <div style={{
              backgroundColor: '#fff', borderRadius: '8px', padding: '24px',
              width: '440px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
            }}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 style={{ margin: '0 0 6px 0', fontSize: '16px', fontWeight: 600 }}>
                Copy RFI Statuses from Another Project
              </h3>
              <p style={{ margin: '0 0 18px 0', fontSize: '13px', color: '#666' }}>
                This will copy all RFI statuses from the selected project into the current project.
                The current project must have no existing statuses.
              </p>

              <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>
                Source Project
              </label>
              <select
                value={selectedSourceProject}
                onChange={(e) => setSelectedSourceProject(e.target.value)}
                style={{
                  width: '100%', padding: '8px 10px', fontSize: '14px',
                  border: '1px solid #ccc', borderRadius: '4px', marginBottom: '20px',
                  backgroundColor: '#fff', boxSizing: 'border-box'
                }}
              >
                <option value="">-- Select a project --</option>
                {projects
                  .filter(p => p.Id !== projectId)
                  .map(p => (
                    <option key={p.Id} value={p.Id}>
                      {p.ProjectNumber} - {p.Plant}
                    </option>
                  ))
                }
              </select>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  onClick={() => setShowCopyModal(false)}
                  disabled={copyLoading}
                  className="cancel-btn"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                  Cancel
                </button>
                <button
                  onClick={handleCopyFromProject}
                  disabled={copyLoading || !selectedSourceProject}
                  className="save-btn"
                >
                  {copyLoading ? (
                    'Copying...'
                  ) : (
                    <>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>
                      </svg>
                      Copy Statuses
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        <GridComponent
          ref={gridRef}
          dataSource={statusData}
          height='100%'
          allowSorting={true}
          editSettings={editSettings}
          allowFiltering={true}
          filterSettings={filterSettings}
          toolbar={toolbar}
          toolbarClick={handleToolbarClick}
          actionBegin={handleActionBegin}
          actionComplete={handleActionComplete}
          allowResizing={true}
          allowSelection={true}
          selectionSettings={{ type: 'Single' }}
        >
          <ColumnsDirective>
            <ColumnDirective
              field='Id'
              headerText='ID'
              width='80'
              textAlign='Right'
              isPrimaryKey={true}
              visible={false}
            />
            <ColumnDirective
              field='Icon'
              headerText='Icon'
              width='70'
              textAlign='Center'
              template={iconTemplate}
              editType='dropdownedit'
              edit={iconEdit}
            />
            <ColumnDirective
              field='StatusName'
              headerText='Status Name'
              width='200'
              template={statusNameTemplate}
              validationRules={{ required: true }}
            />
            <ColumnDirective
              field='StatusDescription'
              headerText='Description'
              width='300'
            />
            <ColumnDirective
              field='DisplayOrder'
              headerText='Order'
              width='80'
              textAlign='Right'
              editType='numericedit'
            />
            <ColumnDirective
              field='Color'
              headerText='Color'
              width='160'
              template={colorTemplate}
              edit={colorEditTemplate}
            />
            <ColumnDirective
              field='ModifiedBy'
              headerText='Modified By'
              width='130'
              allowEditing={false}
            />
            <ColumnDirective
              field='ModifiedDate'
              headerText='Modified Date'
              width='160'
              type='dateTime'
              format='MM/dd/yyyy hh:mm a'
              allowEditing={false}
            />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection]} />
        </GridComponent>
      </div>
    </div>
  );
}

export default RFIStatusMgmt;
