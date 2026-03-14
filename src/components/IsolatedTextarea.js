/**
 * Textarea isolated in an iframe so parent page keyboard handlers (e.g. Syncfusion Grid)
 * cannot intercept Space or other keys. Fixes "cannot add space unless Expand Editor" issue.
 */
import React, { useRef, useEffect } from 'react';

const IFRAME_HTML = `
<!DOCTYPE html>
<html><head><style>
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; font-size: 13px; color: #333; display: flex; flex-direction: column; }
  textarea { flex: 1; width: 100%; min-height: 0; margin: 0; padding: 8px 10px; font-size: 13px; line-height: 1.4;
    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #333; background: #fff;
    border: 1px solid #ccc; border-radius: 6px; resize: vertical; outline: none;
    overflow-y: auto; overflow-x: auto; word-wrap: break-word; white-space: pre-wrap; }
  textarea::placeholder { color: #999; }
</style></head><body>
  <textarea id="t" placeholder="Type here..."></textarea>
</body></html>
`;

function IsolatedTextarea({ value, onChange, placeholder, rows = 3, disabled = false, noResize = false }) {
  const iframeRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const disabledRef = useRef(disabled);
  const teardownRef = useRef(null);
  onChangeRef.current = onChange;
  disabledRef.current = disabled;

  const handleLoad = () => {
    const iframe = iframeRef.current;
    if (!iframe?.contentDocument) return;
    const ta = iframe.contentDocument.getElementById('t');
    if (!ta) return;

    teardownRef.current?.();
    teardownRef.current = null;

    ta.placeholder = placeholder || '';
    ta.disabled = !!disabled;
    ta.readOnly = !!disabled;
    ta.style.resize = noResize ? 'none' : 'vertical';
    ta.style.cursor = disabled ? 'not-allowed' : 'text';
    ta.style.backgroundColor = disabled ? '#f5f5f5' : '#fff';
    ta.style.color = disabled ? '#888' : '#333';
    ta.value = value ?? '';

    const handleInput = () => {
      if (!disabledRef.current) onChangeRef.current && onChangeRef.current(ta.value);
    };
    ta.addEventListener('input', handleInput);
    teardownRef.current = () => ta.removeEventListener('input', handleInput);
  };

  useEffect(() => {
    return () => { teardownRef.current?.(); teardownRef.current = null; };
  }, []);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe?.contentDocument) return;
    const ta = iframe.contentDocument.getElementById('t');
    if (!ta) return;
    ta.placeholder = placeholder || '';
    ta.disabled = !!disabled;
    ta.readOnly = !!disabled;
    ta.style.resize = noResize ? 'none' : 'vertical';
    ta.style.cursor = disabled ? 'not-allowed' : 'text';
    ta.style.backgroundColor = disabled ? '#f5f5f5' : '#fff';
    ta.style.color = disabled ? '#888' : '#333';
  }, [placeholder, disabled, noResize]);

  // Sync value from parent to iframe when it changes externally
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe?.contentDocument) return;
    const ta = iframe.contentDocument.getElementById('t');
    if (!ta || ta.disabled) return;
    const v = value ?? '';
    const doc = iframe.contentDocument;
    const hasFocus = doc && doc.activeElement === ta;
    if (!hasFocus && ta.value !== v) ta.value = v;
  }, [value]);

  const height = Math.max(80, (rows || 4) * 22);

  return (
    <iframe
      ref={iframeRef}
      srcDoc={IFRAME_HTML}
      title="Isolated text input"
      style={{
        width: '100%',
        height,
        border: 'none',
        display: 'block',
        borderRadius: '6px',
        opacity: disabled ? 0.85 : 1,
        pointerEvents: disabled ? 'none' : 'auto',
      }}
      onLoad={handleLoad}
    />
  );
}

export default IsolatedTextarea;
