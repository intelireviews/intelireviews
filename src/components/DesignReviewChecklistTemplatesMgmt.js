import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  GridComponent, ColumnsDirective, ColumnDirective,
  Inject, Toolbar, Edit, Resize, Selection, Group,
} from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { safeParseJson } from '../utils/fetchHelpers';
import { ChevronDown, ChevronRight } from 'lucide-react';
import * as XLSX from 'xlsx';
import './DesignReviews.css';

const API = `${API_BASE_URL}/api/design-review-checklist-templates`;

// Templates are only for creating checklists faster. The actual checklist is created from
// a template and stored under the Design Review ID (see design-review-checklist-responses by-review).

function normalizeTemplateItem(it) {
  return {
    id: it.Id,
    templateId: it.TemplateId,
    sortOrder: it.SortOrder,
    itemNumber: it.ItemNumber ?? it.itemNumber ?? '',
    itemText: it.ItemText ?? it.itemText ?? '',
    category: it.Category ?? it.category ?? '',
  };
}

function DesignReviewChecklistTemplatesMgmt({ projectId, onClose }) {
  const [templates, setTemplates] = useState([]);
  const [expandedId, setExpandedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notification, setNotification] = useState(null);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [addingTemplate, setAddingTemplate] = useState(false);
  const [importingExcel, setImportingExcel] = useState({});
  const [groupItemsByCategory, setGroupItemsByCategory] = useState(true);
  const excelInputRef = useRef(null);
  const templateItemsGridRef = useRef(null);

  const showNotification = (msg, type = 'error') => {
    setNotification({ message: msg, type });
    setTimeout(() => setNotification(null), 5000);
  };

  const fetchTemplates = useCallback(async () => {
    if (!projectId) return;
    try {
      setLoading(true);
      const res = await fetch(`${API}?projectId=${projectId}`, { headers: await getAuthHeaders() });
      if (res.ok) setTemplates(await safeParseJson(res) || []);
    } catch (_) {
      showNotification('Failed to load templates');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const handleAddTemplate = async () => {
    if (!newTemplateName.trim()) return;
    setAddingTemplate(true);
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ ProjectId: projectId, TemplateName: newTemplateName.trim(), State: 'Active' }),
      });
      if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
      setNewTemplateName('');
      showNotification('Template created', 'success');
      fetchTemplates();
    } catch (err) {
      showNotification(err.message);
    } finally {
      setAddingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (id) => {
    if (!window.confirm('Delete this template and all its items?')) return;
    try {
      const res = await fetch(`${API}/${id}`, { method: 'DELETE', headers: await getAuthHeaders() });
      if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
      showNotification('Template deleted', 'success');
      fetchTemplates();
      setExpandedId(prev => prev === id ? null : prev);
    } catch (err) {
      showNotification(err.message);
    }
  };

  const parseExcelForChecklist = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          const json = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
          if (!json || json.length < 2) {
            return resolve([]);
          }
          const headers = (json[0] || []).map(h => String(h || '').trim().toUpperCase());
          const noCol = headers.findIndex(h => /^(NO\.?|#|NUMBER|ITEM\s*NO)$/i.test(h));
          const categoryCol = headers.findIndex(h => /^(CATEGORY|CAT|GROUP)$/i.test(h));
          const itemCol = headers.findIndex(h => /^(ITEM|DESCRIPTION|TEXT|CHECK\s*ITEM)$/i.test(h));
          const conformCol = headers.findIndex(h => /^(CONFORMING|CONFORM|OK|YES|CHECK)$/i.test(h));

          const rows = json.slice(1);
          const items = rows
            .map((row, i) => {
              const noVal = noCol >= 0 ? row[noCol] : (i + 1);
              const categoryVal = categoryCol >= 0 && row[categoryCol] != null ? String(row[categoryCol]).trim() : null;
              let itemVal = itemCol >= 0 ? row[itemCol] : null;
              if (itemVal == null || String(itemVal).trim() === '') {
                const skip = new Set([noCol, categoryCol, conformCol].filter(c => c >= 0));
                for (let c = 0; c < (row.length || 0); c++) {
                  if (skip.has(c)) continue;
                  const v = row[c];
                  if (v != null && String(v).trim().length > 0) {
                    itemVal = v;
                    break;
                  }
                }
                if (itemVal == null) itemVal = row[0];
              }
              const txt = String(itemVal || '').trim();
              if (!txt) return null;
              return { itemNumber: noVal != null ? String(noVal).trim() : null, itemText: txt, category: categoryVal || undefined };
            })
            .filter(Boolean);
          resolve(items);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsArrayBuffer(file);
    });
  };

  const handleLoadFromExcel = async (templateId) => {
    const input = excelInputRef.current;
    if (!input) return;
    input.value = '';
    input.setAttribute('data-template-id', templateId);
    input.click();
  };

  const handleExcelFileChange = async (e) => {
    const file = e.target?.files?.[0];
    const templateId = e.target?.getAttribute('data-template-id');
    if (!file || !templateId) return;
    setImportingExcel(prev => ({ ...prev, [templateId]: true }));
    try {
      const items = await parseExcelForChecklist(file);
      if (items.length === 0) {
        showNotification('No valid rows found. Expected columns: NO (or #), ITEM (or Description)');
        return;
      }
      const res = await fetch(`${API}/${templateId}/items/bulk`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ items }),
      });
      if (!res.ok) {
        const err = await safeParseJson(res) || {};
        throw new Error(err.error || 'Import failed');
      }
      const data = await safeParseJson(res);
      showNotification(`Imported ${data?.count ?? items.length} items`, 'success');
      fetchTemplates();
      const full = await loadTemplateWithItems(templateId);
      if (full) setTemplateItemsCache(prev => ({ ...prev, [templateId]: (full.items || []).map(normalizeTemplateItem) }));
    } catch (err) {
      showNotification(err.message);
    } finally {
      setImportingExcel(prev => ({ ...prev, [templateId]: false }));
      e.target.value = '';
    }
  };

  const loadTemplateWithItems = async (templateId) => {
    try {
      const res = await fetch(`${API}/${templateId}`, { headers: await getAuthHeaders() });
      if (!res.ok) return null;
      return await safeParseJson(res);
    } catch (_) {
      return null;
    }
  };

  const [templateItemsCache, setTemplateItemsCache] = useState({});

  const toggleExpand = async (id) => {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    if (!templateItemsCache[id]) {
      const full = await loadTemplateWithItems(id);
      if (full) setTemplateItemsCache(prev => ({ ...prev, [id]: (full.items || []).map(normalizeTemplateItem) }));
    }
  };

  const handleTemplateItemUpdate = async (templateId, itemId, updates) => {
    try {
      const res = await fetch(`${API}/${templateId}/items/${itemId}`, {
        method: 'PUT',
        headers: await getAuthHeaders(),
        body: JSON.stringify(updates),
      });
      if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
      const full = await loadTemplateWithItems(templateId);
      if (full) setTemplateItemsCache(prev => ({ ...prev, [templateId]: (full.items || []).map(normalizeTemplateItem) }));
    } catch (err) {
      showNotification(err.message);
    }
  };

  const handleTemplateItemsToolbarClick = (args, templateId) => {
    const grid = templateItemsGridRef.current;
    if (args.item.id === 'templateAddRow') {
      grid?.addRecord();
    } else if (args.item.id === 'edit') {
      const selected = grid?.getSelectedRecords() || [];
      if (selected.length === 0) {
        showNotification('Select one row to edit.');
        return;
      }
      if (selected.length > 1) {
        showNotification('Select only one row to edit.');
        return;
      }
      grid?.startEdit();
    } else if (args.item.id === 'update') {
      grid?.endEdit();
    } else if (args.item.id === 'cancel') {
      grid?.closeEdit();
    } else if (args.item.id === 'templateDeleteRow') {
      if (!grid) return;
      const selected = grid.getSelectedRecords();
      if (!selected || selected.length === 0) {
        showNotification('Select one or more rows to delete.');
        return;
      }
      (async () => {
        for (const row of selected) {
          if (!row.id) continue;
          try {
            const r = await fetch(`${API}/${templateId}/items/${row.id}`, { method: 'DELETE', headers: await getAuthHeaders() });
            if (!r.ok) throw new Error('Delete failed');
          } catch (_) {
            showNotification('Failed to delete some items');
            break;
          }
        }
        showNotification('Row(s) deleted', 'success');
        fetchTemplates();
        const full = await loadTemplateWithItems(templateId);
        if (full) setTemplateItemsCache(prev => ({ ...prev, [templateId]: (full.items || []).map(normalizeTemplateItem) }));
      })();
    } else if (args.item.id === 'templateLoadExcel') {
      handleLoadFromExcel(templateId);
    }
  };

  const handleTemplateItemsActionBegin = async (args, templateId) => {
    if (args.requestType === 'add') {
      args.data = args.data || {};
      if (args.data.itemText == null || args.data.itemText === '') args.data.itemText = 'New item';
      if (args.data.category == null) args.data.category = '';
      if (args.data.itemNumber == null) args.data.itemNumber = '';
    }
    if (args.requestType === 'save') {
      args.cancel = true;
      const d = args.data;
      try {
        const headers = await getAuthHeaders();
        if (args.action === 'add') {
          const res = await fetch(`${API}/${templateId}/items`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              ItemText: (d.itemText || '').trim() || 'New item',
              Category: (d.category || '').trim() || null,
              ItemNumber: (d.itemNumber || '').trim() || null,
            }),
          });
          if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
          templateItemsGridRef.current?.closeEdit();
          fetchTemplates();
          const full = await loadTemplateWithItems(templateId);
          if (full) setTemplateItemsCache(prev => ({ ...prev, [templateId]: (full.items || []).map(normalizeTemplateItem) }));
          showNotification('Item added', 'success');
        } else if (args.action === 'edit') {
          const res = await fetch(`${API}/${templateId}/items/${d.id}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({
              ItemText: (d.itemText || '').trim() || 'New item',
              Category: (d.category || '').trim() || null,
              ItemNumber: (d.itemNumber || '').trim() || null,
            }),
          });
          if (!res.ok) { const e = await safeParseJson(res) || {}; throw new Error(e.error || 'Failed'); }
          templateItemsGridRef.current?.closeEdit();
          const full = await loadTemplateWithItems(templateId);
          if (full) setTemplateItemsCache(prev => ({ ...prev, [templateId]: (full.items || []).map(normalizeTemplateItem) }));
          showNotification('Item updated', 'success');
        }
      } catch (err) {
        showNotification(err.message);
      }
    }
  };

  if (!projectId) return null;

  return (
    <div className="dr-templates-panel" style={{ padding: '16px 24px', border: '1px solid #e0e0e0', borderRadius: '8px', backgroundColor: '#fff' }}>
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xls"
        style={{ display: 'none' }}
        onChange={handleExcelFileChange}
      />
      {notification && (
        <div style={{ padding: '8px 12px', marginBottom: '12px', backgroundColor: notification.type === 'success' ? '#e8f5e9' : '#ffebee', color: notification.type === 'success' ? '#2e7d32' : '#c62828', borderRadius: '4px', fontSize: '13px' }}>
          {notification.message}
        </div>
      )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
        <h3 className="dr-section-title" style={{ margin: 0, fontSize: '18px' }}>Checklist Templates</h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <button type="button" className="dr-btn dr-btn-primary" onClick={onClose}>Back to Reviews</button>
        </div>
      </div>
      <div className="dr-field-row" style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <input
          value={newTemplateName}
          onChange={(e) => setNewTemplateName(e.target.value)}
          placeholder="New template name"
          style={{ flex: 1, maxWidth: '300px', padding: '8px 12px', fontSize: '13px', border: '1px solid #ccc', borderRadius: '6px' }}
        />
        <button type="button" className="dr-btn dr-btn-success" onClick={handleAddTemplate} disabled={addingTemplate || !newTemplateName.trim()}>
          {addingTemplate ? 'Adding...' : 'Add Template'}
        </button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '16px' }}>
        <span className="user-settings-toggle-label" style={{ fontSize: '13px' }}>Group by category</span>
        <button
          type="button"
          role="switch"
          aria-checked={groupItemsByCategory}
          className={`user-settings-toggle ${groupItemsByCategory ? 'active' : ''}`}
          onClick={() => setGroupItemsByCategory(prev => !prev)}
          style={{ alignSelf: 'flex-start' }}
        >
          <span className="user-settings-toggle-thumb" />
        </button>
      </div>
      {loading ? (
        <div className="dr-empty">Loading...</div>
      ) : templates.length === 0 ? (
        <div className="dr-empty">No checklist templates. Create one above.</div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ backgroundColor: '#f5f5f5', borderBottom: '2px solid #e0e0e0' }}>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600, width: '32px' }}></th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 600 }}>Template Name</th>
                <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600, width: '80px' }}>Items</th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, width: '90px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {templates.map(t => (
                <React.Fragment key={t.Id}>
                  <tr
                    style={{ cursor: 'pointer', backgroundColor: expandedId === t.Id ? '#f0f7ff' : '#fff', borderBottom: '1px solid #eee' }}
                    onClick={() => toggleExpand(t.Id)}
                  >
                    <td style={{ padding: '10px 12px' }}>{expandedId === t.Id ? <ChevronDown size={18} /> : <ChevronRight size={18} />}</td>
                    <td style={{ padding: '10px 12px', fontWeight: 500 }}>{t.TemplateName}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'center', color: '#666' }}>{t.ItemCount || 0}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                      <button type="button" className="dr-btn dr-btn-danger" onClick={(e) => { e.stopPropagation(); handleDeleteTemplate(t.Id); }}>
                        Delete
                      </button>
                    </td>
                  </tr>
                  {expandedId === t.Id && (
                    <tr>
                      <td colSpan={4} style={{ padding: 0, borderBottom: '1px solid #e0e0e0', backgroundColor: '#fafafa', verticalAlign: 'top' }}>
                        <div className="dr-templates-items-grid-wrap" style={{ padding: '12px 14px' }}>
                          <GridComponent
                            key={`template-items-${t.Id}-${groupItemsByCategory}`}
                            ref={templateItemsGridRef}
                            dataSource={templateItemsCache[t.Id] || []}
                            height={320}
                            allowSorting={false}
                            allowResizing={true}
                            allowGrouping={groupItemsByCategory}
                            groupSettings={{ columns: groupItemsByCategory ? ['category'] : [], showDropArea: false, showGroupedColumn: groupItemsByCategory }}
                            editSettings={{ allowEditing: true, allowAdding: true, allowDeleting: false, mode: 'Normal' }}
                            selectionSettings={{ type: 'Multiple' }}
                            toolbar={[
                              { text: 'Add Row', id: 'templateAddRow', prefixIcon: 'e-add' },
                              { text: 'Edit', id: 'edit', prefixIcon: 'e-edit' },
                              { text: 'Update', id: 'update', prefixIcon: 'e-update' },
                              { text: 'Cancel', id: 'cancel', prefixIcon: 'e-cancel' },
                              { text: 'Delete Row', id: 'templateDeleteRow', prefixIcon: 'e-delete' },
                              { text: 'Load from Excel', id: 'templateLoadExcel', prefixIcon: 'e-icons e-excelexport' },
                            ]}
                            toolbarClick={(args) => handleTemplateItemsToolbarClick(args, t.Id)}
                            actionBegin={(args) => handleTemplateItemsActionBegin(args, t.Id)}
                            rowHeight={42}
                          >
                            <ColumnsDirective>
                              <ColumnDirective field="id" headerText="Id" visible={false} isPrimaryKey />
                              <ColumnDirective field="itemNumber" headerText="No." width="80" textAlign="Center" />
                              <ColumnDirective field="category" headerText="Category" width="140" />
                              <ColumnDirective field="itemText" headerText="Item" minWidth="200" />
                            </ColumnsDirective>
                            <Inject services={[Toolbar, Edit, Resize, Selection, Group]} />
                          </GridComponent>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default DesignReviewChecklistTemplatesMgmt;
