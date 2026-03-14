import React, { useState, useEffect, useCallback, useMemo } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { ClipboardList, CheckCircle, AlertTriangle, Clock, X } from 'lucide-react';

const ACTION_API = `${API_BASE_URL}/api/action-items`;

const PRIORITY_COLORS = {
  Urgent: '#c62828',
  High: '#e65100',
  Normal: '#1976d2',
  Low: '#757575',
};

const ACTION_TYPE_CONFIG = {
  PendingResponse: { label: 'Pending Response', icon: Clock, color: '#1976d2' },
  ReviewRequired: { label: 'Review Required', icon: ClipboardList, color: '#7b1fa2' },
  Overdue: { label: 'Overdue', icon: AlertTriangle, color: '#c62828' },
};

function timeAgo(dateStr) {
  const now = new Date();
  const date = new Date(dateStr);
  const diff = Math.floor((now - date) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return date.toLocaleDateString();
}

function isOverdue(dueDate) {
  if (!dueDate) return false;
  let d;
  const str = typeof dueDate === 'string' ? dueDate : (dueDate instanceof Date ? dueDate.toISOString() : null);
  if (str && /^\d{4}-\d{2}-\d{2}/.test(str)) {
    const [y, m, day] = str.split(/[T\s]/)[0].split('-').map(Number);
    d = new Date(y, m - 1, day);
  } else {
    d = dueDate instanceof Date ? dueDate : new Date(dueDate);
  }
  if (isNaN(d.getTime())) return false;
  const today = new Date();
  const dueDateOnly = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return dueDateOnly.getTime() < todayOnly.getTime();
}

function ActionItemsList({ onNavigateToEntity }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('Open');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [availableEntityTypes, setAvailableEntityTypes] = useState([]);
  const [dateFilterFrom, setDateFilterFrom] = useState('');
  const [dateFilterTo, setDateFilterTo] = useState('');
  const [showOverdueOnly, setShowOverdueOnly] = useState(false);
  const [showDeleteAllModal, setShowDeleteAllModal] = useState(false);

  const fetchEntityTypes = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${ACTION_API}/entity-types`, { headers });
      if (res.ok) {
        const data = await res.json();
        setAvailableEntityTypes(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      // silent
    }
  }, []);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams();
      if (filter) params.set('status', filter);
      if (entityTypeFilter) params.set('entityType', entityTypeFilter);
      const url = params.toString() ? `${ACTION_API}?${params.toString()}` : ACTION_API;
      const res = await fetch(url, { headers });
      if (res.ok) {
        const data = await res.json();
        setItems(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('fetchActionItems error:', err);
    } finally {
      setLoading(false);
    }
  }, [filter, entityTypeFilter]);

  useEffect(() => {
    fetchEntityTypes();
  }, [fetchEntityTypes]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  // Client-side date filter by DueDate + overdue toggle
  const filteredItems = useMemo(() => {
    let result = items;
    if (dateFilterFrom || dateFilterTo) {
      result = result.filter((item) => {
        const d = item.DueDate ? new Date(item.DueDate) : null;
        if (!d || isNaN(d.getTime())) return false;
        const from = dateFilterFrom ? new Date(dateFilterFrom) : null;
        const to = dateFilterTo ? new Date(dateFilterTo) : null;
        if (from && d < from) return false;
        if (to && d > to) return false;
        return true;
      });
    }
    if (showOverdueOnly) {
      result = result.filter((item) => (item.Status || '').trim() === 'Open' && isOverdue(item.DueDate));
    }
    return result;
  }, [items, dateFilterFrom, dateFilterTo, showOverdueOnly]);

  const hasActiveFilters = dateFilterFrom || dateFilterTo || showOverdueOnly || filter || entityTypeFilter;

  const handleClearFilters = () => {
    setDateFilterFrom('');
    setDateFilterTo('');
    setShowOverdueOnly(false);
    setFilter('');
    setEntityTypeFilter('');
  };

  const handleDismiss = async (id) => {
    try {
      const headers = await getAuthHeaders();
      await fetch(`${ACTION_API}/${id}/dismiss`, { method: 'PUT', headers });
      setItems(prev => prev.filter(i => i.Id !== id));
    } catch (err) {
      // silent
    }
  };

  const handleDeleteAll = async () => {
    const idsToDismiss = filteredItems.map((i) => i.Id);
    if (idsToDismiss.length === 0) return;
    setShowDeleteAllModal(false);
    try {
      const response = await fetch(`${ACTION_API}/bulk-dismiss`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ ids: idsToDismiss }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to dismiss tasks');
      }
      await fetchItems();
    } catch (err) {
      console.error('bulk-dismiss error:', err);
      await fetchItems();
    }
  };

  const handleItemClick = (item) => {
    if (onNavigateToEntity && item.EntityType && item.EntityId) {
      let options;
      if (item.EntityType === 'Document') {
        options = {};
        if (item.ActionType === 'Resubmit') options.showRejection = true;
        if (item.WorkflowId) options.workflowId = item.WorkflowId;
        if (item.WorkflowStepId) options.workflowStepId = item.WorkflowStepId;
        options = Object.keys(options).length > 0 ? options : undefined;
      } else if (item.EntityType === 'RFI') {
        options = {};
        if (item.WorkflowId) options.workflowId = item.WorkflowId;
        if (item.WorkflowStepId) options.workflowStepId = item.WorkflowStepId;
        if (item.ActionType === 'Resubmit') options.showRejection = true;
        options = Object.keys(options).length > 0 ? options : undefined;
      } else {
        options = undefined;
      }
      onNavigateToEntity(item.EntityType, item.EntityId, item.ProjectId, options);
    }
  };

  const emptyMsgParts = [filter && filter.toLowerCase(), entityTypeFilter].filter(Boolean);
  const emptyMsg = emptyMsgParts.length ? `No ${emptyMsgParts.join(' ')} action items.` : 'No action items.';

  const pillBase = {
    padding: '5px 14px', fontSize: '12px', borderRadius: '16px', cursor: 'pointer',
    border: '1px solid #ddd', background: '#fff', color: '#666', fontWeight: 400, transition: 'all 0.15s',
  };
  const pillActive = {
    ...pillBase,
    border: '1px solid #1976d2', background: '#e3f2fd', color: '#1565c0', fontWeight: 600,
  };

  const btnSecondary = {
    padding: '5px 12px', fontSize: '12px', borderRadius: '4px',
    border: '1px solid #666', background: '#fff', color: '#666', cursor: 'pointer',
  };

  return (
    <div style={{ padding: '0' }}>
      <div style={{
        padding: '12px 14px', marginBottom: '16px', borderRadius: '8px',
        background: '#fafafa', border: '1px solid #eee',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
          {['Open', 'Completed', 'Dismissed', ''].map(f => (
            <button
              key={f || 'all'}
              onClick={() => setFilter(f)}
              style={filter === f ? pillActive : pillBase}
            >
              {f || 'All'}
            </button>
          ))}
          <button
            onClick={() => {
              const willEnable = !showOverdueOnly;
              setShowOverdueOnly(willEnable);
              if (willEnable && filter && filter !== 'Open') setFilter('Open');
            }}
            style={showOverdueOnly ? pillActive : pillBase}
          >
            Overdue only
          </button>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
            <button onClick={fetchItems} style={btnSecondary}>
              Refresh
            </button>
            <button
              onClick={handleClearFilters}
              disabled={!hasActiveFilters}
              style={{ ...btnSecondary, cursor: hasActiveFilters ? 'pointer' : 'not-allowed', opacity: hasActiveFilters ? 1 : 0.6 }}
            >
              Clear Filters
            </button>
            <button
              onClick={() => setShowDeleteAllModal(true)}
              disabled={filteredItems.length === 0}
              style={{
                padding: '5px 12px', fontSize: '12px', borderRadius: '4px',
                border: '1px solid #c62828', background: '#fff', color: '#c62828',
                cursor: filteredItems.length > 0 ? 'pointer' : 'not-allowed',
                opacity: filteredItems.length > 0 ? 1 : 0.6,
              }}
            >
              Delete All
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '12px', color: '#666' }}>Due date:</span>
          <input
            type="date"
            value={dateFilterFrom}
            onChange={(e) => setDateFilterFrom(e.target.value)}
            style={{ padding: '5px 10px', fontSize: '12px', borderRadius: '4px', border: '1px solid #ddd' }}
          />
          <input
            type="date"
            value={dateFilterTo}
            onChange={(e) => setDateFilterTo(e.target.value)}
            style={{ padding: '5px 10px', fontSize: '12px', borderRadius: '4px', border: '1px solid #ddd' }}
          />
          {availableEntityTypes.length > 0 && (
            <>
              <span style={{ fontSize: '12px', color: '#999', marginLeft: '8px' }}>|</span>
              {['', ...availableEntityTypes].map(et => (
                <button
                  key={et || '_all'}
                  onClick={() => setEntityTypeFilter(et)}
                  style={entityTypeFilter === et ? pillActive : pillBase}
                >
                  {et || 'All Types'}
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      {loading && items.length === 0 && (
        <div style={{ padding: '32px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
          Loading action items...
        </div>
      )}

      {!loading && items.length === 0 && (
        <div style={{
          padding: '48px 24px', textAlign: 'center', color: '#999',
          background: '#fafafa', borderRadius: '8px', border: '1px solid #eee',
        }}>
          <CheckCircle size={40} style={{ color: '#c8e6c9', marginBottom: '12px' }} />
          <div style={{ fontSize: '15px', fontWeight: 500, color: '#666', marginBottom: '4px' }}>
            All caught up!
          </div>
          <div style={{ fontSize: '13px' }}>
            {emptyMsg}
          </div>
        </div>
      )}

      {!loading && items.length > 0 && filteredItems.length === 0 && (
        <div style={{
          padding: '24px', textAlign: 'center', color: '#999', fontSize: '13px',
          background: '#fafafa', borderRadius: '8px', border: '1px solid #eee',
        }}>
          {showOverdueOnly
            ? 'No overdue items. Overdue = Open items with a due date before today.'
            : 'No tasks match the current filters.'}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {filteredItems.map(item => {
          const config = ACTION_TYPE_CONFIG[item.ActionType] || ACTION_TYPE_CONFIG.PendingResponse;
          const IconComp = config.icon;
          const overdue = (item.Status || '').trim() === 'Open' && isOverdue(item.DueDate);
          const priorityColor = PRIORITY_COLORS[item.Priority] || PRIORITY_COLORS.Normal;

          return (
            <div
              key={item.Id}
              onClick={() => handleItemClick(item)}
              style={{
                display: 'flex', alignItems: 'flex-start', gap: '12px',
                padding: '12px 14px', borderRadius: '8px', cursor: 'pointer',
                border: overdue ? '1px solid #ffcdd2' : '1px solid #eee',
                background: overdue ? '#fff5f5' : item.Status === 'Completed' ? '#f9fdf9' : '#fff',
                transition: 'all 0.15s',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.08)'; e.currentTarget.style.borderColor = '#ccc'; }}
              onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'none'; e.currentTarget.style.borderColor = overdue ? '#ffcdd2' : '#eee'; }}
            >
              <div style={{
                width: '34px', height: '34px', borderRadius: '8px', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: `${config.color}12`,
              }}>
                <IconComp size={16} style={{ color: config.color }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: '13px', fontWeight: 600, color: '#333',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {item.Title}
                </div>
                {item.Description && (
                  <div style={{
                    fontSize: '12px', color: '#777', marginTop: '2px',
                    whiteSpace: 'pre-line', overflow: 'hidden',
                    display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical',
                  }}>
                    {item.Description}
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                  <span style={{
                    fontSize: '10px', fontWeight: 600, color: '#fff', padding: '1px 6px',
                    borderRadius: '3px', background: priorityColor, textTransform: 'uppercase',
                  }}>
                    {item.Priority}
                  </span>
                  <span style={{
                    fontSize: '10px', padding: '1px 6px', borderRadius: '3px',
                    background: `${config.color}15`, color: config.color, fontWeight: 500,
                  }}>
                    {config.label}
                  </span>
                  {item.EntityType && (
                    <span style={{ fontSize: '11px', color: '#999' }}>{item.EntityType}</span>
                  )}
                  {item.DueDate && (
                    <span style={{
                      fontSize: '11px', color: overdue ? '#c62828' : '#999',
                      fontWeight: overdue ? 600 : 400,
                    }}>
                      {overdue ? '⚠ Overdue: ' : 'Due: '}
                      {new Date(item.DueDate).toLocaleDateString()}
                    </span>
                  )}
                  <span style={{ fontSize: '11px', color: '#bbb' }}>{timeAgo(item.CreatedDate)}</span>
                </div>
              </div>
              {item.Status === 'Open' && (
                <button
                  onClick={(e) => { e.stopPropagation(); handleDismiss(item.Id); }}
                  title="Dismiss"
                  style={{
                    background: 'none', border: 'none', cursor: 'pointer', padding: '4px',
                    color: '#bbb', borderRadius: '4px', flexShrink: 0,
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.color = '#999'}
                  onMouseLeave={(e) => e.currentTarget.style.color = '#bbb'}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Dismiss Visible Tasks Confirmation Modal */}
      {showDeleteAllModal && (
        <div
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 10000,
            display: 'flex', justifyContent: 'center', alignItems: 'center',
          }}
          onClick={() => setShowDeleteAllModal(false)}
        >
          <div
            style={{
              backgroundColor: '#fff', borderRadius: '8px', padding: '24px',
              width: '460px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 20px 0', fontSize: '18px', color: '#c62828', borderBottom: '1px solid #eee', paddingBottom: '12px' }}>
              Dismiss Visible Tasks
            </h3>
            <p style={{ margin: '0 0 12px 0', fontSize: '14px', color: '#555' }}>
              Dismiss the <strong>{filteredItems.length}</strong> task(s) currently visible (after filters)? They will be removed from your list.
            </p>
            <p style={{ margin: '0 0 20px 0', fontSize: '13px', color: '#666' }}>
              This action cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid #eee', paddingTop: '16px' }}>
              <button
                onClick={() => setShowDeleteAllModal(false)}
                style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #ccc', backgroundColor: '#f5f5f5', color: '#333' }}
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteAll}
                style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #c62828', backgroundColor: '#c62828', color: '#fff' }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ActionItemsList;
