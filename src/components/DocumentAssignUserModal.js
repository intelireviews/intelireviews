import React, { useState, useEffect, useCallback, useRef } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { Search, UserPlus } from 'lucide-react';
import UserAvatar from './UserAvatar';

const MEMBERS_API = `${API_BASE_URL}/api/members`;
const DOCUMENTS_API = `${API_BASE_URL}/api/documents`;

function normalizeMembers(data) {
  if (!Array.isArray(data)) return [];
  return data.map(m => ({
    Id: m.MemberId || m.Id,
    DisplayName: m.MemberName || m.DisplayName || m.Email || m.MemberEmail || '(unknown)',
    Email: m.MemberEmail || m.Email || '',
  })).filter(m => m.Id);
}

function DocumentAssignUserModal({ isOpen, onClose, projectId, documentIds, onAssigned }) {
  const [members, setMembers] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fetchError, setFetchError] = useState(null);
  const searchRef = useRef(null);

  const fetchMembers = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setFetchError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${MEMBERS_API}/by-project/${projectId}`, { headers });
      if (res.ok) {
        const raw = await res.json();
        setMembers(normalizeMembers(raw));
      } else {
        setMembers([]);
        setFetchError('Failed to load project members.');
      }
    } catch (err) {
      console.error('fetchMembers error:', err);
      setFetchError('Failed to load members. Check your connection.');
      setMembers([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (isOpen) {
      fetchMembers();
      setSearchTerm('');
      setError(null);
    }
  }, [isOpen, fetchMembers]);

  useEffect(() => {
    if (isOpen && !loading && searchRef.current) {
      setTimeout(() => searchRef.current?.focus(), 100);
    }
  }, [isOpen, loading]);

  const MIN_SEARCH_CHARS = 2;
  const filteredMembers = members.filter(m => {
    if (!searchTerm || searchTerm.length < MIN_SEARCH_CHARS) return false;
    const term = searchTerm.toLowerCase();
    return (m.DisplayName || '').toLowerCase().includes(term) ||
           (m.Email || '').toLowerCase().includes(term);
  });

  const handleSelectMember = async (member) => {
    if (!documentIds || documentIds.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const results = await Promise.allSettled(
        documentIds.map(id =>
          fetch(`${DOCUMENTS_API}/${id}`, {
            method: 'PATCH',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ resourceMemberId: member.Id }),
          })
        )
      );
      const failed = results.filter(r => r.status === 'rejected' || (r.value && !r.value.ok));
      if (failed.length > 0) {
        let errMsg = failed.length === documentIds.length
          ? 'Failed to assign resource.'
          : `${documentIds.length - failed.length} assigned, ${failed.length} failed.`;
        const firstFail = failed.find(r => r.value && !r.value.ok);
        if (firstFail?.value) {
          try {
            const body = await firstFail.value.json();
            if (body?.error) errMsg = `${errMsg} (${body.error})`;
          } catch (_) { /* use default */ }
        }
        setError(errMsg);
        return;
      }
      if (onAssigned) onAssigned();
      onClose();
    } catch (err) {
        setError(err.message || 'Failed to assign resource.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const docCount = documentIds?.length || 0;

  return (
    <div className="rfi-modal-overlay" onClick={onClose} style={{ zIndex: 10001 }}>
      <div
        className="rfi-modal"
        style={{ width: '420px', maxWidth: '95vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rfi-modal-window-btns">
          <button className="rfi-modal-close" onClick={onClose} disabled={submitting}>&times;</button>
        </div>
        <div className="rfi-modal-header">
          <span className="rfi-header-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserPlus size={18} />
            Assign Resource to Document{docCount > 1 ? 's' : ''}
          </span>
        </div>
        <div style={{ margin: '8px 24px 0', padding: '8px 14px', background: '#f5f7fa', borderRadius: '6px', border: '1px solid #e0e0e0', fontSize: '13px', color: '#555' }}>
          {docCount} document{docCount !== 1 ? 's' : ''} selected
        </div>

        <div style={{ padding: '16px 24px', overflowY: 'auto', flex: 1 }}>
          {error && (
            <div style={{ padding: '8px 12px', background: '#ffebee', color: '#c62828', borderRadius: '4px', fontSize: '13px', marginBottom: '10px' }}>
              {error}
            </div>
          )}

          <div style={{ marginBottom: '14px' }}>
            <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '6px' }}>
              Search by name or email
            </label>
            <div style={{ position: 'relative', marginBottom: '6px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#aaa', pointerEvents: 'none' }} />
              <input
                ref={searchRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Type to search..."
                disabled={submitting}
                style={{
                  width: '100%', padding: '8px 12px 8px 32px', fontSize: '13px', border: '1px solid #ccc',
                  borderRadius: '6px', boxSizing: 'border-box', outline: 'none',
                }}
              />
            </div>
          </div>

          <div style={{
            border: '1px solid #e0e0e0', borderRadius: '6px', overflow: 'hidden',
            maxHeight: '280px', overflowY: 'auto', background: '#fff',
          }}>
            {loading && (
              <div style={{ padding: '20px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                Loading project members...
              </div>
            )}
            {!loading && fetchError && (
              <div style={{ padding: '16px', textAlign: 'center', color: '#c62828', fontSize: '13px' }}>
                {fetchError}
                <button onClick={fetchMembers} style={{ display: 'block', margin: '8px auto 0', padding: '4px 12px', fontSize: '12px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', cursor: 'pointer' }}>
                  Retry
                </button>
              </div>
            )}
            {!loading && !fetchError && members.length > 0 && searchTerm.length < MIN_SEARCH_CHARS && (
              <div style={{ padding: '16px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                Type at least {MIN_SEARCH_CHARS} characters to search members...
              </div>
            )}
            {!loading && !fetchError && filteredMembers.length === 0 && members.length > 0 && searchTerm.length >= MIN_SEARCH_CHARS && (
              <div style={{ padding: '16px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                No members matching &quot;{searchTerm}&quot;
              </div>
            )}
            {!loading && !fetchError && members.length === 0 && (
              <div style={{ padding: '16px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                No members found for this project.
              </div>
            )}
            {!loading && !fetchError && filteredMembers.map((m) => (
              <div
                key={m.Id}
                onClick={() => !submitting && handleSelectMember(m)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '10px',
                  padding: '8px 12px', cursor: submitting ? 'default' : 'pointer', fontSize: '13px',
                  borderBottom: '1px solid #f5f5f5',
                  opacity: submitting ? 0.6 : 1,
                }}
                onMouseEnter={(e) => !submitting && (e.currentTarget.style.background = '#f0f7ff')}
                onMouseLeave={(e) => (e.currentTarget.style.background = '#fff')}
              >
                <UserAvatar memberId={m.Id} displayName={m.DisplayName} email={m.Email} size={32} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500, color: '#333', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {m.DisplayName}
                  </div>
                  <div style={{ fontSize: '11px', color: '#999', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {m.Email}
                  </div>
                </div>
                <UserPlus size={14} style={{ color: '#bbb', flexShrink: 0 }} />
              </div>
            ))}
          </div>
        </div>

        <div className="rfi-modal-footer">
          <button className="cancel-btn" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

export default DocumentAssignUserModal;
