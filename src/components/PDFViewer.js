import React, { useRef, useEffect, useState, useCallback, forwardRef, useImperativeHandle } from 'react';
import { PdfViewerComponent, Toolbar, Magnification, Navigation, LinkAnnotation, BookmarkView, ThumbnailView, Print, TextSelection, TextSearch, Annotation, FormFields, FormDesigner, PageOrganizer, Inject } from '@syncfusion/ej2-react-pdfviewer';
import html2canvas from 'html2canvas';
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

/**
 * Find the visible PDF canvas (matches AIRealtime approach).
 * Tries container first, then document so we always find the PDF content canvas.
 */
function findVisiblePDFCanvas(container = null) {
  const selectors = [
    '[data-pdf-viewer] .e-pv-page canvas',
    '.e-pv-page canvas',
    '[data-pdf-viewer] canvas[style*="display: block"]',
    '[data-pdf-viewer] canvas',
    '.e-pv-viewer canvas',
    '#pdfViewer .e-pv-page canvas',
    '#pdfViewer canvas',
    'canvas',
  ];
  for (const selector of selectors) {
    const root = container || document;
    const canvases = root.querySelectorAll(selector);
    for (let i = 0; i < canvases.length; i++) {
      const canvas = canvases[i];
      const rect = canvas.getBoundingClientRect();
      const isVisible =
        rect.width > 0 &&
        rect.height > 0 &&
        rect.top < window.innerHeight &&
        rect.bottom > 0 &&
        rect.left < window.innerWidth &&
        rect.right > 0;
      if (isVisible && canvas.width > 100 && canvas.height > 100) return canvas;
    }
  }
  // Fallback: search document (like AIRealtime) when container scoping finds nothing
  if (container) {
    for (const selector of selectors) {
      const canvases = document.querySelectorAll(selector);
      for (let i = 0; i < canvases.length; i++) {
        const canvas = canvases[i];
        if (!container.contains(canvas)) continue;
        const rect = canvas.getBoundingClientRect();
        const isVisible =
          rect.width > 0 && rect.height > 0 &&
          rect.top < window.innerHeight && rect.bottom > 0 &&
          rect.left < window.innerWidth && rect.right > 0;
        if (isVisible && canvas.width > 100 && canvas.height > 100) return canvas;
      }
    }
    const allCanvases = container.querySelectorAll('canvas');
    for (let i = 0; i < allCanvases.length; i++) {
      const canvas = allCanvases[i];
      const rect = canvas.getBoundingClientRect();
      if (canvas.width > 100 && canvas.height > 100 &&
          (canvas.closest('[data-pdf-viewer]') || canvas.closest('.e-pv-viewer') || canvas.closest('#pdfViewer'))) {
        if (rect.width > 0 && rect.height > 0) return canvas;
      }
    }
  }
  return null;
}

/** Return true if canvas is mostly black (annotation layer often is). */
function isCanvasMostlyBlack(canvas, thresholdPercent = 80) {
  if (!canvas || !canvas.getContext) return true;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return true;
    const imageData = ctx.getImageData(0, 0, Math.min(200, canvas.width), Math.min(200, canvas.height));
    const pixels = imageData.data;
    let black = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] < 10 && pixels[i + 1] < 10 && pixels[i + 2] < 10) black++;
    }
    return (black / (pixels.length / 4)) * 100 > thresholdPercent;
  } catch {
    return false;
  }
}

/**
 * Capture the viewport-visible portion of the PDF canvas as a data URL (screen capture).
 */
function captureVisiblePDFContent(canvas) {
  if (!canvas || !canvas.getContext) return null;
  const rect = canvas.getBoundingClientRect();
  const viewport = {
    left: Math.max(0, rect.left),
    top: Math.max(0, rect.top),
    right: Math.min(window.innerWidth, rect.right),
    bottom: Math.min(window.innerHeight, rect.bottom),
  };
  const visibleWidth = viewport.right - viewport.left;
  const visibleHeight = viewport.bottom - viewport.top;
  if (visibleWidth <= 0 || visibleHeight <= 0) return null;
  const sourceX = Math.max(0, -rect.left);
  const sourceY = Math.max(0, -rect.top);
  const sourceWidth = Math.min(canvas.width, visibleWidth * (canvas.width / rect.width));
  const sourceHeight = Math.min(canvas.height, visibleHeight * (canvas.height / rect.height));
  const visibleCanvas = document.createElement('canvas');
  visibleCanvas.width = sourceWidth;
  visibleCanvas.height = sourceHeight;
  const ctx = visibleCanvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(
    canvas,
    sourceX, sourceY, sourceWidth, sourceHeight,
    0, 0, sourceWidth, sourceHeight
  );
  return visibleCanvas.toDataURL('image/png', 1.0);
}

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
    /**
     * Return the visible PDF canvas bounding rect (for aligning snippet overlay).
     * @returns {{ left: number, top: number, width: number, height: number } | null}
     */
    getVisibleCanvasRect() {
      const container = document.getElementById('pdfViewer');
      const canvas = findVisiblePDFCanvas(container || document);
      if (!canvas) return null;
      const r = canvas.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    },
    /**
     * Capture the current page as image (matches AIRealtime: canvas first, then html2canvas, then exportAsImage).
     * @param {{ width?: number, height?: number }} options - Size for exportAsImage fallback.
     * @returns {Promise<string|null>} - data:image/png;base64,... or null if unavailable.
     */
    async captureCurrentPageAsImage(options = {}) {
      const container = document.getElementById('pdfViewer');
      let dataUrl = null;

      // 1) Canvas capture (same as AIRealtime) – find visible PDF canvas, skip mostly-black (annotation layer)
      const pdfCanvas = findVisiblePDFCanvas(container || document);
      if (pdfCanvas) {
        if (!isCanvasMostlyBlack(pdfCanvas)) {
          dataUrl = captureVisiblePDFContent(pdfCanvas);
        }
        if (!dataUrl) {
          const altCanvas = document.querySelector('[data-pdf-viewer] .e-pv-page canvas') ||
            document.querySelector('.e-pv-page canvas') ||
            document.querySelector('#pdfViewer .e-pv-page canvas');
          if (altCanvas && altCanvas !== pdfCanvas && !isCanvasMostlyBlack(altCanvas)) {
            dataUrl = captureVisiblePDFContent(altCanvas);
          }
        }
      }

      // 2) html2canvas fallback on viewer container (like AIRealtime when canvas is wrong/black)
      if (!dataUrl || dataUrl === 'data:,') {
        const pdfContainer = pdfCanvas?.parentElement ||
          document.querySelector('[data-pdf-viewer] .e-pv-page') ||
          document.querySelector('.e-pv-page') ||
          document.querySelector('#pdfViewer .e-pv-viewer-container') ||
          document.querySelector('#pdfViewer .e-pv-viewer') ||
          container;
        if (pdfContainer && pdfContainer !== document.body) {
          try {
            const rect = pdfContainer.getBoundingClientRect();
            const visibleWidth = Math.max(100, Math.min(window.innerWidth, rect.right) - Math.max(0, rect.left));
            const visibleHeight = Math.max(100, Math.min(window.innerHeight, rect.bottom) - Math.max(0, rect.top));
            const canvas = await html2canvas(pdfContainer, {
              useCORS: true,
              allowTaint: true,
              background: '#ffffff',
              logging: false,
              width: visibleWidth || 1200,
              height: visibleHeight || 900,
            });
            if (canvas && canvas.width > 0 && canvas.height > 0) {
              dataUrl = canvas.toDataURL('image/png', 1.0);
            }
          } catch (err) {
            console.warn('PDFViewer captureCurrentPageAsImage html2canvas:', err);
          }
        }
      }

      // 3) Syncfusion exportAsImage as last resort
      if (!dataUrl || dataUrl === 'data:,') {
        const viewer = container?.ej2_instances?.[0] || viewerRef.current;
        if (viewer && typeof viewer.exportAsImage === 'function') {
          const pageIndex = viewer.currentPageNumber != null ? viewer.currentPageNumber : 1;
          const w = options.width ?? 1200;
          const h = options.height ?? Math.round((1200 * 11) / 8.5);
          let size;
          try {
            size = typeof viewer.Size === 'function' ? new viewer.Size(w, h) : { width: w, height: h };
          } catch {
            size = { width: w, height: h };
          }
          try {
            const value = await viewer.exportAsImage(pageIndex, size);
            if (value) dataUrl = value.startsWith('data:') ? value : `data:image/png;base64,${value}`;
          } catch (err) {
            console.warn('PDFViewer captureCurrentPageAsImage exportAsImage:', err);
          }
        }
      }

      return dataUrl && dataUrl !== 'data:,' ? dataUrl : null;
    },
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
    <div className="pdfviewer-page" data-pdf-viewer>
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
