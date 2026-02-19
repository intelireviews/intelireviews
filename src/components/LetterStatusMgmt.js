import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection } from '@syncfusion/ej2-react-grids';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/letter-statuses`;

const ICON_OPTIONS = [
  { value: 'check', label: 'Check', iconClass: 'e-circle-check' },
  { value: 'warning', label: 'Warning', iconClass: 'e-warning' },
  { value: 'error', label: 'Error', iconClass: 'e-circle-close' },
  { value: 'clock', label: 'Clock', iconClass: 'e-clock' },
];

function LetterStatusMgmt() {
  const gridRef = useRef(null);
  const [statusData, setStatusData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notification, setNotification] = useState(null);
  const [isEditing, setIsEditing] = useState(false);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const fetchStatuses = useCallback(async () => {
    try {
      setLoading(true);
      const resp = await fetch(API_URL, { headers: await getAuthHeaders() });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      setStatusData(await resp.json());
    } catch (err) {
      showNotification(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchStatuses(); }, [fetchStatuses]);

  useEffect(() => {
    const interval = setInterval(() => { if (!isEditing) fetchStatuses(); }, 30000);
    return () => clearInterval(interval);
  }, [fetchStatuses, isEditing]);

  const toolbar = ['Add', 'Edit', 'Delete', 'Update', 'Cancel'];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: true };
  const filterSettings = { type: 'Excel' };

  const iconStyle = (color) => ({
    fontSize: '18px',
    color: color || '#666',
    textShadow: '0 0 1px rgba(0,0,0,0.4)',
    WebkitTextStroke: '0.5px rgba(0,0,0,0.25)',
    lineHeight: 1,
    flexShrink: 0
  });

  const statusNameTemplate = (props) => {
    const opt = props.Icon ? ICON_OPTIONS.find(o => o.value === props.Icon) : null;
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {opt ? (
          <span className={`e-icons ${opt.iconClass}`} style={iconStyle(props.Color)} />
        ) : props.Color ? (
          <div style={{
            width: '13px', height: '13px', borderRadius: '50%',
            backgroundColor: props.Color, border: '2px solid rgba(0,0,0,0.15)', flexShrink: 0, boxSizing: 'border-box'
          }} />
        ) : null}
        <span>{props.StatusName}</span>
      </div>
    );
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

  const iconTemplate = (props) => {
    if (!props.Icon) return null;
    const opt = ICON_OPTIONS.find(o => o.value === props.Icon);
    if (!opt) return null;
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <span className={`e-icons ${opt.iconClass}`} style={iconStyle(props.Color)} title={opt.label} />
      </div>
    );
  };

  const isActiveTemplate = (props) => (
    <span style={{ color: props.IsActive ? '#2e7d32' : '#999', fontWeight: 500 }}>
      {props.IsActive ? 'Active' : 'Inactive'}
    </span>
  );

  const iconEdit = {
    create: () => document.createElement('input'),
    read: (el) => el?.ej2_instances?.[0]?.value || '',
    destroy: (el) => el?.ej2_instances?.[0]?.destroy(),
    write: (args) => {
      new DropDownList({
        dataSource: ICON_OPTIONS.map(o => o.value),
        value: args.rowData[args.column.field] || '',
        placeholder: 'Select Icon',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  };

  const isActiveEdit = {
    create: () => document.createElement('input'),
    read: (el) => el?.ej2_instances?.[0]?.value === 'Active',
    destroy: (el) => el?.ej2_instances?.[0]?.destroy(),
    write: (args) => {
      new DropDownList({
        dataSource: ['Active', 'Inactive'],
        value: args.rowData[args.column.field] ? 'Active' : 'Inactive',
        placeholder: 'Status',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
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
    create: () => {
      const container = document.createElement('div');
      container.style.position = 'relative';
      return container;
    },
    read: (container) => {
      const h = container.querySelector('input[type="hidden"]');
      return h ? h.value : '';
    },
    destroy: () => {},
    write: (args) => {
      const container = args.element;
      container.innerHTML = '';
      const currentColor = (args.rowData.Color || '#4CAF50').toUpperCase();

      const hidden = document.createElement('input');
      hidden.type = 'hidden';
      hidden.value = currentColor;
      container.appendChild(hidden);

      const label = document.createElement('div');
      label.textContent = 'Basic colors';
      label.style.cssText = 'font-size:12px;color:#555;margin-bottom:6px;font-weight:500;';
      container.appendChild(label);

      const palette = document.createElement('div');
      palette.style.cssText = 'display:grid;grid-template-columns:repeat(8,1fr);gap:3px;padding:6px;border:1px solid #ddd;border-radius:4px;background:#f0f0f0;width:fit-content;margin-bottom:10px;';

      const previewSwatch = document.createElement('div');
      previewSwatch.style.cssText = `width:28px;height:28px;border:1px solid #999;background-color:${currentColor};flex-shrink:0;`;

      const hexInput = document.createElement('input');
      hexInput.type = 'text';
      hexInput.value = currentColor;
      hexInput.style.cssText = 'width:80px;padding:4px 6px;border:1px solid #ccc;border-radius:3px;font-size:12px;font-family:monospace;';

      COLOR_PALETTE.forEach((color) => {
        const swatch = document.createElement('div');
        const isSel = color === currentColor;
        swatch.style.cssText = `width:22px;height:22px;background-color:${color};border:${isSel ? '2px solid #000' : '1px solid #999'};cursor:pointer;box-sizing:border-box;${isSel ? 'outline:1px solid #fff;outline-offset:-3px;' : ''}`;
        swatch.title = color;
        swatch.addEventListener('click', () => {
          hidden.value = color;
          previewSwatch.style.backgroundColor = color;
          hexInput.value = color;
          palette.querySelectorAll('div').forEach(s => {
            const m = s.title === color;
            s.style.border = m ? '2px solid #000' : '1px solid #999';
            s.style.outline = m ? '1px solid #fff' : 'none';
            s.style.outlineOffset = m ? '-3px' : '0';
          });
        });
        palette.appendChild(swatch);
      });
      container.appendChild(palette);

      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;';
      const lbl = document.createElement('span');
      lbl.textContent = 'Color:';
      lbl.style.cssText = 'font-size:12px;color:#555;font-weight:500;';
      row.appendChild(lbl);
      row.appendChild(previewSwatch);
      row.appendChild(hexInput);
      container.appendChild(row);

      hexInput.addEventListener('input', (e) => {
        const val = e.target.value.toUpperCase();
        if (/^#[0-9A-Fa-f]{6}$/i.test(val)) {
          hidden.value = val;
          previewSwatch.style.backgroundColor = val;
        }
      });
    }
  };

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') setIsEditing(true);
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' || args.requestType === 'cancel' || args.requestType === 'delete') setIsEditing(false);

    if (args.requestType === 'save') {
      try {
        const d = args.data;
        if (args.action === 'add') {
          const resp = await fetch(API_URL, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({ StatusName: d.StatusName, Color: d.Color, Icon: d.Icon || null, SortOrder: d.SortOrder || 0, IsActive: d.IsActive !== false }),
          });
          if (!resp.ok) { const e = await resp.json(); throw new Error(e.error); }
        } else {
          const resp = await fetch(`${API_URL}/${d.Id}`, {
            method: 'PUT',
            headers: await getAuthHeaders(),
            body: JSON.stringify({ StatusName: d.StatusName, Color: d.Color, Icon: d.Icon || null, SortOrder: d.SortOrder || 0, IsActive: d.IsActive }),
          });
          if (!resp.ok) { const e = await resp.json(); throw new Error(e.error); }
        }
        await fetchStatuses();
      } catch (err) {
        showNotification(err.message);
        await fetchStatuses();
      }
    } else if (args.requestType === 'delete') {
      try {
        for (const rec of args.data) {
          const resp = await fetch(`${API_URL}/${rec.Id}`, { method: 'DELETE', headers: await getAuthHeaders() });
          if (!resp.ok) { const e = await resp.json(); throw new Error(e.error); }
        }
        await fetchStatuses();
      } catch (err) {
        showNotification(err.message);
        await fetchStatuses();
      }
    }
  };

  return (
    <div style={{ padding: '16px' }}>
      {notification && (
        <div style={{
          padding: '8px 16px', borderRadius: 4, marginBottom: 12, fontSize: 13,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: notification.type === 'error' ? '#ffebee' : '#e8f5e9',
          color: notification.type === 'error' ? '#c62828' : '#2e7d32',
          border: `1px solid ${notification.type === 'error' ? '#ffcdd2' : '#c8e6c9'}`
        }}>
          <span>{notification.message}</span>
          <button onClick={() => setNotification(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, color: 'inherit' }}>&times;</button>
        </div>
      )}

      <GridComponent
        ref={gridRef}
        dataSource={statusData}
        allowSorting
        allowFiltering
        allowResizing
        toolbar={toolbar}
        editSettings={editSettings}
        filterSettings={filterSettings}
        actionBegin={handleActionBegin}
        actionComplete={handleActionComplete}
      >
        <ColumnsDirective>
          <ColumnDirective field="Id" headerText="ID" width="60" isPrimaryKey textAlign="Right" allowEditing={false} />
          <ColumnDirective field="StatusName" headerText="Status Name" width="200" template={statusNameTemplate} validationRules={{ required: true }} />
          <ColumnDirective field="Color" headerText="Color" width="150" template={colorTemplate} edit={colorEditTemplate} />
          <ColumnDirective field="Icon" headerText="Icon" width="100" template={iconTemplate} edit={iconEdit} />
          <ColumnDirective field="SortOrder" headerText="Sort Order" width="100" textAlign="Right" editType="numericedit" />
          <ColumnDirective field="IsActive" headerText="Active" width="100" template={isActiveTemplate} edit={isActiveEdit} />
        </ColumnsDirective>
        <Inject services={[Sort, Filter, Toolbar, Edit, Resize, Selection]} />
      </GridComponent>
    </div>
  );
}

export default LetterStatusMgmt;
