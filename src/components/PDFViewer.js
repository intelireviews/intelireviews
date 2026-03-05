import React, { useRef, useEffect, useState, useCallback, forwardRef, useImperativeHandle } from 'react';
import { PdfViewerComponent, Toolbar, Magnification, Navigation, LinkAnnotation, BookmarkView, ThumbnailView, Print, TextSelection, TextSearch, Annotation, FormFields, FormDesigner, PageOrganizer, Inject } from '@syncfusion/ej2-react-pdfviewer';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import { safeParseJson } from '../utils/fetchHelpers';

const SF_VERSION = '32.2.7';
const VIEWER_DEP_SHEETS = [
  `https://cdn.syncfusion.com/ej2/${SF_VERSION}/ej2-base/styles/material.css`,
  `https://cdn.syncfusion.com/ej2/${SF_VERSION}/ej2-buttons/styles/material.css`,
  `https://cdn.syncfusion.com/ej2/${SF_VERSION}/ej2-dropdowns/styles/material.css`,
  `https://cdn.syncfusion.com/ej2/${SF_VERSION}/ej2-inputs/styles/material.css`,
  `https://cdn.syncfusion.com/ej2/${SF_VERSION}/ej2-popups/styles/material.css`,
  `https://cdn.syncfusion.com/ej2/${SF_VERSION}/ej2-splitbuttons/styles/material.css`,
];

const TOOLBAR_SETTINGS = {
  showTooltip: true,
  toolbarItems: [
    'PageNavigationTool',
    'MagnificationTool',
    'PanTool',
    'SelectionTool',
    'SearchOption',
    'PrintOption',
    'DownloadOption',
    'UndoRedoTool',
    'AnnotationEditTool',
    'FormDesignerEditTool',
  ],
};

// Main document page (no workflow/design-review): view-only — no comments, organizer, undo, form designer
const VIEW_ONLY_TOOLBAR_SETTINGS = {
  showTooltip: true,
  toolbarItems: [
    'PageNavigationTool',
    'MagnificationTool',
    'PanTool',
    'SelectionTool',
    'SearchOption',
    'PrintOption',
    'DownloadOption',
  ],
};

const COLLAB_POLL_INTERVAL_MS = 5000;
const COLLAB_SAVE_DEBOUNCE_MS = 1500;
const PDF_FETCH_TIMEOUT_MS = 120000; // 2 min for large files

const PDFViewer = forwardRef(function PDFViewer({
  documentId, documentTitle, onBack, usePending, showBackButton = true,
  initialAnnotationJson,
  workflowId, designReviewId, currentUserName, readOnly,
  authorFilter, onAnnotationsChange, snapshotUrl,
}, ref) {
  const viewerRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [documentUrl, setDocumentUrl] = useState(null);

  const collabEnabled = !!((workflowId || designReviewId) && documentId);
  const restrictToViewOnly = !workflowId && !designReviewId;
  const effectiveReadOnly = readOnly || restrictToViewOnly;
  const savingRef = useRef(false);
  const importingRef = useRef(false);
  const saveTimerRef = useRef(null);
  const lastAnnotJsonRef = useRef(null);
  const docLoadedRef = useRef(false);
  const authorFilterRef = useRef(authorFilter);
  authorFilterRef.current = authorFilter;
  const onAnnotationsChangeRef = useRef(onAnnotationsChange);
  onAnnotationsChangeRef.current = onAnnotationsChange;
  const saveAnnotationsRef = useRef(null);
  const workflowIdRef = useRef(workflowId);
  workflowIdRef.current = workflowId;
  const designReviewIdRef = useRef(designReviewId);
  designReviewIdRef.current = designReviewId;
  const documentIdRef = useRef(documentId);
  documentIdRef.current = documentId;

  useImperativeHandle(ref, () => ({
    getAnnotationData() {
      const viewer = viewerRef.current;
      if (viewer && typeof viewer.exportAnnotationsAsObject === 'function') {
        return viewer.exportAnnotationsAsObject();
      }
      return Promise.resolve(null);
    },
    importAnnotation(data) {
      const viewer = viewerRef.current;
      if (viewer && typeof viewer.importAnnotation === 'function' && data != null) {
        const obj = typeof data === 'string' ? (() => { try { return JSON.parse(data); } catch { return null; } })() : data;
        if (obj) viewer.importAnnotation(obj);
      }
    },
    async flushSave() {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const viewer = viewerRef.current;
      if (!viewer || typeof viewer.exportAnnotationsAsObject !== 'function') return;
      if ((!workflowIdRef.current && !designReviewIdRef.current) || !documentIdRef.current) return;
      while (savingRef.current) {
        await new Promise(r => setTimeout(r, 100));
      }
      await new Promise(r => setTimeout(r, 300));
      savingRef.current = true;
      try {
        const exported = await viewer.exportAnnotationsAsObject();
        if (!exported) return;
        const headers = await getAuthHeaders();
        const annotUrl = designReviewIdRef.current
          ? `${API_BASE_URL}/api/design-review-documents/${designReviewIdRef.current}/documents/${documentIdRef.current}/annotations`
          : `${API_BASE_URL}/api/workflows/${workflowIdRef.current}/documents/${documentIdRef.current}/annotations`;
        const res = await fetch(
          annotUrl,
          {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ annotations: typeof exported === 'string' ? JSON.parse(exported) : exported }),
          }
        );
        if (!res.ok) {
          let errMsg = `Failed to save annotations (${res.status})`;
          try {
            const errBody = await safeParseJson(res, 'annotations save');
            if (errBody?.error) errMsg = errBody.error;
          } catch (parseErr) {
            if (parseErr?.message) errMsg = parseErr.message;
          }
          throw new Error(errMsg);
        }
      } catch (err) {
        console.error('PDFViewer: flushSave error:', err);
        throw err;
      } finally {
        savingRef.current = false;
      }
    },
  }), []);

  useEffect(() => {
    const links = VIEWER_DEP_SHEETS.map((href) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.dataset.pdfviewer = 'dep';
      document.head.appendChild(link);
      return link;
    });
    return () => links.forEach((l) => l.remove());
  }, []);

  const loadDocument = useCallback(async () => {
    if (!documentId) {
      setError('No document selected.');
      setLoading(false);
      return;
    }
    const ac = new AbortController();
    const timeoutId = setTimeout(() => ac.abort(), PDF_FETCH_TIMEOUT_MS);
    try {
      setLoading(true);
      setError(null);
      const headers = await getAuthHeaders();
      let downloadPath;
      if (snapshotUrl) {
        downloadPath = snapshotUrl;
      } else if (usePending) {
        downloadPath = `${API_BASE_URL}/api/upload/document/${documentId}/pending/download`;
      } else {
        downloadPath = `${API_BASE_URL}/api/upload/document/${documentId}/download`;
      }
      const res = await fetch(downloadPath, { headers, signal: ac.signal });
      clearTimeout(timeoutId);
      if (!res.ok) {
        let errMsg = `Failed to load document (${res.status})`;
        try {
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (ct.includes('application/json')) {
            const errBody = await res.json();
            const serverErr = errBody?.error?.trim?.() || errBody?.error;
            // Prefer our status-based message over generic server errors
            if (serverErr && serverErr !== 'Internal server error') errMsg = serverErr;
            else if (serverErr === 'Internal server error') errMsg = `Document unavailable (${res.status}). The file may be missing or storage is not configured.`;
          }
        } catch (_) {}
        if (!errMsg.includes('Retry')) errMsg += ' Click Retry to try again.';
        throw new Error(errMsg);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setDocumentUrl(url);
    } catch (err) {
      clearTimeout(timeoutId);
      const isTimeout = err?.name === 'AbortError';
      setError(isTimeout
        ? 'Loading timed out. The file may be large. Click Retry to try again.'
        : (err?.message || 'Failed to load document'));
      setLoading(false);
    }
  }, [documentId, usePending, snapshotUrl]);

  useEffect(() => {
    docLoadedRef.current = false;
    loadDocument();
    return () => {
      if (documentUrl) URL.revokeObjectURL(documentUrl);
    };
  }, [loadDocument]); // eslint-disable-line react-hooks/exhaustive-deps

  const notifyAnnotationsChange = useCallback((data) => {
    if (!onAnnotationsChangeRef.current) return;
    const pages = data?.pdfAnnotation;
    if (!pages || typeof pages !== 'object') {
      onAnnotationsChangeRef.current({ hasAnnotations: false, authors: [] });
      return;
    }
    let hasAny = false;
    const authorSet = new Set();
    for (const pageKey of Object.keys(pages)) {
      const annots = pages[pageKey]?.shapeAnnotation || pages[pageKey];
      const arr = Array.isArray(annots) ? annots : (annots ? Object.values(annots) : []);
      if (arr.length > 0) hasAny = true;
      for (const a of arr) { if (a.title) authorSet.add(a.title); }
    }
    onAnnotationsChangeRef.current({ hasAnnotations: hasAny, authors: [...authorSet] });
  }, []);

  // ── Collaborative: fetch annotations from server ──
  const fetchAnnotations = useCallback(async () => {
    if (!collabEnabled) return null;
    try {
      const headers = await getAuthHeaders();
      const annotUrl = designReviewId
        ? `${API_BASE_URL}/api/design-review-documents/${designReviewId}/documents/${documentId}/annotations`
        : `${API_BASE_URL}/api/workflows/${workflowId}/documents/${documentId}/annotations`;
      const res = await fetch(annotUrl, { headers });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }, [collabEnabled, workflowId, designReviewId, documentId]);

  // ── Collaborative: apply annotation filter by author ──
  const filterAnnotationsByAuthor = useCallback((data, author) => {
    if (!author || author === 'All Authors' || !data?.pdfAnnotation) return data;
    const filtered = { pdfAnnotation: {} };
    for (const [pageKey, pageData] of Object.entries(data.pdfAnnotation)) {
      const annots = pageData?.shapeAnnotation || [];
      const arr = Array.isArray(annots) ? annots : Object.values(annots);
      const matching = arr.filter(a => a.title === author);
      if (matching.length > 0) {
        filtered.pdfAnnotation[pageKey] = { shapeAnnotation: matching };
      }
    }
    return filtered;
  }, []);

  // ── Helper: extract only other users' annotations from server data ──
  const extractOthersJson = useCallback((data) => {
    if (!data?.pdfAnnotation || !currentUserName) return '';
    const others = {};
    for (const [pageKey, pageData] of Object.entries(data.pdfAnnotation)) {
      const annots = pageData?.shapeAnnotation || [];
      const arr = Array.isArray(annots) ? annots : Object.values(annots);
      const filtered = arr.filter(a => a.title !== currentUserName);
      if (filtered.length > 0) others[pageKey] = filtered;
    }
    return JSON.stringify(others);
  }, [currentUserName]);
  const lastOthersJsonRef = useRef(null);

  // ── Collaborative: import annotations and lock other users' ──
  const importAndLock = useCallback((data) => {
    const viewer = viewerRef.current;
    if (!viewer || !data) return;

    const filtered = filterAnnotationsByAuthor(data, authorFilterRef.current);

    importingRef.current = true;
    try { viewer.deleteAnnotations(); } catch (_) { /* ok if none */ }

    const hasAnnotations = filtered?.pdfAnnotation && Object.keys(filtered.pdfAnnotation).length > 0;
    if (hasAnnotations) {
      viewer.importAnnotation(filtered);
    }

    setTimeout(() => {
      importingRef.current = false;
      const annotations = viewer.annotationCollection || [];
      for (const annot of annotations) {
        const shouldLock = effectiveReadOnly || annot.author !== currentUserName;
        annot.annotationSettings = annot.annotationSettings || {};
        annot.annotationSettings.isLock = shouldLock;
        try { viewer.annotation.editAnnotation(annot); } catch (_) { /* best effort */ }
      }
    }, 150);
  }, [effectiveReadOnly, currentUserName, filterAnnotationsByAuthor]);

  // ── Collaborative: save annotations to server (debounced) ──
  const saveAnnotations = useCallback(async () => {
    if (!collabEnabled || effectiveReadOnly || savingRef.current) return;
    const viewer = viewerRef.current;
    if (!viewer || typeof viewer.exportAnnotationsAsObject !== 'function') return;
    savingRef.current = true;
    try {
      const exported = await viewer.exportAnnotationsAsObject();
      if (!exported) return;
      const headers = await getAuthHeaders();
      const annotUrl = designReviewId
        ? `${API_BASE_URL}/api/design-review-documents/${designReviewId}/documents/${documentId}/annotations`
        : `${API_BASE_URL}/api/workflows/${workflowId}/documents/${documentId}/annotations`;
      const saveRes = await fetch(
        annotUrl,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ annotations: typeof exported === 'string' ? JSON.parse(exported) : exported }),
        }
      );
      if (saveRes.ok) {
        const serverData = await fetchAnnotations();
        if (serverData) {
          lastAnnotJsonRef.current = JSON.stringify(serverData);
          lastOthersJsonRef.current = extractOthersJson(serverData);
          notifyAnnotationsChange(serverData);
        }
      }
    } catch (err) {
      console.error('PDFViewer: save annotations error:', err);
    } finally {
      savingRef.current = false;
    }
  }, [collabEnabled, effectiveReadOnly, workflowId, designReviewId, documentId, notifyAnnotationsChange, fetchAnnotations, extractOthersJson]);
  saveAnnotationsRef.current = saveAnnotations;

  const debouncedSave = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => saveAnnotations(), COLLAB_SAVE_DEBOUNCE_MS);
  }, [saveAnnotations]);

  useEffect(() => {
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, []);

  // ── Collaborative: fetch annotations when collab becomes enabled after doc already loaded ──
  useEffect(() => {
    if (!collabEnabled || !docLoadedRef.current) return;
    if (lastAnnotJsonRef.current) return;
    (async () => {
      const data = await fetchAnnotations();
      if (!data) return;
      lastAnnotJsonRef.current = JSON.stringify(data);
      lastOthersJsonRef.current = extractOthersJson(data);
      notifyAnnotationsChange(data);
      if (Object.keys(data.pdfAnnotation || {}).length > 0) {
        importAndLock(data);
      }
    })();
  }, [collabEnabled, fetchAnnotations, importAndLock, notifyAnnotationsChange, extractOthersJson]);

  // ── Collaborative: poll for other users' annotations ──
  useEffect(() => {
    if (!collabEnabled || !docLoadedRef.current) return;
    const poll = async () => {
      if (savingRef.current) return;
      const data = await fetchAnnotations();
      if (!data) return;
      notifyAnnotationsChange(data);
      const json = JSON.stringify(data);
      if (json === lastAnnotJsonRef.current) return;
      lastAnnotJsonRef.current = json;
      const othersJson = extractOthersJson(data);
      if (othersJson === lastOthersJsonRef.current) return;
      lastOthersJsonRef.current = othersJson;
      importAndLock(data);
    };
    const interval = setInterval(poll, COLLAB_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [collabEnabled, fetchAnnotations, importAndLock, notifyAnnotationsChange, extractOthersJson]);

  // ── Collaborative: re-apply filter when authorFilter prop changes ──
  useEffect(() => {
    if (!collabEnabled || !docLoadedRef.current || !lastAnnotJsonRef.current) return;
    try {
      const data = JSON.parse(lastAnnotJsonRef.current);
      importAndLock(data);
    } catch (_) { /* ignore */ }
  }, [authorFilter, collabEnabled, importAndLock]);

  // ── Collaborative: tag annotation with current user on add ──
  const handleAnnotationAdd = useCallback(() => {
    if (!collabEnabled || importingRef.current) return;
    const viewer = viewerRef.current;
    if (!viewer) return;
    if (currentUserName) {
      const coll = viewer.annotationCollection || [];
      const added = coll[coll.length - 1];
      if (added && added.author !== currentUserName) {
        added.author = currentUserName;
        try { viewer.annotation.editAnnotation(added); } catch (_) { /* best effort */ }
      }
    }
    debouncedSave();
  }, [collabEnabled, currentUserName, debouncedSave]);

  const handleAnnotationChange = useCallback(() => {
    if (collabEnabled && !effectiveReadOnly && !importingRef.current) debouncedSave();
  }, [collabEnabled, effectiveReadOnly, debouncedSave]);

  // ── PageOrganizer: persist modified PDF to blob after organizer Save ──
  const pageOrganizerDirtyRef = useRef(false);

  const uploadCurrentPdf = useCallback(async () => {
    const viewer = viewerRef.current;
    if (!viewer || !documentId || typeof viewer.saveAsBlob !== 'function') return;
    try {
      const blob = await viewer.saveAsBlob();
      const reader = new FileReader();
      const base64 = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      const headers = await getAuthHeaders();
      const res = await fetch(
        `${API_BASE_URL}/api/upload/document/${documentId}/replace?usePending=${usePending ? 'true' : 'false'}`,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ pdfBase64: base64 }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
    } catch (err) {
      console.error('PageOrganizer upload error:', err);
      setError(err.message);
    }
  }, [documentId, usePending]);

  useEffect(() => {
    if (effectiveReadOnly) return;
    const container = document.getElementById('pdfViewer');
    if (!container) return;

    const observer = new MutationObserver(() => {
      const dialog = container.querySelector('.e-pv-organize-window');
      if (dialog) {
        pageOrganizerDirtyRef.current = true;
      } else if (pageOrganizerDirtyRef.current) {
        pageOrganizerDirtyRef.current = false;
        uploadCurrentPdf();
      }
    });
    observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    return () => observer.disconnect();
  }, [effectiveReadOnly, uploadCurrentPdf]);

  // ── Document load handler ──
  const handleDocumentLoad = useCallback(async () => {
    setLoading(false);
    docLoadedRef.current = true;

    if (collabEnabled) {
      const data = await fetchAnnotations();
      if (data) {
        lastAnnotJsonRef.current = JSON.stringify(data);
        lastOthersJsonRef.current = extractOthersJson(data);
        notifyAnnotationsChange(data);
        if (Object.keys(data.pdfAnnotation || {}).length > 0) {
          setTimeout(() => importAndLock(data), 100);
          return;
        }
      }
    }

    if (initialAnnotationJson && viewerRef.current) {
      const data = typeof initialAnnotationJson === 'string'
        ? (() => { try { return JSON.parse(initialAnnotationJson); } catch { return null; } })()
        : initialAnnotationJson;
      if (data && typeof viewerRef.current.importAnnotation === 'function') {
        setTimeout(() => { viewerRef.current?.importAnnotation?.(data); }, 100);
      }
    }
  }, [collabEnabled, fetchAnnotations, importAndLock, initialAnnotationJson, notifyAnnotationsChange, extractOthersJson]);

  return (
    <div className="pdfviewer-page">
      {(showBackButton || documentTitle) && (
        <div className="pdfviewer-toolbar">
          {showBackButton && (
            <button className="pdfviewer-back-btn" onClick={onBack} type="button">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
              Back to Documents
            </button>
          )}
          {documentTitle && (
            <span className="pdfviewer-doc-title">{documentTitle}</span>
          )}
        </div>
      )}

      {error && (
        <div className="pdfviewer-error">
          <span>{error}</span>
          <button onClick={loadDocument} type="button">Retry</button>
        </div>
      )}

      {loading && !error && (
        <div className="pdfviewer-loading">
          <div className="pdfviewer-spinner" />
          <span>Loading document...</span>
        </div>
      )}

      <div className="pdfviewer-container" style={{ display: error ? 'none' : 'flex' }}>
        {documentUrl && (
          <PdfViewerComponent
            ref={viewerRef}
            id="pdfViewer"
            resourceUrl="https://cdn.syncfusion.com/ej2/32.2.7/dist/ej2-pdfviewer-lib"
            documentPath={documentUrl}
            toolbarSettings={effectiveReadOnly ? VIEW_ONLY_TOOLBAR_SETTINGS : TOOLBAR_SETTINGS}
            enablePageOrganizer={!effectiveReadOnly}
            style={{ height: '100%', width: '100%' }}
            documentLoad={handleDocumentLoad}
            documentLoadFailed={(args) => {
              const msg = (args?.errorMessage?.trim?.() || args?.errorMessage || 'Failed to load PDF in viewer.').replace(/^Internal server error$/i, 'Document could not be loaded.');
              setError((prev) => prev || (msg.includes('Retry') ? msg : `${msg} Click Retry to try again.`));
              setLoading(false);
            }}
            annotationAdd={handleAnnotationAdd}
            annotationRemove={handleAnnotationChange}
            annotationPropertiesChange={handleAnnotationChange}
            commentAdd={handleAnnotationChange}
            commentEdit={handleAnnotationChange}
            commentDelete={handleAnnotationChange}
          >
            <Inject services={[Toolbar, Magnification, Navigation, LinkAnnotation, BookmarkView, ThumbnailView, Print, TextSelection, TextSearch, Annotation, FormFields, FormDesigner, PageOrganizer]} />
          </PdfViewerComponent>
        )}
      </div>
    </div>
  );
});

export default PDFViewer;
