import React, { useState, useEffect, useCallback, useRef } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { CheckCircle, XCircle } from 'lucide-react';
import PDFViewer from './PDFViewer';
import './RFI.css';

const WORKFLOWS_API = `${API_BASE_URL}/api/workflows`;
const MEMBERS_ME_API = `${API_BASE_URL}/api/members/me`;

const STEP_STATUS_CONFIG = {
  Pending: { color: '#bdbdbd', bg: '#f5f5f5', label: 'Waiting' },
  InProgress: { color: '#1976d2', bg: '#e3f2fd', label: 'Awaiting Decision' },
  Approved: { color: '#388e3c', bg: '#e8f5e9', label: 'Approved' },
  Rejected: { color: '#c62828', bg: '#ffebee', label: 'Rejected' },
  Skipped: { color: '#9e9e9e', bg: '#f5f5f5', label: 'Skipped' },
};

function DocumentApprovalModal({
  documentId,
  workflowId: workflowIdProp,
  workflowStepId,
  projectId,
  docNumber,
  docTitle,
  onClose,
  onDecisionComplete,
  fullScreenOnly,
}) {
  const [workflow, setWorkflow] = useState(null);
  const [loading, setLoading] = useState(true);
  const [comments, setComments] = useState('');
  const [deciding, setDeciding] = useState(false);
  const [error, setError] = useState(null);
  const [showSigningPad, setShowSigningPad] = useState(false);
  const [currentUserDisplayName, setCurrentUserDisplayName] = useState(null);
  const [authorFilter, setAuthorFilter] = useState('All Authors');
  const [hasAnnotations, setHasAnnotations] = useState(false);
  const [annotationAuthors, setAnnotationAuthors] = useState([]);
  const [viewerOpen, setViewerOpen] = useState(!!fullScreenOnly);
  const [savingBeforeClose, setSavingBeforeClose] = useState(false);
  const canvasRef = useRef(null);
  const pdfViewerRef = useRef(null);

  const handleAnnotationsChange = useCallback((info) => {
    if (typeof info === 'boolean') {
      setHasAnnotations(info);
      return;
    }
    setHasAnnotations(info.hasAnnotations);
    if (info.authors) setAnnotationAuthors(info.authors);
  }, []);

  const resolveWorkflow = useCallback(async () => {
    if (!documentId) return;
    setLoading(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      if (workflowIdProp) {
        const res = await fetch(`${WORKFLOWS_API}/${workflowIdProp}`, { headers });
        if (!res.ok) throw new Error('Workflow not found');
        const data = await res.json();
        setWorkflow(data);
        return;
      }
      const listRes = await fetch(`${WORKFLOWS_API}?entityType=Document&entityId=${documentId}`, { headers });
      if (!listRes.ok) throw new Error('Failed to load workflow');
      const list = await listRes.json();
      const active = Array.isArray(list) ? list.find((w) => w.Status === 'InProgress' || w.Status === 'Pending') : null;
      const target = active || (Array.isArray(list) && list.length > 0 ? list[0] : null);
      if (!target) {
        setError('No approval workflow found for this document.');
        setWorkflow(null);
        return;
      }
      const detailRes = await fetch(`${WORKFLOWS_API}/${target.Id}`, { headers });
      if (!detailRes.ok) throw new Error('Workflow detail failed');
      setWorkflow(await detailRes.json());
    } catch (err) {
      setError(err.message);
      setWorkflow(null);
    } finally {
      setLoading(false);
    }
  }, [documentId, workflowIdProp]);

  useEffect(() => {
    resolveWorkflow();
  }, [resolveWorkflow]);

  useEffect(() => {
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(MEMBERS_ME_API, { headers });
        if (res.ok) {
          const data = await res.json();
          setCurrentUserDisplayName(data.member?.Email || data.member?.DisplayName || null);
        }
      } catch (_) { /* best effort */ }
    })();
  }, []);

  useEffect(() => {
    if (!workflow?.Id || !documentId) return;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`${WORKFLOWS_API}/${workflow.Id}/documents/${documentId}/annotations/exists`, { headers });
        if (res.ok) {
          const data = await res.json();
          setHasAnnotations(data.hasAnnotations === true);
        }
      } catch (_) { /* best effort */ }
    })();
  }, [workflow?.Id, documentId, viewerOpen]);

  const activeStep = workflow && workflow.Steps ? workflow.Steps.find((s) => s.Id === workflowStepId || s.Status === 'InProgress') : null;
  const canDecide = workflow && workflow.Status === 'InProgress' && activeStep && activeStep.Status === 'InProgress';

  const handleSigningPadClear = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  const initSigningPad = useCallback((el) => {
    if (!el) return;
    canvasRef.current = el;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const w = 280;
    const h = 120;
    el.width = w * dpr;
    el.height = h * dpr;
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    ctx.scale(dpr, dpr);
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    let drawing = false;
    const start = (e) => {
      drawing = true;
      const r = el.getBoundingClientRect();
      ctx.beginPath();
      ctx.moveTo(e.clientX - r.left, e.clientY - r.top);
    };
    const move = (e) => {
      if (!drawing) return;
      const r = el.getBoundingClientRect();
      ctx.lineTo(e.clientX - r.left, e.clientY - r.top);
      ctx.stroke();
    };
    const end = () => { drawing = false; };
    el.addEventListener('mousedown', start);
    el.addEventListener('mousemove', move);
    el.addEventListener('mouseup', end);
    el.addEventListener('mouseleave', end);
    return () => {
      el.removeEventListener('mousedown', start);
      el.removeEventListener('mousemove', move);
      el.removeEventListener('mouseup', end);
      el.removeEventListener('mouseleave', end);
    };
  }, []);

  const handleDecision = async (decision) => {
    const stepId = activeStep?.Id ?? workflowStepId;
    if (!stepId || !workflow) return;
    if (decision === 'Rejected' && !comments.trim()) {
      setError('Comments are required when rejecting.');
      return;
    }
    setDeciding(true);
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const bodyPayload = {
        decision,
        comments: comments.trim() || null,
      };
      if (decision === 'Approved') {
        try {
          const c = canvasRef.current;
          if (c && typeof c.toDataURL === 'function') {
            const dataUrl = c.toDataURL('image/png');
            if (dataUrl && dataUrl.length > 200) {
              bodyPayload.signatureData = dataUrl;
              bodyPayload.signatureType = 'SigningPad';
            }
          }
        } catch (_) {}
      }
      const res = await fetch(`${WORKFLOWS_API}/${workflow.Id}/steps/${stepId}/decide`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Decision failed');
      setWorkflow(data);
      setComments('');
      setShowSigningPad(false);
      if (onDecisionComplete) onDecisionComplete(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setDeciding(false);
    }
  };

  const steps = workflow?.Steps || [];
  const headerLabel = [docNumber, docTitle].filter(Boolean).join(' — ') || `Document ${documentId}`;

  const handleViewerDone = useCallback(async () => {
    setSavingBeforeClose(true);
    try {
      if (pdfViewerRef.current?.flushSave) {
        await pdfViewerRef.current.flushSave();
      }
    } catch (_) { /* best effort */ }
    setSavingBeforeClose(false);
    if (fullScreenOnly) {
      onClose?.();
    } else {
      setViewerOpen(false);
    }
  }, [fullScreenOnly, onClose]);

  // ── Full-screen PDF viewer overlay ──
  if (viewerOpen) {
    return (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 10300,
        background: '#fff', display: 'flex', flexDirection: 'column',
      }}>
        {/* Top bar */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '10px 20px', background: '#f5f5f5', borderBottom: '1px solid #ddd',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ fontSize: '15px', fontWeight: 600, color: '#333' }}>
              Review &amp; Annotate — {headerLabel}
            </span>
            {workflow?.Id && (
              <select
                value={authorFilter}
                onChange={(e) => setAuthorFilter(e.target.value)}
                style={{
                  padding: '4px 8px', fontSize: '12px',
                  border: '1px solid #ccc', borderRadius: '4px', background: '#fff',
                }}
              >
                <option value="All Authors">All Authors</option>
                {annotationAuthors.map((author) => {
                  const step = steps.find((s) => (s.ApproverEmail || s.ApproverName) === author);
                  return <option key={author} value={author}>{step ? step.ApproverName : author}</option>;
                })}
              </select>
            )}
          </div>
          <button
            type="button"
            onClick={handleViewerDone}
            disabled={savingBeforeClose}
            style={{
              padding: '6px 18px', fontSize: '13px', fontWeight: 600, borderRadius: '6px',
              border: '1px solid #1565c0', cursor: savingBeforeClose ? 'wait' : 'pointer',
              color: '#1565c0', background: '#e3f2fd',
              display: 'flex', alignItems: 'center', gap: '6px',
              opacity: savingBeforeClose ? 0.7 : 1,
            }}
          >
            {savingBeforeClose ? (
              <>Saving markups...</>
            ) : (
              <>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
                {fullScreenOnly ? 'Save & Close' : 'Save & Return to Workflow'}
              </>
            )}
          </button>
        </div>

        {/* PDF viewer fills remaining space — wait for workflow to resolve */}
        <div style={{ flex: 1, minHeight: 0 }}>
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#888' }}>
              Loading workflow...
            </div>
          ) : (
            <PDFViewer
              ref={pdfViewerRef}
              documentId={documentId}
              documentTitle={null}
              usePending={workflow?.Status === 'InProgress' || workflow?.Status === 'Pending'}
              snapshotUrl={
                workflow?.Id && workflow?.Status !== 'InProgress' && workflow?.Status !== 'Pending'
                  ? `${API_BASE_URL}/api/workflows/${workflow.Id}/snapshot/download`
                  : undefined
              }
              showBackButton={false}
              workflowId={workflow?.Id}
              currentUserName={currentUserDisplayName}
              readOnly={!canDecide}
              authorFilter={authorFilter}
              onAnnotationsChange={handleAnnotationsChange}
            />
          )}
        </div>
      </div>
    );
  }

  // ── Workflow decision modal ──
  return (
    <div
      className="rfi-modal-overlay"
      style={{ zIndex: 10200 }}
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        className="rfi-modal-content"
        style={{ maxWidth: '640px', width: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #eee', flexShrink: 0 }}>
          <h3 style={{ margin: 0, fontSize: '18px', color: '#333' }}>
            Approve Document — {headerLabel}
          </h3>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', fontSize: '20px', color: '#666' }} aria-label="Close">
            &times;
          </button>
        </div>

        {loading && (
          <div style={{ padding: '24px', textAlign: 'center', color: '#999' }}>Loading workflow...</div>
        )}

        {error && !loading && (
          <div style={{ padding: '12px 20px', background: '#ffebee', color: '#c62828', fontSize: '14px' }}>
            {error}
          </div>
        )}

        {workflow && !loading && (
          <>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '16px 20px' }}>
              {/* Workflow summary */}
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#666', marginBottom: '8px' }}>
                Workflow
              </div>
              <div style={{ fontSize: '11px', color: '#999', marginBottom: '12px' }}>
                Started by {workflow.InitiatedByName} on {workflow.InitiatedDate ? new Date(workflow.InitiatedDate).toLocaleDateString() : '—'}
                {workflow.DueDate && <> · Due {new Date(workflow.DueDate).toLocaleDateString()}</>}
              </div>
              <div style={{ position: 'relative', paddingLeft: '20px', marginBottom: '20px' }}>
                {steps.map((step, index) => {
                  const config = STEP_STATUS_CONFIG[step.Status] || STEP_STATUS_CONFIG.Pending;
                  const isLast = index === steps.length - 1;
                  return (
                    <div key={step.Id} style={{ position: 'relative', paddingBottom: isLast ? 0 : '12px' }}>
                      {!isLast && (
                        <div
                          style={{
                            position: 'absolute',
                            left: '-14px',
                            top: '18px',
                            bottom: 0,
                            width: '2px',
                            background: step.Status === 'Approved' ? '#a5d6a7' : '#e0e0e0',
                          }}
                        />
                      )}
                      <div
                        style={{
                          position: 'absolute',
                          left: '-20px',
                          top: '2px',
                          width: '12px',
                          height: '12px',
                          borderRadius: '50%',
                          background: config.bg,
                          border: `2px solid ${config.color}`,
                        }}
                      />
                      <div style={{ fontSize: '12px', fontWeight: 500, color: '#333' }}>
                        {step.ApproverName}
                      </div>
                      <div style={{ fontSize: '10px', color: config.color, marginTop: '2px' }}>
                        {config.label}
                      </div>
                      {step.SignedAt && (
                        <div style={{ fontSize: '10px', color: '#666', marginTop: '2px' }}>
                          Signed {step.SignatureType === 'AzureTrustedSigning' ? 'with Azure Trusted Signing' : 'by sign-off'} on {new Date(step.SignedAt).toLocaleString()}
                          {step.SignatureCertificate && <span style={{ display: 'block', marginTop: '2px' }} title={step.SignatureCertificate}>{step.SignatureCertificate.slice(0, 40)}…</span>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Open full-screen viewer button */}
              <button
                type="button"
                onClick={() => setViewerOpen(true)}
                style={{
                  width: '100%', padding: '10px 16px', fontSize: '13px', fontWeight: 600,
                  borderRadius: '6px', border: '1px solid #7b1fa2', cursor: 'pointer',
                  color: '#7b1fa2', background: '#f3e5f5',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  marginBottom: '20px',
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ color: '#7b1fa2' }}>
                  <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z" fill="currentColor" opacity="0.3"/>
                  <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" fill="currentColor"/>
                </svg>
                Review &amp; Annotate PDF
                {hasAnnotations && (
                  <span style={{
                    fontSize: '10px', padding: '2px 6px', borderRadius: '10px',
                    background: '#fff3e0', color: '#e65100', border: '1px solid #ffcc80',
                  }}>
                    Has markups
                  </span>
                )}
              </button>
            </div>

            {/* Decision panel */}
            {canDecide && (
              <div
                style={{
                  padding: '14px 20px',
                  background: '#f0f7ff',
                  borderTop: '1px solid #bbdefb',
                  flexShrink: 0,
                }}
              >
                {hasAnnotations && (
                  <div style={{
                    padding: '8px 12px',
                    marginBottom: '10px',
                    background: '#fff3e0',
                    border: '1px solid #ffcc80',
                    borderRadius: '6px',
                    fontSize: '12px',
                    color: '#e65100',
                    fontWeight: 500,
                  }}>
                    Document has reviewer markups — only rejection is allowed.
                  </div>
                )}
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#1565c0', marginBottom: '8px' }}>
                  Your decision
                </div>
                <textarea
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder={hasAnnotations ? 'Comments (required)...' : 'Comments (required for reject)...'}
                  rows={2}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    fontSize: '13px',
                    border: '1px solid #ccc',
                    borderRadius: '6px',
                    boxSizing: 'border-box',
                    resize: 'vertical',
                    fontFamily: 'inherit',
                    marginBottom: '10px',
                  }}
                />
                {!hasAnnotations && (
                  <div style={{ marginBottom: '10px' }}>
                    <button type="button" onClick={() => setShowSigningPad((s) => !s)} style={{ fontSize: '12px', color: '#1565c0', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                      {showSigningPad ? '− Hide' : '+ Sign (optional)'}
                    </button>
                    {showSigningPad && (
                      <div style={{ marginTop: '8px' }}>
                        <canvas ref={initSigningPad} style={{ border: '1px solid #ccc', borderRadius: '4px', display: 'block', background: '#fafafa', touchAction: 'none' }} />
                        <button type="button" onClick={handleSigningPadClear} style={{ marginTop: '4px', padding: '4px 10px', fontSize: '12px', cursor: 'pointer', border: '1px solid #ccc', borderRadius: '4px', background: '#fff' }}>Clear</button>
                      </div>
                    )}
                  </div>
                )}
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => handleDecision('Approved')}
                    disabled={deciding || hasAnnotations}
                    title={hasAnnotations ? 'Cannot approve: document has reviewer markups' : undefined}
                    style={{
                      padding: '6px 16px',
                      fontSize: '13px',
                      fontWeight: 600,
                      borderRadius: '6px',
                      border: 'none',
                      cursor: hasAnnotations ? 'not-allowed' : 'pointer',
                      color: '#fff',
                      background: hasAnnotations ? '#a5d6a7' : '#388e3c',
                      opacity: hasAnnotations ? 0.6 : 1,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <CheckCircle size={14} /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision('Rejected')}
                    disabled={deciding}
                    style={{
                      padding: '6px 16px',
                      fontSize: '13px',
                      fontWeight: 600,
                      borderRadius: '6px',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#fff',
                      background: '#c62828',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <XCircle size={14} /> Reject
                  </button>
                </div>
              </div>
            )}

            {!canDecide && workflow.Status === 'InProgress' && (
              <div style={{ padding: '12px 20px', background: '#fff3e0', borderTop: '1px solid #ffcc80', fontSize: '13px', color: '#e65100' }}>
                This step is not assigned to you or the workflow has moved to another step.
              </div>
            )}
          </>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 20px', borderTop: '1px solid #eee', flexShrink: 0 }}>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #ccc', background: '#f5f5f5', color: '#333' }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default DocumentApprovalModal;
