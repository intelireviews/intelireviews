import React, { useRef } from 'react';

/**
 * Reusable file upload button that replaces direct DOM manipulation
 * (document.createElement('input') + type='file').
 *
 * Usage:
 *   <FileUploadButton accept=".pdf" onFile={handleFile} label="Upload PDF" />
 */
const FileUploadButton = ({ accept, onFile, label = 'Upload', className, disabled, multiple }) => {
  const inputRef = useRef(null);

  const handleClick = () => {
    if (inputRef.current) {
      inputRef.current.value = '';
      inputRef.current.click();
    }
  };

  const handleChange = (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (multiple && onFile) {
      onFile(Array.from(files));
    } else if (onFile) {
      onFile(files[0]);
    }
  };

  return (
    <>
      <input
        type="file"
        ref={inputRef}
        style={{ display: 'none' }}
        accept={accept}
        multiple={multiple}
        onChange={handleChange}
      />
      <button
        type="button"
        className={className}
        onClick={handleClick}
        disabled={disabled}
      >
        {label}
      </button>
    </>
  );
};

export default FileUploadButton;
