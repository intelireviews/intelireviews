import React, { useState, useEffect, useCallback } from 'react';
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
  return new Date(dueDate) < new Date(new Date().toDateString());
}

function ActionItemsList({ onNavigateToEntity }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('Open');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [availableEntityTypes, setAvailableEntityTypes] = useState([]);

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

  const handleDismiss = async (id) => {
    try {
      const headers = await getAuthHeaders();
      await fetch(`${ACTION_API}/${id}/dismiss`, { method: 'PUT', headers });
      setItems(prev => prev.filter(i => i.Id !== id));
    } catch (err) {
      // silent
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

  return (
    <div style={{ padding: '0' }}>
      <div style={{
        display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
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
            onClick={fetchItems}
            style={{
              marginLeft: 'auto', padding: '5px 12px', fontSize: '12px', borderRadius: '4px',
              border: '1px solid #ddd', background: '#fff', color: '#666', cursor: 'pointer',
            }}
          >
            Refresh
          </button>
        </div>
        {availableEntityTypes.length > 0 && (
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              onClick={() => setEntityTypeFilter('')}
              style={entityTypeFilter === '' ? pillActive : pillBase}
            >
              All Types
            </button>
            {availableEntityTypes.map(et => (
              <button
                key={et}
                onClick={() => setEntityTypeFilter(et)}
                style={entityTypeFilter === et ? pillActive : pillBase}
              >
                {et}
              </button>
            ))}
          </div>
        )}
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

      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {items.map(item => {
          const config = ACTION_TYPE_CONFIG[item.ActionType] || ACTION_TYPE_CONFIG.PendingResponse;
          const IconComp = config.icon;
          const overdue = item.Status === 'Open' && isOverdue(item.DueDate);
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
    </div>
  );
}

export default ActionItemsList;
