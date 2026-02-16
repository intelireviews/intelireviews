import React, { useState, useRef, useEffect } from 'react';

/**
 * Reusable color picker popup that replaces direct DOM manipulation
 * for color palette rendering via document.createElement.
 *
 * Usage:
 *   <ColorPickerPopup
 *     colors={['#28a745', '#dc3545', '#ffc107']}
 *     value="#28a745"
 *     onChange={(color) => setColor(color)}
 *   />
 */
const DEFAULT_COLORS = [
  '#28a745', '#dc3545', '#ffc107', '#17a2b8',
  '#6f42c1', '#e83e8c', '#fd7e14', '#20c997',
  '#6c757d', '#007bff', '#343a40', '#f8f9fa',
];

const ColorPickerPopup = ({ colors = DEFAULT_COLORS, value, onChange, className }) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open]);

  return (
    <div ref={containerRef} className={className} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        style={{
          width: 28,
          height: 28,
          backgroundColor: value || '#ccc',
          border: '2px solid #ddd',
          borderRadius: 4,
          cursor: 'pointer',
        }}
        title="Pick color"
      />
      {open && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            zIndex: 1000,
            background: '#fff',
            border: '1px solid #ddd',
            borderRadius: 4,
            padding: 6,
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 4,
            boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
          }}
        >
          {colors.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => {
                onChange(color);
                setOpen(false);
              }}
              style={{
                width: 24,
                height: 24,
                backgroundColor: color,
                border: value === color ? '2px solid #333' : '1px solid #ddd',
                borderRadius: 4,
                cursor: 'pointer',
              }}
              title={color}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default ColorPickerPopup;
