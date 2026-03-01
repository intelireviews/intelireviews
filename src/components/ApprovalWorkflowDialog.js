import React, { useState, useEffect, useCallback, useRef } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { Users, X, ChevronUp, ChevronDown, Search, UserPlus } from 'lucide-react';

const MEMBERS_API = `${API_BASE_URL}/api/members`;
const WORKFLOWS_API = `${API_BASE_URL}/api/workflows`;

function normalizeMembers(data) {
  if (!Array.isArray(data)) return [];
  return data.map(m => ({
    Id: m.MemberId || m.Id,
    DisplayName: m.MemberName || m.DisplayName || m.Email || m.MemberEmail || '(unknown)',
    Email: m.MemberEmail || m.Email || '',
    RoleName: m.RoleName || null,
  })).filter(m => m.Id);
}

function getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

const AVATAR_COLORS = ['#1976d2', '#388e3c', '#e65100', '#7b1fa2', '#c62828', '#00838f', '#4527a0', '#2e7d32', '#d84315', '#1565c0'];
function avatarColor(id) {
  return AVATAR_COLORS[(id || 0) % AVATAR_COLORS.length];
}

function ApprovalWorkflowDialog({ isOpen, onClose, projectId, entityType, entityId, entityLabel, onWorkflowStarted, embedded, submitDisabled, submitDisabledMessage }) {
  const [members, setMembers] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedApprovers, setSelectedApprovers] = useState([]);
  const [dueDate, setDueDate] = useState('');
  const [comments, setComments] = useState('');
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

      let data = [];
      const res1 = await fetch(`${MEMBERS_API}/by-project/${projectId}`, { headers });
      if (res1.ok) {
        const raw = await res1.json();
        data = normalizeMembers(raw);
      }

      if (data.length === 0) {
        setFetchError('No project members found. Please assign members to this project first in Member Management → Project Team.');
      }

      setMembers(data);
    } catch (err) {
      console.error('fetchMembers error:', err);
      setFetchError('Failed to load members. Check your connection.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (isOpen) {
      fetchMembers();
      setSelectedApprovers([]);
      setDueDate('');
      setComments('');
      setError(null);
      setSearchTerm('');
    }
  }, [isOpen, fetchMembers]);

  useEffect(() => {
    if (isOpen && !loading && searchRef.current) {
      setTimeout(() => searchRef.current?.focus(), 100);
    }
  }, [isOpen, loading]);

  const MIN_SEARCH_CHARS = 2;
  const availableMembers = members.filter(m => {
    if (selectedApprovers.some(a => a.memberId === m.Id)) return false;
    if (!searchTerm || searchTerm.length < MIN_SEARCH_CHARS) return false;
    const term = searchTerm.toLowerCase();
    return (m.DisplayName || '').toLowerCase().includes(term) ||
           (m.Email || '').toLowerCase().includes(term);
  });

  const addApprover = (member) => {
    setSelectedApprovers(prev => [
      ...prev,
      { memberId: member.Id, name: member.DisplayName, email: member.Email, stepOrder: prev.length + 1, stepType: 'Approval' }
    ]);
    setSearchTerm('');
    searchRef.current?.focus();
  };

  const removeApprover = (memberId) => {
    setSelectedApprovers(prev => {
      const filtered = prev.filter(a => a.memberId !== memberId);
      return filtered.map((a, i) => ({ ...a, stepOrder: i + 1 }));
    });
  };

  const moveApprover = (index, direction) => {
    setSelectedApprovers(prev => {
      const arr = [...prev];
      const newIndex = index + direction;
      if (newIndex < 0 || newIndex >= arr.length) return arr;
      [arr[index], arr[newIndex]] = [arr[newIndex], arr[index]];
      return arr.map((a, i) => ({ ...a, stepOrder: i + 1 }));
    });
  };

  const handleSubmit = async () => {
    if (selectedApprovers.length === 0) {
      setError('Please select at least one approver.');
      return;
    }
    if (!dueDate) {
      setError('Due Date is required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const body = {
        projectId,
        entityType,
        entityId,
        dueDate: dueDate || null,
        comments: comments || null,
        steps: selectedApprovers.map(a => ({
          memberId: a.memberId,
          stepOrder: a.stepOrder,
          stepType: a.stepType,
        })),
      };
      const res = await fetch(WORKFLOWS_API, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to start workflow');
      if (onWorkflowStarted) onWorkflowStarted(data);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const content = (
    <>
        {!embedded && (
          <>
            <div className="rfi-modal-window-btns">
              <button className="rfi-modal-close" onClick={onClose}>&times;</button>
            </div>
            <div className="rfi-modal-header">
              <span className="rfi-header-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={18} />
                Submit for Approval
              </span>
            </div>
            {entityLabel && (
              <div style={{ margin: '8px 24px 0', padding: '8px 14px', background: '#f5f7fa', borderRadius: '6px', border: '1px solid #e0e0e0', fontSize: '13px', color: '#555' }}>
                {entityLabel}
              </div>
            )}
          </>
        )}
        {embedded && entityLabel && (
          <div style={{ marginBottom: '12px', padding: '8px 12px', background: '#f5f7fa', borderRadius: '6px', border: '1px solid #e0e0e0', fontSize: '13px', color: '#555' }}>
            {entityLabel}
          </div>
        )}

        <div style={{ padding: embedded ? '0 0 16px 0' : '16px 24px', overflowY: 'auto', flex: 1 }}>
          {error && (
            <div style={{ padding: '8px 12px', background: '#ffebee', color: '#c62828', borderRadius: '4px', fontSize: '13px', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontWeight: 600 }}>Error:</span> {error}
            </div>
          )}

          {/* ── Selected Approvers (Approval Chain) ── */}
          {selectedApprovers.length > 0 && (
            <div style={{ marginBottom: '14px' }}>
              <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '6px' }}>
                Approval Chain ({selectedApprovers.length} step{selectedApprovers.length !== 1 ? 's' : ''})
              </label>
              <div style={{ border: '1px solid #e0e0e0', borderRadius: '8px', overflow: 'hidden' }}>
                {selectedApprovers.map((approver, index) => (
                  <div
                    key={approver.memberId}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '10px',
                      padding: '8px 12px', background: index % 2 === 0 ? '#fff' : '#fafbfc',
                      borderBottom: index < selectedApprovers.length - 1 ? '1px solid #f0f0f0' : 'none',
                    }}
                  >
                    <div style={{
                      width: '26px', height: '26px', borderRadius: '50%', flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: '#1976d2', color: '#fff', fontSize: '11px', fontWeight: 700,
                    }}>
                      {approver.stepOrder}
                    </div>
                    <div style={{
                      width: '30px', height: '30px', borderRadius: '50%', flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: avatarColor(approver.memberId), color: '#fff', fontSize: '11px', fontWeight: 600,
                    }}>
                      {getInitials(approver.name)}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 500, color: '#333', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{approver.name}</div>
                      <div style={{ fontSize: '11px', color: '#999', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{approver.email}</div>
                    </div>
                    <div style={{ display: 'flex', gap: '1px', flexShrink: 0 }}>
                      <button
                        onClick={() => moveApprover(index, -1)}
                        disabled={index === 0}
                        style={{
                          background: 'none', border: 'none', cursor: index === 0 ? 'default' : 'pointer',
                          padding: '3px', color: index === 0 ? '#ddd' : '#888', borderRadius: '3px',
                        }}
                        title="Move up"
                      >
                        <ChevronUp size={14} />
                      </button>
                      <button
                        onClick={() => moveApprover(index, 1)}
                        disabled={index === selectedApprovers.length - 1}
                        style={{
                          background: 'none', border: 'none',
                          cursor: index === selectedApprovers.length - 1 ? 'default' : 'pointer',
                          padding: '3px', color: index === selectedApprovers.length - 1 ? '#ddd' : '#888', borderRadius: '3px',
                        }}
                        title="Move down"
                      >
                        <ChevronDown size={14} />
                      </button>
                    </div>
                    <button
                      onClick={() => removeApprover(approver.memberId)}
                      style={{
                        background: 'none', border: 'none', cursor: 'pointer',
                        padding: '3px', color: '#ccc', borderRadius: '3px', flexShrink: 0,
                      }}
                      title="Remove approver"
                      onMouseEnter={(e) => e.currentTarget.style.color = '#c62828'}
                      onMouseLeave={(e) => e.currentTarget.style.color = '#ccc'}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: '11px', color: '#888', marginTop: '4px', fontStyle: 'italic' }}>
                Approvers are notified in sequence. Each must approve before the next is asked.
              </div>
            </div>
          )}

          {/* ── Member Picker ── */}
          <div style={{ marginBottom: '14px' }}>
            <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '6px' }}>
              {selectedApprovers.length === 0 ? (
                <>Select Approvers <span style={{ color: '#c62828', fontSize: '11px' }}>(required)</span></>
              ) : (
                'Add More Approvers'
              )}
            </label>

            {/* Search box */}
            <div style={{ position: 'relative', marginBottom: '6px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#aaa', pointerEvents: 'none' }} />
              <input
                ref={searchRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Type to search by name or email..."
                style={{
                  width: '100%', padding: '8px 12px 8px 32px', fontSize: '13px', border: '1px solid #ccc',
                  borderRadius: '6px', boxSizing: 'border-box', outline: 'none',
                  transition: 'border-color 0.15s',
                }}
                onFocus={(e) => e.target.style.borderColor = '#1976d2'}
                onBlur={(e) => e.target.style.borderColor = '#ccc'}
              />
              {searchTerm && (
                <button
                  onClick={() => { setSearchTerm(''); searchRef.current?.focus(); }}
                  style={{
                    position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: '#aaa',
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Member list (always visible, scrollable) */}
            <div style={{
              border: '1px solid #e0e0e0', borderRadius: '6px', overflow: 'hidden',
              maxHeight: '220px', overflowY: 'auto', background: '#fff',
            }}>
              {loading && (
                <div style={{ padding: '20px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                  <div style={{ marginBottom: '4px' }}>Loading project members...</div>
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

              {!loading && !fetchError && availableMembers.length === 0 && members.length > 0 && searchTerm.length >= MIN_SEARCH_CHARS && (
                <div style={{ padding: '16px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                  {`No members matching "${searchTerm}"`}
                </div>
              )}

              {!loading && !fetchError && members.length === 0 && (
                <div style={{ padding: '16px', textAlign: 'center', color: '#999', fontSize: '13px' }}>
                  No members found for this project.
                </div>
              )}

              {!loading && availableMembers.map((m, i) => (
                <div
                  key={m.Id}
                  onClick={() => addApprover(m)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px',
                    padding: '8px 12px', cursor: 'pointer', fontSize: '13px',
                    borderBottom: i < availableMembers.length - 1 ? '1px solid #f5f5f5' : 'none',
                    transition: 'background 0.1s',
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = '#f0f7ff'}
                  onMouseLeave={(e) => e.currentTarget.style.background = '#fff'}
                >
                  <div style={{
                    width: '32px', height: '32px', borderRadius: '50%', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: avatarColor(m.Id), color: '#fff', fontSize: '12px', fontWeight: 600,
                  }}>
                    {getInitials(m.DisplayName)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 500, color: '#333', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {m.DisplayName}
                    </div>
                    <div style={{ fontSize: '11px', color: '#999', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {m.Email}
                      {m.RoleName && <span style={{ marginLeft: '6px', color: '#aaa' }}>&middot; {m.RoleName}</span>}
                    </div>
                  </div>
                  <UserPlus size={14} style={{ color: '#bbb', flexShrink: 0 }} />
                </div>
              ))}
            </div>
          </div>

          {/* ── Due Date ── */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
            <div>
              <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>
                Due Date <span style={{ fontSize: '11px', color: '#c62828', fontWeight: 400 }}>(required)</span>
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                style={{
                  width: '100%', padding: '6px 8px', fontSize: '13px',
                  border: `1px solid ${!dueDate ? '#e57373' : '#ccc'}`, borderRadius: '4px', boxSizing: 'border-box',
                }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              {selectedApprovers.length > 0 && (
                <div style={{ fontSize: '12px', color: '#1976d2', fontWeight: 500, padding: '6px 0' }}>
                  {selectedApprovers.length} approver{selectedApprovers.length !== 1 ? 's' : ''} selected
                </div>
              )}
            </div>
          </div>

          {/* ── Comments ── */}
          <div style={{ marginBottom: '4px' }}>
            <label style={{ fontWeight: 600, fontSize: '13px', color: '#333', display: 'block', marginBottom: '4px' }}>
              Comments <span style={{ fontSize: '11px', color: '#999', fontWeight: 400 }}>(optional)</span>
            </label>
            <textarea
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Add any notes for the approvers..."
              rows={2}
              style={{
                width: '100%', padding: '8px 10px', fontSize: '13px',
                border: '1px solid #ccc', borderRadius: '6px', boxSizing: 'border-box',
                resize: 'vertical', fontFamily: 'inherit',
              }}
            />
          </div>
        </div>

        {(embedded && submitDisabledMessage) && (
            <div style={{ padding: '8px 12px', marginBottom: '10px', background: '#fff3e0', color: '#e65100', borderRadius: '6px', fontSize: '13px' }}>
              {submitDisabledMessage}
            </div>
          )}
        <div className="rfi-modal-footer">
          <button className="cancel-btn" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            className="save-btn"
            onClick={handleSubmit}
            disabled={submitting || selectedApprovers.length === 0 || submitDisabled}
            style={{
              opacity: (selectedApprovers.length === 0 || submitDisabled) ? 0.5 : 1,
              background: (selectedApprovers.length === 0 || submitDisabled) ? '#9e9e9e' : '#1565c0',
            }}
          >
            {submitting ? 'Submitting...' : (
              <>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="22" y1="2" x2="11" y2="13"></line>
                  <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                </svg>
                Submit for Approval ({selectedApprovers.length})
              </>
            )}
          </button>
        </div>
      </>
  );

  if (embedded) {
    return (
      <div style={{ borderTop: '1px solid #eee', marginTop: '16px', paddingTop: '16px' }}>
        <div style={{ fontSize: '14px', fontWeight: 600, color: '#333', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Users size={16} />
          Submit for Approval
        </div>
        {content}
      </div>
    );
  }

  return (
    <div className="rfi-modal-overlay" onClick={onClose} style={{ zIndex: 10001 }}>
      <div className="rfi-modal" style={{ width: '620px', maxWidth: '95vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }} onClick={(e) => e.stopPropagation()}>
        {content}
      </div>
    </div>
  );
}

export default ApprovalWorkflowDialog;
