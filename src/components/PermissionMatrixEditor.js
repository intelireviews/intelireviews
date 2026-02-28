import React, { useState, useEffect, useCallback, useRef } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Inject, Edit, Toolbar } from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/role-templates`;

const MODULE_LABELS = {
  documents: 'Documents',
  tasks: 'Tasks',
  ecr: 'Engineering Change Requests',
  submittals: 'Submittals',
  contracts: 'Contract Sections',
  rfis: 'RFIs',
  letters: 'Letters',
  schedule: 'Engineering Schedule',
  capacity: 'Engineering Capacity',
  kpis: 'KPIs',
  project_setup: 'Project Setup',
  company_admin: 'Company Management',
  member_admin: 'Member Management',
  subscription_admin: 'Subscription Management',
};

const ALL_MODULES = Object.keys(MODULE_LABELS);
const ACCESS_LEVEL_DATA = [
  { value: 'none', text: 'None' },
  { value: 'view', text: 'View' },
  { value: 'create', text: 'Create' },
  { value: 'edit', text: 'Edit' },
  { value: 'admin', text: 'Admin' },
];

const LEVEL_COLORS = {
  admin: { bg: '#e3f2fd', color: '#1565c0' },
  edit: { bg: '#e8f5e9', color: '#2e7d32' },
  create: { bg: '#fff3e0', color: '#e65100' },
  view: { bg: '#f5f5f5', color: '#666' },
  none: { bg: '#ffebee', color: '#c62828' },
};

export default function PermissionMatrixEditor({ roleTemplateId, onSaved }) {
  const gridRef = useRef(null);
  const [permissions, setPermissions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState(null);
  const permissionsRef = useRef([]);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 5000);
  };

  const fetchPermissions = useCallback(async () => {
    if (!roleTemplateId) return;
    try {
      const res = await fetch(`${API_URL}/${roleTemplateId}/permissions`, { headers: await getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to load permissions');
      const data = await res.json();
      const map = {};
      data.forEach((p) => { map[p.Module] = p.AccessLevel; });
      const rows = ALL_MODULES.map((mod) => ({
        Module: mod,
        ModuleLabel: MODULE_LABELS[mod],
        AccessLevel: map[mod] || 'none',
      }));
      setPermissions(rows);
      permissionsRef.current = rows;
    } catch (err) {
      showNotification(err.message);
    }
  }, [roleTemplateId]);

  useEffect(() => { fetchPermissions(); }, [fetchPermissions]);

  const accessLevelEdit = (() => {
    let selectEl = null;
    return {
      create: () => {
        selectEl = document.createElement('select');
        selectEl.style.cssText = 'width:100%;padding:6px 8px;border:1px solid #e0e0e0;border-radius:4px;font-size:13px;background:#fff;';
        ACCESS_LEVEL_DATA.forEach((opt) => {
          const o = document.createElement('option');
          o.value = opt.value;
          o.textContent = opt.text;
          selectEl.appendChild(o);
        });
        return selectEl;
      },
      read: () => selectEl.value,
      destroy: () => { selectEl = null; },
      write: (args) => { selectEl.value = args.rowData[args.column.field] || 'none'; },
    };
  })();

  const levelTemplate = (props) => {
    const level = props.AccessLevel;
    const c = LEVEL_COLORS[level] || LEVEL_COLORS.none;
    return (
      <span style={{
        display: 'inline-block', padding: '2px 10px', borderRadius: '4px',
        backgroundColor: c.bg, color: c.color, fontSize: '12px', fontWeight: 500,
        textTransform: 'capitalize',
      }}>
        {level}
      </span>
    );
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save') {
      const updated = permissionsRef.current.map((p) =>
        p.Module === args.data.Module ? { ...p, AccessLevel: args.data.AccessLevel } : p
      );
      setPermissions(updated);
      permissionsRef.current = updated;
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      const payload = permissionsRef.current.map((p) => ({ module: p.Module, accessLevel: p.AccessLevel }));
      const res = await fetch(`${API_URL}/${roleTemplateId}/permissions`, {
        method: 'PUT',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ permissions: payload }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to save');
      }
      showNotification('Permissions saved successfully', 'success');
      if (onSaved) onSaved();
    } catch (err) {
      showNotification(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toolbar = [
    'Edit', 'Update', 'Cancel',
    { text: 'Save All Permissions', tooltipText: 'Save all permission changes to server', id: 'savePerms', prefixIcon: 'e-save', disabled: saving },
  ];

  const handleToolbarClick = (args) => {
    if (args.item.id === 'savePerms') {
      handleSaveAll();
    }
  };

  if (!roleTemplateId) return null;

  return (
    <div>
      {notification && (
        <div className={`notification-banner ${notification.type}`} style={{ marginBottom: '12px' }}>
          <span>{notification.message}</span>
          <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
        </div>
      )}
      <GridComponent
        ref={gridRef}
        dataSource={permissions}
        editSettings={{ allowEditing: true }}
        toolbar={toolbar}
        toolbarClick={handleToolbarClick}
        actionComplete={handleActionComplete}
        height={420}
        allowResizing={true}
        allowSelection={true}
      >
        <ColumnsDirective>
          <ColumnDirective field='Module' headerText='Module Key' width='140' isPrimaryKey={true} allowEditing={false} visible={false} />
          <ColumnDirective field='ModuleLabel' headerText='Module' width='260' allowEditing={false} />
          <ColumnDirective field='AccessLevel' headerText='Access Level' width='180' editType='dropdownedit' edit={accessLevelEdit} template={levelTemplate} />
        </ColumnsDirective>
        <Inject services={[Edit, Toolbar]} />
      </GridComponent>
    </div>
  );
}
