import React, { useState, useEffect, useCallback, useRef } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import PDFViewer from './PDFViewer';

const MEMBERS_ME_API = `${API_BASE_URL}/api/members/me`;

function DesignReviewViewerModal({
  reviewId,
  documentId,
  docNumber,
  docTitle,
  docRev,
  hasPdf,
  readOnly,
  onClose,
  onSaveFailed,
}) {
  const [currentUserDisplayName, setCurrentUserDisplayName] = useState(null);
  const [authorFilter, setAuthorFilter] = useState('All Authors');
  const [hasAnnotations, setHasAnnotations] = useState(false);
  const [annotationAuthors, setAnnotationAuthors] = useState([]);
  const [savingBeforeClose, setSavingBeforeClose] = useState(false);
  const pdfViewerRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(MEMBERS_ME_API, { headers });
        if (res.ok) {
          const data = await res.json();
          setCurrentUserDisplayName(data.member?.Email || data.member?.DisplayName || null);
        }
      } catch (_) {}
    })();
  }, []);

  const handleAnnotationsChange = useCallback((info) => {
    if (typeof info === 'boolean') {
      setHasAnnotations(info);
      return;
    }
    setHasAnnotations(info.hasAnnotations);
    if (info.authors) setAnnotationAuthors(info.authors);
  }, []);

  const handleViewerDone = useCallback(async () => {
    setSavingBeforeClose(true);
    try {
      if (pdfViewerRef.current?.flushSave) {
        await pdfViewerRef.current.flushSave();
      }
    } catch (err) {
      if (onSaveFailed) onSaveFailed(err?.message || 'Failed to save annotations');
      /* best effort – still close like approval workflow viewer */
    }
    setSavingBeforeClose(false);
    onCloseRef.current?.();
  }, [onSaveFailed]);

  const headerLabel = [docNumber, docRev ? `Rev ${docRev}` : null].filter(Boolean).join(' ');

  if (!hasPdf) {
    return (
      <div style={{
        position: 'fixed', inset: 0, zIndex: 10300,
        background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <div style={{
          background: '#fff', borderRadius: '8px', padding: '32px', maxWidth: '400px', textAlign: 'center',
        }}>
          <p style={{ fontSize: '14px', color: '#666', marginBottom: '16px' }}>
            No PDF has been uploaded for this document in this review.
          </p>
          <button onClick={onClose} style={{
            padding: '8px 24px', fontSize: '13px', fontWeight: 600, borderRadius: '6px',
            border: '1px solid #ccc', background: '#fff', cursor: 'pointer',
          }}>Close</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 10300,
      background: '#fff', display: 'flex', flexDirection: 'column',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 20px', background: '#f5f5f5', borderBottom: '1px solid #ddd',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: '15px', fontWeight: 600, color: '#333' }}>
            Review &amp; Annotate — {headerLabel}
          </span>
          <select
            value={authorFilter}
            onChange={(e) => setAuthorFilter(e.target.value)}
            style={{
              padding: '4px 8px', fontSize: '12px',
              border: '1px solid #ccc', borderRadius: '4px', background: '#fff',
            }}
          >
            <option value="All Authors">All Authors</option>
            {annotationAuthors.map((author) => (
              <option key={author} value={author}>{author}</option>
            ))}
          </select>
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
              Save &amp; Close
            </>
          )}
        </button>
      </div>

      <div style={{ flex: 1, minHeight: 0 }}>
        <PDFViewer
          ref={pdfViewerRef}
          documentId={documentId}
          documentTitle={null}
          snapshotUrl={`${API_BASE_URL}/api/upload/design-review-document/${reviewId}/${documentId}/download`}
          showBackButton={false}
          designReviewId={reviewId}
          currentUserName={currentUserDisplayName}
          readOnly={readOnly}
          authorFilter={authorFilter}
          onAnnotationsChange={handleAnnotationsChange}
        />
      </div>
    </div>
  );
}

export default DesignReviewViewerModal;
