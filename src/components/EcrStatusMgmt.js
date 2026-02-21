import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection } from '@syncfusion/ej2-react-grids';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/ecr-status`;
const STATUSES_URL = `${API_BASE_URL}/api/statuses`;

const ECR_ICON_OPTIONS = [
  { value: 'draft', label: 'Draft', iconClass: 'e-edit' },
  { value: 'waiting', label: 'Waiting', iconClass: 'e-clock' },
  { value: 'review', label: 'Under Review', iconClass: 'e-description' },
  { value: 'check', label: 'Approved', iconClass: 'e-circle-check' },
  { value: 'rejected', label: 'Rejected', iconClass: 'e-close' },
];

function EcrStatusMgmt() {
  const gridRef = useRef(null);
  const [statusData, setStatusData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const statusesRef = useRef(['Active', 'Inactive']);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const fetchStatuses = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(API_URL, { headers: await getAuthHeaders() });
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      const data = await response.json();
      setStatusData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchStatuses(); }, [fetchStatuses]);

  useEffect(() => {
    const fetchStatusValues = async () => {
      try {
        const response = await fetch(STATUSES_URL, { headers: await getAuthHeaders() });
        if (response.ok) {
          const data = await response.json();
          statusesRef.current = data.map(s => s.Name);
        }
      } catch (err) { /* silent */ }
    };
    fetchStatusValues();
  }, []);

  useEffect(() => {
    const interval = setInterval(() => { if (!isEditing) fetchStatuses(); }, 30000);
    return () => clearInterval(interval);
  }, [fetchStatuses, isEditing]);

  const filterSettings = { type: 'Excel' };
  const toolbar = ['Add', 'Edit', { text: 'Copy', tooltipText: 'Copy Selected Status', id: 'copyStatus', prefixIcon: 'e-copy' }, 'Delete', 'Update', 'Cancel'];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: true };

  const statusEdit = {
    create: () => document.createElement('input'),
    read: (el) => (el?.ej2_instances?.[0] ? el.ej2_instances[0].value : ''),
    destroy: (el) => { if (el?.ej2_instances?.[0]) el.ej2_instances[0].destroy(); },
    write: (args) => {
      new DropDownList({
        dataSource: statusesRef.current,
        value: args.rowData[args.column.field] || statusesRef.current[0] || 'Active',
        placeholder: 'Select State',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  };

  const iconStyle = (color) => ({
    fontSize: '18px', color: color || '#666', textShadow: '0 0 1px rgba(0,0,0,0.4)', WebkitTextStroke: '0.5px rgba(0,0,0,0.25)', lineHeight: 1, flexShrink: 0
  });

  const iconTemplate = (props) => {
    if (!props.Icon) return null;
    const opt = ECR_ICON_OPTIONS.find(o => o.value === props.Icon);
    if (!opt) return null;
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <span className={`e-icons ${opt.iconClass}`} style={iconStyle(props.Color)} title={opt.label} />
      </div>
    );
  };

  const iconEdit = {
    create: () => document.createElement('input'),
    read: (el) => (el?.ej2_instances?.[0] ? el.ej2_instances[0].value : ''),
    destroy: (el) => { if (el?.ej2_instances?.[0]) el.ej2_instances[0].destroy(); },
    write: (args) => {
      new DropDownList({
        dataSource: ECR_ICON_OPTIONS.map(o => o.value),
        value: args.rowData[args.column.field] || '',
        placeholder: 'Select Icon',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  };

  const colorTemplate = (props) => {
    if (!props.Color) return null;
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <div style={{ width: '18px', height: '18px', borderRadius: '4px', backgroundColor: props.Color, border: '1px solid #ccc' }} />
        <span>{props.Color}</span>
      </div>
    );
  };

  const COLOR_PALETTE = [
    '#FF8080', '#FFFF80', '#80FF80', '#00FF80', '#80FFFF', '#0080FF', '#FF80C0', '#FF80FF',
    '#FF0000', '#FFFF00', '#80FF00', '#00FF40', '#00FFFF', '#0080C0', '#8080C0', '#FF00FF',
    '#804040', '#FF8040', '#00FF00', '#008080', '#004080', '#8080FF', '#800040', '#FF0080',
    '#800000', '#FF8000', '#008000', '#008040', '#0000FF', '#0000A0', '#800080', '#8000FF',
    '#400000', '#804000', '#004000', '#004040', '#000080', '#000040', '#400040', '#400080',
    '#000000', '#808000', '#808040', '#808080', '#408080', '#C0C0C0', '#400040', '#FFFFFF',
  ];

  const colorEditTemplate = {
    create: () => { const c = document.createElement('div'); c.style.position = 'relative'; return c; },
    read: (container) => { const h = container.querySelector('input[type="hidden"]'); return h ? h.value : ''; },
    destroy: () => {},
    write: (args) => {
      const container = args.element;
      container.innerHTML = '';
      const currentColor = (args.rowData.Color || '#757575').toUpperCase();
      const hiddenInput = document.createElement('input');
      hiddenInput.type = 'hidden';
      hiddenInput.value = currentColor;
      container.appendChild(hiddenInput);
      const label = document.createElement('div');
      label.textContent = 'Basic colors';
      label.style.cssText = 'font-size:12px;color:#555;margin-bottom:6px;font-weight:500;';
      container.appendChild(label);
      const palette = document.createElement('div');
      palette.style.cssText = 'display:grid;grid-template-columns:repeat(8,1fr);gap:3px;padding:6px;border:1px solid #ddd;border-radius:4px;background:#f0f0f0;width:fit-content;margin-bottom:10px;';
      COLOR_PALETTE.forEach((color) => {
        const swatch = document.createElement('div');
        const isSelected = color === currentColor;
        swatch.style.cssText = `width:22px;height:22px;background-color:${color};border:${isSelected ? '2px solid #000' : '1px solid #999'};cursor:pointer;box-sizing:border-box;`;
        swatch.title = color;
        swatch.addEventListener('click', () => {
          hiddenInput.value = color;
          previewSwatch.style.backgroundColor = color;
          hexInput.value = color;
          palette.querySelectorAll('div').forEach(s => { s.style.border = s.title === color ? '2px solid #000' : '1px solid #999'; });
        });
        palette.appendChild(swatch);
      });
      container.appendChild(palette);
      const previewRow = document.createElement('div');
      previewRow.style.cssText = 'display:flex;align-items:center;gap:8px;';
      const previewSwatch = document.createElement('div');
      previewSwatch.style.cssText = `width:28px;height:28px;border:1px solid #999;background-color:${currentColor};flex-shrink:0;`;
      const hexInput = document.createElement('input');
      hexInput.type = 'text';
      hexInput.value = currentColor;
      hexInput.style.cssText = 'width:80px;padding:4px 6px;border:1px solid #ccc;border-radius:3px;font-size:12px;font-family:monospace;';
      hexInput.addEventListener('input', (e) => {
        let val = e.target.value.trim().toUpperCase();
        if (!val.startsWith('#')) val = '#' + val;
        if (/^#[0-9A-Fa-f]{6}$/i.test(val)) {
          hiddenInput.value = val;
          previewSwatch.style.backgroundColor = val;
        }
      });
      const colorLabel = document.createElement('span');
      colorLabel.textContent = 'Color:';
      colorLabel.style.cssText = 'font-size:12px;color:#555;font-weight:500;';
      previewRow.appendChild(colorLabel);
      previewRow.appendChild(previewSwatch);
      previewRow.appendChild(hexInput);
      container.appendChild(previewRow);
    }
  };

  const statusNameTemplate = (props) => {
    const opt = props.Icon ? ECR_ICON_OPTIONS.find(o => o.value === props.Icon) : null;
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {opt ? (
          <span className={`e-icons ${opt.iconClass}`} style={iconStyle(props.Color)} />
        ) : props.Color ? (
          <div style={{ width: '13px', height: '13px', borderRadius: '50%', backgroundColor: props.Color, border: '2px solid rgba(0,0,0,0.15)', flexShrink: 0, boxSizing: 'border-box' }} />
        ) : null}
        <span>{props.StatusName}</span>
      </div>
    );
  };

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') setIsEditing(true);
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' || args.requestType === 'cancel' || args.requestType === 'delete') setIsEditing(false);
    if (args.requestType === 'save') {
      try {
        if (args.action === 'add') {
          const res = await fetch(API_URL, { method: 'POST', headers: await getAuthHeaders(), body: JSON.stringify({ StatusName: args.data.StatusName, Description: args.data.Description, Color: args.data.Color, Icon: args.data.Icon, State: args.data.State || 'Active' }) });
          if (!res.ok) { const err = await res.json(); throw new Error(err.error || 'Failed to create ECR status'); }
        } else if (args.action === 'edit') {
          const res = await fetch(`${API_URL}/${args.data.Id}`, { method: 'PUT', headers: await getAuthHeaders(), body: JSON.stringify({ StatusName: args.data.StatusName, Description: args.data.Description, Color: args.data.Color, Icon: args.data.Icon, State: args.data.State }) });
          if (!res.ok) { const err = await res.json(); throw new Error(err.error || 'Failed to update ECR status'); }
        }
        await fetchStatuses();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchStatuses();
      }
    } else if (args.requestType === 'delete') {
      try {
        for (const record of args.data) {
          const res = await fetch(`${API_URL}/${record.Id}`, { method: 'DELETE', headers: await getAuthHeaders() });
          if (!res.ok) { const err = await res.json(); throw new Error(err.error || 'Failed to delete ECR status'); }
        }
        await fetchStatuses();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchStatuses();
      }
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'copyStatus') {
      const selected = gridRef.current?.getSelectedRecords?.() || [];
      if (selected.length === 0) { showNotification('Please select a status to copy.', 'error'); return; }
      const s = selected[0];
      try {
        const res = await fetch(API_URL, { method: 'POST', headers: await getAuthHeaders(), body: JSON.stringify({ StatusName: `${s.StatusName} (Copy)`, Description: s.Description, Color: s.Color, Icon: s.Icon, State: s.State || 'Active' }) });
        if (!res.ok) { const err = await res.json(); throw new Error(err.error || 'Failed to copy'); }
        await fetchStatuses();
      } catch (err) { showNotification(err.message, 'error'); }
    }
  };

  if (loading && statusData.length === 0) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading ECR statuses...</p>
        </div>
      </div>
    );
  }
  if (error && statusData.length === 0) {
    return (
      <div className="control-pane">
        <div className="control-section" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>{error}</p>
          <button onClick={fetchStatuses} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>Retry</button>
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
        <GridComponent
          ref={gridRef}
          dataSource={statusData}
          height="100%"
          allowSorting={true}
          editSettings={editSettings}
          allowFiltering={true}
          filterSettings={filterSettings}
          toolbar={toolbar}
          toolbarClick={handleToolbarClick}
          actionBegin={handleActionBegin}
          actionComplete={handleActionComplete}
          allowResizing={true}
          selectionSettings={{ type: 'Single' }}
        >
          <ColumnsDirective>
            <ColumnDirective field="Id" headerText="ID" width="80" textAlign="Right" isPrimaryKey={true} visible={false} />
            <ColumnDirective field="Icon" headerText="Icon" width="70" textAlign="Center" template={iconTemplate} editType="dropdownedit" edit={iconEdit} />
            <ColumnDirective field="StatusName" headerText="Status Name" width="200" template={statusNameTemplate} validationRules={{ required: true }} />
            <ColumnDirective field="Description" headerText="Description" width="350" />
            <ColumnDirective field="Color" headerText="Color" width="160" template={colorTemplate} edit={colorEditTemplate} />
            <ColumnDirective field="State" headerText="State" width="110" editType="dropdownedit" edit={statusEdit} defaultValue="Active" />
            <ColumnDirective field="ModifiedBy" headerText="Modified By" width="130" allowEditing={false} />
            <ColumnDirective field="ModifiedDate" headerText="Modified Date" width="160" type="dateTime" format="MM/dd/yyyy hh:mm a" allowEditing={false} />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection]} />
        </GridComponent>
      </div>
    </div>
  );
}

export default EcrStatusMgmt;
