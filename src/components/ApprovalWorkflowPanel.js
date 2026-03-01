import React, { useState, useEffect, useCallback } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { CheckCircle, XCircle, Clock, AlertTriangle, User } from 'lucide-react';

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

function ApprovalWorkflowPanel({ projectId, entityType, entityId, onStatusChange, onOpenReview }) {
  const [workflow, setWorkflow] = useState(null);
  const [loading, setLoading] = useState(false);
  const [decisionComments, setDecisionComments] = useState('');
  const [deciding, setDeciding] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState(null);

  const fetchWorkflow = useCallback(async () => {
    if (!entityType || !entityId) return;
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${WORKFLOWS_API}?entityType=${entityType}&entityId=${entityId}`, { headers });
      if (res.ok) {
        const data = await res.json();
        const active = Array.isArray(data) ? data.find(w => ['InProgress', 'Pending'].includes(w.Status)) : null;
        const latest = Array.isArray(data) && data.length > 0 ? data[0] : null;
        const target = active || latest;
        if (target) {
          const detailRes = await fetch(`${WORKFLOWS_API}/${target.Id}`, { headers });
          if (detailRes.ok) {
            setWorkflow(await detailRes.json());
          }
        } else {
          setWorkflow(null);
        }
      }
    } catch (err) {
      console.error('fetchWorkflow error:', err);
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => {
    fetchWorkflow();
  }, [fetchWorkflow]);

  const handleDecision = async (stepId, decision) => {
    if (decision === 'Rejected' && !decisionComments.trim()) {
      setError('Comments are required when rejecting.');
      return;
    }
    setDeciding(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${WORKFLOWS_API}/${workflow.Id}/steps/${stepId}/decide`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, comments: decisionComments || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Decision failed');
      setWorkflow(data);
      setDecisionComments('');
      if (onStatusChange) onStatusChange(data.Status);
    } catch (err) {
      setError(err.message);
    } finally {
      setDeciding(false);
    }
  };

  const handleCancel = async () => {
    if (!workflow) return;
    setCancelling(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${WORKFLOWS_API}/${workflow.Id}/cancel`, {
        method: 'POST', headers,
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Cancel failed');
      }
      await fetchWorkflow();
      if (onStatusChange) onStatusChange('Draft');
    } catch (err) {
      setError(err.message);
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '12px', color: '#999', fontSize: '13px', textAlign: 'center' }}>
        Loading workflow...
      </div>
    );
  }

  if (!workflow) {
    return (
      <div style={{ padding: '12px', color: '#999', fontSize: '13px', textAlign: 'center', fontStyle: 'italic' }}>
        No approval workflow has been started for this item.
      </div>
    );
  }

  const wfConfig = WF_STATUS_CONFIG[workflow.Status] || WF_STATUS_CONFIG.Pending;
  const steps = workflow.Steps || [];
  const activeStep = steps.find(s => s.Status === 'InProgress');

  return (
    <div style={{ padding: '0' }}>
      {/* Workflow Header */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 14px', background: '#f8f9fa', borderRadius: '6px', marginBottom: '12px',
        border: '1px solid #e0e0e0',
      }}>
        <div>
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#333' }}>
            Approval Workflow
            <span style={{
              marginLeft: '8px', fontSize: '11px', fontWeight: 600, padding: '2px 8px',
              borderRadius: '10px', color: '#fff', background: wfConfig.color,
            }}>
              {wfConfig.label}
            </span>
          </div>
          <div style={{ fontSize: '11px', color: '#999', marginTop: '2px' }}>
            Started by {workflow.InitiatedByName} on {new Date(workflow.InitiatedDate).toLocaleDateString()}
            {workflow.DueDate && <> &middot; Due {new Date(workflow.DueDate).toLocaleDateString()}</>}
          </div>
        </div>
        {workflow.Status === 'InProgress' && (
          <button
            onClick={handleCancel}
            disabled={cancelling}
            style={{
              padding: '4px 10px', fontSize: '11px', borderRadius: '4px', cursor: 'pointer',
              border: '1px solid #e57373', background: '#fff', color: '#c62828', fontWeight: 500,
            }}
          >
            {cancelling ? '...' : 'Cancel Workflow'}
          </button>
        )}
      </div>

      {error && (
        <div style={{ padding: '8px 12px', background: '#ffebee', color: '#c62828', borderRadius: '4px', fontSize: '13px', marginBottom: '12px' }}>
          {error}
        </div>
      )}

      {/* Steps Timeline */}
      <div style={{ position: 'relative', paddingLeft: '28px', marginBottom: '16px' }}>
        {steps.map((step, index) => {
          const config = STEP_STATUS_CONFIG[step.Status] || STEP_STATUS_CONFIG.Pending;
          const IconComp = config.icon;
          const isLast = index === steps.length - 1;

          return (
            <div key={step.Id} style={{ position: 'relative', paddingBottom: isLast ? 0 : '16px' }}>
              {/* Vertical line */}
              {!isLast && (
                <div style={{
                  position: 'absolute', left: '-18px', top: '24px', bottom: 0,
                  width: '2px', background: step.Status === 'Approved' ? '#a5d6a7' : '#e0e0e0',
                }} />
              )}
              {/* Step circle */}
              <div style={{
                position: 'absolute', left: '-26px', top: '2px',
                width: '20px', height: '20px', borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: config.bg, border: `2px solid ${config.color}`,
              }}>
                <IconComp size={10} style={{ color: config.color }} />
              </div>

              {/* Step content */}
              <div style={{
                padding: '6px 12px', borderRadius: '6px',
                border: step.Status === 'InProgress' ? `1px solid ${config.color}` : '1px solid #eee',
                background: step.Status === 'InProgress' ? config.bg : '#fff',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <User size={12} style={{ color: '#999' }} />
                  <span style={{ fontSize: '13px', fontWeight: 500, color: '#333' }}>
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
                  <div style={{ fontSize: '11px', color: '#999', marginTop: '2px' }}>
                    {step.Decision} on {new Date(step.DecisionDate).toLocaleDateString()}
                  </div>
                )}
                {step.DecisionComments && (
                  <div style={{
                    fontSize: '12px', color: '#555', marginTop: '4px', padding: '6px 8px',
                    background: '#f9f9f9', borderRadius: '4px', fontStyle: 'italic',
                  }}>
                    "{step.DecisionComments}"
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* View Markups link for completed workflows */}
      {workflow.Status !== 'InProgress' && workflow.Status !== 'Pending' && onOpenReview && (
        <div style={{ marginBottom: '12px' }}>
          <button
            type="button"
            onClick={() => onOpenReview(workflow.Id)}
            style={{
              padding: '6px 14px', fontSize: '12px', fontWeight: 500, borderRadius: '6px',
              border: '1px solid #7b1fa2', cursor: 'pointer', color: '#7b1fa2', background: '#f3e5f5',
              display: 'inline-flex', alignItems: 'center', gap: '6px',
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ color: '#7b1fa2' }}>
              <path d="M14 2H6C4.9 2 4 2.9 4 4V20C4 21.1 4.9 22 6 22H18C19.1 22 20 21.1 20 20V8L14 2Z" fill="currentColor" opacity="0.3"/>
              <path d="M14 2V8H20" stroke="currentColor" strokeWidth="1.5"/>
              <path d="M9 13H15M9 17H12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
            View Markups
          </button>
        </div>
      )}

      {/* Decision Panel (for active step) */}
      {activeStep && workflow.Status === 'InProgress' && (
        <div style={{
          padding: '14px', background: '#f0f7ff', borderRadius: '8px',
          border: '1px solid #bbdefb',
        }}>
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#1565c0', marginBottom: '8px' }}>
            Your Decision Required
          </div>
          <textarea
            value={decisionComments}
            onChange={(e) => setDecisionComments(e.target.value)}
            placeholder="Add comments (required for reject)..."
            rows={2}
            style={{
              width: '100%', padding: '8px 10px', fontSize: '13px',
              border: '1px solid #ccc', borderRadius: '6px', boxSizing: 'border-box',
              resize: 'vertical', fontFamily: 'inherit', marginBottom: '10px',
            }}
          />
          {onOpenReview && (
            <div style={{ marginBottom: '10px' }}>
              <button
                type="button"
                onClick={() => onOpenReview(workflow.Id)}
                style={{
                  padding: '6px 14px', fontSize: '12px', fontWeight: 500, borderRadius: '6px',
                  border: '1px solid #7b1fa2', cursor: 'pointer', color: '#7b1fa2', background: '#f3e5f5',
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ color: '#7b1fa2' }}>
                  <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z" fill="currentColor" opacity="0.3"/>
                  <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" fill="currentColor"/>
                </svg>
                Review &amp; Annotate PDF
              </button>
            </div>
          )}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              onClick={() => handleDecision(activeStep.Id, 'Approved')}
              disabled={deciding}
              style={{
                padding: '6px 16px', fontSize: '13px', fontWeight: 600, borderRadius: '6px',
                border: 'none', cursor: 'pointer', color: '#fff', background: '#388e3c',
                display: 'flex', alignItems: 'center', gap: '6px',
              }}
            >
              <CheckCircle size={14} /> Approve
            </button>
            <button
              onClick={() => handleDecision(activeStep.Id, 'Rejected')}
              disabled={deciding}
              style={{
                padding: '6px 16px', fontSize: '13px', fontWeight: 600, borderRadius: '6px',
                border: 'none', cursor: 'pointer', color: '#fff', background: '#c62828',
                display: 'flex', alignItems: 'center', gap: '6px',
              }}
            >
              <XCircle size={14} /> Reject
            </button>
          </div>
        </div>
      )}

    </div>
  );
}

export default ApprovalWorkflowPanel;
