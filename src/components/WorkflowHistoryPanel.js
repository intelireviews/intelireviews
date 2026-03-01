import React, { useState, useEffect, useCallback } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { CheckCircle, XCircle, Clock, AlertTriangle, User, ChevronDown, ChevronRight } from 'lucide-react';

const WORKFLOWS_API = `${API_BASE_URL}/api/workflows`;

const STEP_STATUS_CONFIG = {
  Pending: { icon: Clock, color: '#bdbdbd', bg: '#f5f5f5', label: 'Waiting' },
  InProgress: { icon: Clock, color: '#1976d2', bg: '#e3f2fd', label: 'Awaiting Decision' },
  Approved: { icon: CheckCircle, color: '#388e3c', bg: '#e8f5e9', label: 'Approved' },
  Rejected: { icon: XCircle, color: '#c62828', bg: '#ffebee', label: 'Rejected' },
  Skipped: { icon: AlertTriangle, color: '#9e9e9e', bg: '#f5f5f5', label: 'Skipped' },
};

const WF_STATUS_CONFIG = {
  InProgress: { color: '#1976d2', label: 'In Progress' },
  Approved: { color: '#388e3c', label: 'Approved' },
  Rejected: { color: '#c62828', label: 'Rejected' },
  Cancelled: { color: '#757575', label: 'Cancelled' },
  Pending: { color: '#f57c00', label: 'Pending' },
};

function WorkflowHistoryPanel({ entityType, entityId, onViewMarkups }) {
  const [workflows, setWorkflows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedIds, setExpandedIds] = useState(new Set());

  const fetchAll = useCallback(async () => {
    if (!entityType || !entityId) return;
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const listRes = await fetch(`${WORKFLOWS_API}?entityType=${entityType}&entityId=${entityId}`, { headers });
      if (!listRes.ok) { setWorkflows([]); return; }
      const list = await listRes.json();
      if (!Array.isArray(list) || list.length === 0) { setWorkflows([]); return; }

      const detailed = await Promise.all(
        list.map(async (wf) => {
          try {
            const r = await fetch(`${WORKFLOWS_API}/${wf.Id}`, { headers });
            return r.ok ? await r.json() : wf;
          } catch { return wf; }
        })
      );
      setWorkflows(detailed);
      if (detailed.length > 0) setExpandedIds(new Set([detailed[0].Id]));
    } catch {
      setWorkflows([]);
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const toggleExpand = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  if (loading) {
    return <div style={{ padding: '16px', fontSize: '13px', color: '#999' }}>Loading workflow history...</div>;
  }
  if (workflows.length === 0) {
    return <div style={{ padding: '16px', fontSize: '13px', color: '#999' }}>No workflow history for this document.</div>;
  }

  return (
    <div>
      {workflows.map((wf) => {
        const wfConfig = WF_STATUS_CONFIG[wf.Status] || { color: '#999', label: wf.Status };
        const expanded = expandedIds.has(wf.Id);
        const steps = wf.Steps || [];

        return (
          <div key={wf.Id} style={{ marginBottom: '10px', border: '1px solid #e0e0e0', borderRadius: '6px', overflow: 'hidden' }}>
            <div
              onClick={() => toggleExpand(wf.Id)}
              style={{
                display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px',
                background: '#f8f9fa', cursor: 'pointer', userSelect: 'none',
              }}
            >
              {expanded ? <ChevronDown size={14} style={{ color: '#666' }} /> : <ChevronRight size={14} style={{ color: '#666' }} />}
              <span style={{
                fontSize: '11px', fontWeight: 600, padding: '2px 8px',
                borderRadius: '10px', color: '#fff', background: wfConfig.color,
              }}>
                {wfConfig.label}
              </span>
              <span style={{ fontSize: '12px', color: '#555', flex: 1 }}>
                {wf.InitiatedByName} &middot; {new Date(wf.InitiatedDate).toLocaleDateString()}
                {wf.CompletedDate && <> &rarr; {new Date(wf.CompletedDate).toLocaleDateString()}</>}
              </span>
            </div>

            {expanded && (
              <div style={{ padding: '12px 14px' }}>
                {steps.length > 0 && (
                  <div style={{ position: 'relative', paddingLeft: '28px', marginBottom: '12px' }}>
                    {steps.map((step, idx) => {
                      const config = STEP_STATUS_CONFIG[step.Status] || STEP_STATUS_CONFIG.Pending;
                      const IconComp = config.icon;
                      const isLast = idx === steps.length - 1;
                      return (
                        <div key={step.Id} style={{ position: 'relative', paddingBottom: isLast ? 0 : '12px' }}>
                          {!isLast && (
                            <div style={{
                              position: 'absolute', left: '-18px', top: '22px', bottom: 0,
                              width: '2px', background: step.Status === 'Approved' ? '#a5d6a7' : '#e0e0e0',
                            }} />
                          )}
                          <div style={{
                            position: 'absolute', left: '-26px', top: '2px',
                            width: '18px', height: '18px', borderRadius: '50%',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            background: config.bg, border: `2px solid ${config.color}`,
                          }}>
                            <IconComp size={9} style={{ color: config.color }} />
                          </div>
                          <div style={{
                            padding: '5px 10px', borderRadius: '5px',
                            border: '1px solid #eee', background: '#fff',
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <User size={11} style={{ color: '#999' }} />
                              <span style={{ fontSize: '12px', fontWeight: 500, color: '#333' }}>
                                {step.ApproverName}
                              </span>
                              <span style={{
                                fontSize: '10px', fontWeight: 500, padding: '1px 6px', borderRadius: '3px',
                                background: config.bg, color: config.color, marginLeft: 'auto',
                              }}>
                                {config.label}
                              </span>
                            </div>
                            {step.DecisionDate && (
                              <div style={{ fontSize: '10px', color: '#999', marginTop: '2px' }}>
                                {step.Decision} on {new Date(step.DecisionDate).toLocaleDateString()}
                              </div>
                            )}
                            {step.DecisionComments && (
                              <div style={{
                                fontSize: '11px', color: '#555', marginTop: '3px', padding: '4px 6px',
                                background: '#f9f9f9', borderRadius: '4px', fontStyle: 'italic',
                              }}>
                                &ldquo;{step.DecisionComments}&rdquo;
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {onViewMarkups && (
                  <button
                    type="button"
                    onClick={() => onViewMarkups(wf.Id)}
                    style={{
                      padding: '5px 12px', fontSize: '11px', fontWeight: 500, borderRadius: '5px',
                      border: '1px solid #7b1fa2', cursor: 'pointer', color: '#7b1fa2', background: '#f3e5f5',
                      display: 'inline-flex', alignItems: 'center', gap: '5px',
                    }}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" style={{ color: '#7b1fa2' }}>
                      <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
                      <path d="M14 2V8H20" stroke="currentColor" strokeWidth="1.5"/>
                      <path d="M9 13H15M9 17H12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                    </svg>
                    View Markups
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default WorkflowHistoryPanel;
