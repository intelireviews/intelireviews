import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { Bell, ExternalLink, Check, Circle, CheckCheck, Mail, MailOpen } from 'lucide-react';

const NOTIF_API = `${API_BASE_URL}/api/notifications`;
const POLL_INTERVAL = 60000;

const TYPE_ICONS = {
  ApprovalRequest: { icon: '📋', color: '#1976d2' },
  ApprovalDecision: { icon: '✅', color: '#388e3c' },
  Reminder: { icon: '⏰', color: '#f57c00' },
  StatusChange: { icon: '🔄', color: '#7b1fa2' },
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

function getTimeBucket(dateStr) {
  const now = new Date();
  const date = new Date(dateStr);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const ms = startOfToday - date;
  if (date >= startOfToday) return 'Today';
  if (ms < 7 * 86400000) return 'Last 7 days';
  if (ms < 30 * 86400000) return 'Last 30 days';
  return 'Older';
}

const BUCKET_ORDER = ['Today', 'Last 7 days', 'Last 30 days', 'Older'];

const pillBase = {
  padding: '3px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 500,
  border: '1px solid #ddd', cursor: 'pointer', background: '#fff', color: '#555',
  transition: 'all 0.15s', whiteSpace: 'nowrap',
};
const pillActive = {
  ...pillBase,
  background: '#1976d2', color: '#fff', borderColor: '#1976d2',
};

const tabBase = {
  flex: 1, padding: '7px 0', fontSize: '12px', fontWeight: 500,
  background: 'none', border: 'none', borderBottom: '2px solid transparent',
  cursor: 'pointer', color: '#777', transition: 'all 0.15s',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
};
const tabActive = {
  ...tabBase,
  color: '#1976d2', borderBottomColor: '#1976d2', fontWeight: 600,
};

function NotificationBell({ onNavigateToEntity, selectedProject }) {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showDropdown, setShowDropdown] = useState(false);
  const [loading, setLoading] = useState(false);
  const [scopeAll, setScopeAll] = useState(true);
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [readTab, setReadTab] = useState('all');
  const [availableEntityTypes, setAvailableEntityTypes] = useState([]);
  const dropdownRef = useRef(null);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams();
    if (!scopeAll && selectedProject) {
      params.set('projectId', selectedProject);
    }
    if (entityTypeFilter) {
      params.set('entityType', entityTypeFilter);
    }
    return params;
  }, [scopeAll, selectedProject, entityTypeFilter]);

  const fetchCount = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams();
      if (!scopeAll && selectedProject) params.set('projectId', selectedProject);
      if (entityTypeFilter) params.set('entityType', entityTypeFilter);
      const res = await fetch(`${NOTIF_API}/count?${params.toString()}`, { headers });
      if (res.ok) {
        const data = await res.json();
        setUnreadCount(data.unread || 0);
      }
    } catch (err) {
      // silent
    }
  }, [scopeAll, selectedProject, entityTypeFilter]);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const params = buildParams();
      params.set('limit', '50');
      const res = await fetch(`${NOTIF_API}?${params.toString()}`, { headers });
      if (res.ok) {
        const data = await res.json();
        setNotifications(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      // silent
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  const fetchEntityTypes = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${NOTIF_API}/entity-types`, { headers });
      if (res.ok) {
        const data = await res.json();
        setAvailableEntityTypes(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      // silent
    }
  }, []);

  useEffect(() => {
    fetchCount();
    const interval = setInterval(fetchCount, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchCount]);

  useEffect(() => {
    if (showDropdown) {
      fetchNotifications();
      fetchCount();
      fetchEntityTypes();
    }
  }, [showDropdown, fetchNotifications, fetchCount, fetchEntityTypes]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    if (showDropdown) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showDropdown]);

  const handleToggleRead = async (e, notif) => {
    e.stopPropagation();
    try {
      const authHeaders = await getAuthHeaders();
      if (notif.IsRead) {
        await fetch(`${NOTIF_API}/${notif.Id}/read`, {
          method: 'PUT',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ unread: true }),
        });
        setNotifications(prev => prev.map(n => n.Id === notif.Id ? { ...n, IsRead: false } : n));
        setUnreadCount(prev => prev + 1);
      } else {
        await fetch(`${NOTIF_API}/${notif.Id}/read`, { method: 'PUT', headers: authHeaders });
        setNotifications(prev => prev.map(n => n.Id === notif.Id ? { ...n, IsRead: true } : n));
        setUnreadCount(prev => Math.max(0, prev - 1));
      }
    } catch (err) {
      // silent
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const headers = await getAuthHeaders();
      await fetch(`${NOTIF_API}/read-all`, { method: 'PUT', headers });
      setNotifications(prev => prev.map(n => ({ ...n, IsRead: true })));
      setUnreadCount(0);
    } catch (err) {
      // silent
    }
  };

  const handleNotificationClick = (notif) => {
    if (!notif.IsRead) {
      getAuthHeaders().then(h =>
        fetch(`${NOTIF_API}/${notif.Id}/read`, { method: 'PUT', headers: h })
      ).catch(() => {});
      setNotifications(prev => prev.map(n => n.Id === notif.Id ? { ...n, IsRead: true } : n));
      setUnreadCount(prev => Math.max(0, prev - 1));
    }
    if (onNavigateToEntity && notif.EntityType && notif.EntityId) {
      let options;
      if (notif.EntityType === 'Document') {
        options = {};
        if (notif.NotificationType === 'ApprovalDecision') options.showRejection = true;
        if (notif.WorkflowId) options.workflowId = notif.WorkflowId;
        if (notif.WorkflowStepId) options.workflowStepId = notif.WorkflowStepId;
        options = Object.keys(options).length > 0 ? options : undefined;
      } else {
        options = undefined;
      }
      onNavigateToEntity(notif.EntityType, notif.EntityId, notif.ProjectId, options);
    }
    setShowDropdown(false);
  };

  const filteredNotifications = useMemo(() => {
    if (readTab === 'unread') return notifications.filter(n => !n.IsRead);
    if (readTab === 'read') return notifications.filter(n => n.IsRead);
    return notifications;
  }, [notifications, readTab]);

  const grouped = useMemo(() => {
    const buckets = {};
    for (const notif of filteredNotifications) {
      const bucket = getTimeBucket(notif.CreatedDate);
      if (!buckets[bucket]) buckets[bucket] = [];
      buckets[bucket].push(notif);
    }
    return BUCKET_ORDER.filter(b => buckets[b]).map(b => ({ label: b, items: buckets[b] }));
  }, [filteredNotifications]);

  const totalCount = notifications.length;
  const unreadInView = notifications.filter(n => !n.IsRead).length;

  return (
    <div ref={dropdownRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <button
        onClick={() => setShowDropdown(prev => !prev)}
        className="e-inherit e-btn e-flat"
        style={{
          position: 'relative', padding: '8px', minWidth: 'auto',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
        title="Notifications"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span
            className="e-badge e-badge-danger e-badge-notification e-badge-overlap"
            style={{ position: 'absolute', top: '0px', right: '-2px', fontSize: '10px' }}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {showDropdown && (
        <div style={{
          position: 'absolute', top: '100%', right: 0, width: '420px', maxHeight: '560px',
          background: '#fff', borderRadius: '8px', boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
          zIndex: 9999, overflow: 'hidden', border: '1px solid #e0e0e0',
          display: 'flex', flexDirection: 'column',
        }}>
          {/* Header */}
          <div style={{
            padding: '14px 16px 0', background: '#fafafa', flexShrink: 0,
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <span style={{ fontWeight: 600, fontSize: '15px', color: '#222' }}>Notifications</span>
              {unreadCount > 0 && (
                <button
                  onClick={handleMarkAllRead}
                  style={{
                    background: 'none', border: 'none', color: '#1976d2', cursor: 'pointer',
                    fontSize: '12px', fontWeight: 500, padding: '2px 8px', borderRadius: '4px',
                    display: 'flex', alignItems: 'center', gap: '4px',
                  }}
                  title="Mark all as read"
                >
                  <CheckCheck size={13} />
                  Mark all read
                </button>
              )}
            </div>

            {/* Read status tabs */}
            <div style={{ display: 'flex', borderBottom: '1px solid #e0e0e0' }}>
              <button onClick={() => setReadTab('all')} style={readTab === 'all' ? tabActive : tabBase}>
                <Mail size={13} />
                All
                {totalCount > 0 && <span style={{ fontSize: '10px', opacity: 0.7 }}>({totalCount})</span>}
              </button>
              <button onClick={() => setReadTab('unread')} style={readTab === 'unread' ? tabActive : tabBase}>
                <Circle size={11} style={{ fill: readTab === 'unread' ? '#1976d2' : 'none' }} />
                Unread
                {unreadInView > 0 && readTab === 'all' && <span style={{
                  fontSize: '10px', background: '#1976d2', color: '#fff', borderRadius: '8px',
                  padding: '0 5px', lineHeight: '16px', fontWeight: 600,
                }}>{unreadInView}</span>}
              </button>
              <button onClick={() => setReadTab('read')} style={readTab === 'read' ? tabActive : tabBase}>
                <Check size={13} />
                Read
              </button>
            </div>
          </div>

          {/* Filters row */}
          <div style={{ padding: '8px 16px', background: '#fafafa', flexShrink: 0, borderBottom: '1px solid #eee' }}>
            <div style={{ display: 'flex', gap: '6px', marginBottom: availableEntityTypes.length > 0 ? '6px' : '0' }}>
              <button onClick={() => setScopeAll(true)} style={scopeAll ? pillActive : pillBase}>All Projects</button>
              <button onClick={() => setScopeAll(false)} style={!scopeAll ? pillActive : pillBase}>Current Project</button>
            </div>
            {availableEntityTypes.length > 0 && (
              <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                <button onClick={() => setEntityTypeFilter('')} style={entityTypeFilter === '' ? pillActive : pillBase}>All Types</button>
                {availableEntityTypes.map(et => (
                  <button key={et} onClick={() => setEntityTypeFilter(et)} style={entityTypeFilter === et ? pillActive : pillBase}>{et}</button>
                ))}
              </div>
            )}
          </div>

          {/* Notification list */}
          <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
            {loading && filteredNotifications.length === 0 && (
              <div style={{ padding: '32px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                Loading...
              </div>
            )}
            {!loading && filteredNotifications.length === 0 && (
              <div style={{ padding: '40px 24px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                <Bell size={36} style={{ color: '#ddd', marginBottom: '10px' }} />
                <div style={{ fontWeight: 500, color: '#888', marginBottom: '4px' }}>
                  {readTab === 'unread' ? 'No unread notifications' : readTab === 'read' ? 'No read notifications' : 'No notifications yet'}
                </div>
                <div style={{ fontSize: '12px', color: '#bbb' }}>
                  {readTab === 'unread' ? 'You\'re all caught up!' : 'Notifications will appear here'}
                </div>
              </div>
            )}

            {grouped.map(group => (
              <div key={group.label}>
                <div style={{
                  padding: '8px 16px 4px', fontSize: '11px', fontWeight: 600, color: '#888',
                  textTransform: 'uppercase', letterSpacing: '0.5px', background: '#fafbfc',
                  borderBottom: '1px solid #f0f0f0', position: 'sticky', top: 0, zIndex: 1,
                }}>
                  {group.label}
                </div>
                {group.items.map(notif => {
                  const typeConfig = TYPE_ICONS[notif.NotificationType] || { icon: '📌', color: '#666' };
                  const hasLink = notif.EntityType && notif.EntityId;
                  return (
                    <div
                      key={notif.Id}
                      onClick={() => handleNotificationClick(notif)}
                      style={{
                        display: 'flex', gap: '10px', padding: '10px 16px', cursor: 'pointer',
                        borderBottom: '1px solid #f5f5f5',
                        background: notif.IsRead ? '#fff' : '#f0f7ff',
                        borderLeft: notif.IsRead ? '3px solid transparent' : '3px solid #1976d2',
                        transition: 'background 0.15s', alignItems: 'flex-start',
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = notif.IsRead ? '#f9f9f9' : '#e3f0ff'}
                      onMouseLeave={(e) => e.currentTarget.style.background = notif.IsRead ? '#fff' : '#f0f7ff'}
                    >
                      {/* Icon */}
                      <div style={{
                        width: '32px', height: '32px', borderRadius: '50%', flexShrink: 0,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        background: `${typeConfig.color}15`, fontSize: '16px',
                      }}>
                        {typeConfig.icon}
                      </div>

                      {/* Content */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{
                          fontSize: '13px', fontWeight: notif.IsRead ? 400 : 600,
                          color: notif.IsRead ? '#555' : '#222',
                          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                        }}>
                          {notif.Title}
                        </div>
                        {notif.Message && (
                          <div style={{
                            fontSize: '12px', color: notif.IsRead ? '#999' : '#666', marginTop: '2px',
                            whiteSpace: 'pre-line', overflow: 'hidden',
                            display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical',
                          }}>
                            {notif.Message}
                          </div>
                        )}
                        <div style={{ fontSize: '11px', color: '#aaa', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {notif.EntityType && (
                            <span style={{
                              color: '#fff', background: typeConfig.color, borderRadius: '3px',
                              padding: '0 5px', fontSize: '10px', fontWeight: 600, lineHeight: '16px',
                            }}>
                              {notif.EntityType}
                            </span>
                          )}
                          <span>{timeAgo(notif.CreatedDate)}</span>
                        </div>
                      </div>

                      {/* Actions column */}
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', flexShrink: 0, paddingTop: '2px' }}>
                        <button
                          onClick={(e) => handleToggleRead(e, notif)}
                          title={notif.IsRead ? 'Mark as unread' : 'Mark as read'}
                          style={{
                            background: 'none', border: 'none', cursor: 'pointer', padding: '2px',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            borderRadius: '4px', color: notif.IsRead ? '#bbb' : '#1976d2',
                          }}
                          onMouseEnter={(e) => { e.currentTarget.style.background = '#eee'; }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; }}
                        >
                          {notif.IsRead ? <MailOpen size={14} /> : <Mail size={14} />}
                        </button>
                        {hasLink && (
                          <span
                            title={`Open ${notif.EntityType}`}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: '3px',
                              fontSize: '10px', fontWeight: 600, color: '#1976d2',
                              background: '#e3f2fd', borderRadius: '4px', padding: '2px 6px',
                            }}
                          >
                            <ExternalLink size={10} />
                            Open
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
