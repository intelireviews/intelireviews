import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Resize, VirtualScroll } from '@syncfusion/ej2-react-grids';
import './RFI.css';

/**
 * Modal to select which users to EXCLUDE from hours and capacity calculations.
 * Checked = excluded. Uses virtualized grid (Documents pattern) for thousands of rows.
 */
function ActualHoursUserFilterModal({
  isOpen,
  onClose,
  actualHoursData = [],
  excludedUserEmails,
  onApply,
}) {

  // Build user list: { UserEmail, TotalHours, Excluded }
  const initialUserList = useMemo(() => {
    if (!Array.isArray(actualHoursData)) return [];
    const byEmail = new Map();
    for (const row of actualHoursData) {
      const email = (row.UserEmail || '').trim();
      if (!email) continue;
      const existing = byEmail.get(email);
      const hours = parseFloat(row.HoursSpent) || 0;
      if (existing) {
        existing.TotalHours += hours;
      } else {
        byEmail.set(email, { UserEmail: email, TotalHours: hours, Excluded: false });
      }
    }
    const list = [...byEmail.values()].sort((a, b) =>
      String(a.UserEmail).localeCompare(String(b.UserEmail))
    );
    return list;
  }, [actualHoursData]);

  const [userList, setUserList] = useState([]);

  useEffect(() => {
    if (!isOpen) return;
    const excludedSet = excludedUserEmails == null || excludedUserEmails.length === 0
      ? new Set()
      : new Set(excludedUserEmails.map(e => String(e).toLowerCase()));
    const list = initialUserList.map(u => ({
      ...u,
      Excluded: excludedSet.has(String(u.UserEmail).toLowerCase()),
    }));
    setUserList(list);
  }, [isOpen, initialUserList, excludedUserEmails]);

  const handleToggle = useCallback((userEmail) => {
    setUserList(prev => prev.map(u =>
      u.UserEmail === userEmail ? { ...u, Excluded: !u.Excluded } : u
    ));
  }, []);

  const handleExcludeAll = useCallback(() => {
    setUserList(prev => prev.map(u => ({ ...u, Excluded: true })));
  }, []);

  const handleExcludeNone = useCallback(() => {
    setUserList(prev => prev.map(u => ({ ...u, Excluded: false })));
  }, []);

  const excludedCount = userList.filter(u => u.Excluded).length;

  const handleApply = useCallback(() => {
    const excluded = userList.filter(u => u.Excluded).map(u => u.UserEmail);
    onApply(excluded.length === 0 ? null : excluded);
    onClose();
  }, [userList, onApply, onClose]);

  const checkboxTemplate = (props) => {
    if (!props.UserEmail) return null;
    return (
      <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', margin: 0 }}>
        <input
          type="checkbox"
          checked={!!props.Excluded}
          onChange={() => handleToggle(props.UserEmail)}
          style={{ cursor: 'pointer', width: 16, height: 16 }}
        />
      </label>
    );
  };

  if (!isOpen) return null;

  const totalCount = userList.length;

  return (
    <div className="rfi-modal-overlay" onClick={onClose} style={{ zIndex: 10001 }}>
      <div
        className="rfi-modal"
        style={{
          width: '640px',
          maxWidth: '95vw',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rfi-modal-window-btns">
          <button className="rfi-modal-close" onClick={onClose}>&times;</button>
        </div>
        <div className="rfi-modal-header">
          <span className="rfi-header-title">
            Exclude Users from Hours and Capacity
          </span>
        </div>
        <div style={{
          padding: '12px 20px',
          background: '#f5f7fa',
          borderRadius: '4px',
          margin: '0 20px 12px',
          fontSize: '13px',
          color: '#555',
        }}>
          {totalCount} user{totalCount !== 1 ? 's' : ''} with assigned hours.
          {excludedCount === 0
            ? ' No users excluded (all counted).'
            : ` ${excludedCount} excluded from calculations.`}
        </div>

        <div style={{
          padding: '0 20px 12px',
          display: 'flex',
          gap: '8px',
          alignItems: 'center',
        }}>
          <button
            type="button"
            className="e-btn e-flat e-small"
            onClick={handleExcludeAll}
            style={{ padding: '6px 12px', fontSize: '13px' }}
          >
            Exclude All
          </button>
          <button
            type="button"
            className="e-btn e-flat e-small"
            onClick={handleExcludeNone}
            style={{ padding: '6px 12px', fontSize: '13px' }}
          >
            Exclude None
          </button>
        </div>

        <div style={{ flex: 1, minHeight: 300, overflow: 'hidden', padding: '0 20px' }}>
          <GridComponent
            dataSource={userList}
            height="380px"
            enableVirtualization={true}
            enableVirtualMaskRow={true}
            pageSettings={{ pageSize: 50 }}
            rowHeight={36}
            allowSorting={true}
            allowFiltering={true}
            filterSettings={{ type: 'Excel' }}
            allowResizing={true}
            toolbar={['Search']}
            filterBar={{ visible: true }}
          >
            <ColumnsDirective>
              <ColumnDirective
                field="Excluded"
                headerText="Exclude"
                width="90"
                textAlign="Center"
                template={checkboxTemplate}
                allowSorting={false}
                allowFiltering={false}
              />
              <ColumnDirective field="UserEmail" headerText="User Email" width="240" />
              <ColumnDirective
                field="TotalHours"
                headerText="Total Hours"
                width="120"
                textAlign="Right"
                format="N2"
              />
            </ColumnsDirective>
            <Inject services={[Sort, Toolbar, Filter, Resize, VirtualScroll]} />
          </GridComponent>
        </div>

        <div className="rfi-modal-footer">
          <button className="cancel-btn" onClick={onClose}>Cancel</button>
          <button className="save-btn" onClick={handleApply}>
            Apply ({excludedCount} excluded)
          </button>
        </div>
      </div>
    </div>
  );
}

export default ActualHoursUserFilterModal;
