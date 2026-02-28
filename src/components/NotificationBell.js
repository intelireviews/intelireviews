import React, { useState, useEffect, useCallback, useRef } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { Bell } from 'lucide-react';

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

function NotificationBell({ onNavigateToEntity }) {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showDropdown, setShowDropdown] = useState(false);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef(null);

  const fetchCount = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${NOTIF_API}/count`, { headers });
      if (res.ok) {
        const data = await res.json();
        setUnreadCount(data.unread || 0);
      }
    } catch (err) {
      // silent
    }
  }, []);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${NOTIF_API}?limit=20`, { headers });
      if (res.ok) {
        const data = await res.json();
        setNotifications(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCount();
    const interval = setInterval(fetchCount, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchCount]);

  useEffect(() => {
    if (showDropdown) fetchNotifications();
  }, [showDropdown, fetchNotifications]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    if (showDropdown) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showDropdown]);

  const handleMarkRead = async (id) => {
    try {
      const headers = await getAuthHeaders();
      await fetch(`${NOTIF_API}/${id}/read`, { method: 'PUT', headers });
      setNotifications(prev => prev.map(n => n.Id === id ? { ...n, IsRead: true } : n));
      setUnreadCount(prev => Math.max(0, prev - 1));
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
    if (!notif.IsRead) handleMarkRead(notif.Id);
    if (onNavigateToEntity && notif.EntityType && notif.EntityId) {
      onNavigateToEntity(notif.EntityType, notif.EntityId);
    }
    setShowDropdown(false);
  };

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
          position: 'absolute', top: '100%', right: 0, width: '380px', maxHeight: '480px',
          background: '#fff', borderRadius: '8px', boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
          zIndex: 9999, overflow: 'hidden', border: '1px solid #e0e0e0',
        }}>
          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '12px 16px', borderBottom: '1px solid #eee', background: '#fafafa',
          }}>
            <span style={{ fontWeight: 600, fontSize: '14px', color: '#333' }}>Notifications</span>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                style={{
                  background: 'none', border: 'none', color: '#1976d2', cursor: 'pointer',
                  fontSize: '12px', fontWeight: 500, padding: '2px 6px', borderRadius: '4px',
                }}
              >
                Mark all read
              </button>
            )}
          </div>

          <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
            {loading && notifications.length === 0 && (
              <div style={{ padding: '24px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                Loading...
              </div>
            )}
            {!loading && notifications.length === 0 && (
              <div style={{ padding: '32px 24px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                <Bell size={32} style={{ color: '#ddd', marginBottom: '8px' }} />
                <div>No notifications yet</div>
              </div>
            )}
            {notifications.map(notif => {
              const typeConfig = TYPE_ICONS[notif.NotificationType] || { icon: '📌', color: '#666' };
              return (
                <div
                  key={notif.Id}
                  onClick={() => handleNotificationClick(notif)}
                  style={{
                    display: 'flex', gap: '10px', padding: '10px 16px', cursor: 'pointer',
                    borderBottom: '1px solid #f5f5f5',
                    background: notif.IsRead ? '#fff' : '#f0f7ff',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = notif.IsRead ? '#f9f9f9' : '#e3f0ff'}
                  onMouseLeave={(e) => e.currentTarget.style.background = notif.IsRead ? '#fff' : '#f0f7ff'}
                >
                  <div style={{
                    width: '32px', height: '32px', borderRadius: '50%', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: `${typeConfig.color}15`, fontSize: '16px',
                  }}>
                    {typeConfig.icon}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontSize: '13px', fontWeight: notif.IsRead ? 400 : 600, color: '#333',
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                      {notif.Title}
                    </div>
                    {notif.Message && (
                      <div style={{
                        fontSize: '12px', color: '#777', marginTop: '2px',
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      }}>
                        {notif.Message}
                      </div>
                    )}
                    <div style={{ fontSize: '11px', color: '#aaa', marginTop: '3px' }}>
                      {notif.EntityType && <span style={{ marginRight: '6px', color: '#999' }}>{notif.EntityType}</span>}
                      {timeAgo(notif.CreatedDate)}
                    </div>
                  </div>
                  {!notif.IsRead && (
                    <div style={{
                      width: '8px', height: '8px', borderRadius: '50%', background: '#1976d2',
                      flexShrink: 0, marginTop: '6px',
                    }} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
