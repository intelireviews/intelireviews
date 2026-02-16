import React, { useRef, useState, useEffect, useCallback } from 'react';
import { TreeGridComponent, ColumnsDirective, ColumnDirective, Inject, Sort, Filter, Edit, Toolbar, Resize, Selection } from '@syncfusion/ej2-react-treegrid';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/wbs-items`;
const PRODUCT_TYPES_API_URL = `${API_BASE_URL}/api/product-types`;
const STATUSES_API_URL = `${API_BASE_URL}/api/statuses`;
const PROJECTS_API_URL = `${API_BASE_URL}/api/projects`;

function WBS({ projectId }) {
  const gridRef = useRef(null);
  const productTypesRef = useRef([]);
  const statusesRef = useRef([]);
  const [treeField, setTreeField] = useState('WBSNumber');
  const [wbsData, setWbsData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [productTypes, setProductTypes] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [notification, setNotification] = useState(null);
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [projects, setProjects] = useState([]);
  const [selectedSourceProject, setSelectedSourceProject] = useState('');
  const [copyLoading, setCopyLoading] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteRecord, setDeleteRecord] = useState(null);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const fetchWBSItems = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const url = projectId ? `${API_URL}?projectId=${projectId}` : API_URL;
      const response = await fetch(url, {
        headers: await getAuthHeaders(),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      setWbsData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  const fetchProductTypes = useCallback(async () => {
    try {
      const response = await fetch(PRODUCT_TYPES_API_URL, { headers: await getAuthHeaders() });
      if (response.ok) {
        const data = await response.json();
        setProductTypes(data.map(pt => pt.Name));
      }
    } catch (err) {
      // Error handled silently
    }
  }, []);

  const fetchStatuses = useCallback(async () => {
    try {
      const response = await fetch(STATUSES_API_URL, { headers: await getAuthHeaders() });
      if (response.ok) {
        const data = await response.json();
        const names = data.map(s => s.Name);
        setStatuses(names);
        statusesRef.current = names;
      }
    } catch (err) {
      // Error handled silently
    }
  }, []);

  const fetchProjects = useCallback(async () => {
    try {
      const response = await fetch(PROJECTS_API_URL, { headers: await getAuthHeaders() });
      if (response.ok) {
        const data = await response.json();
        setProjects(data);
      }
    } catch (err) {
      // Error handled silently
    }
  }, []);

  const countDescendants = useCallback((parentId, data) => {
    let count = 0;
    const children = data.filter(item => item.ParentId === parentId);
    for (const child of children) {
      count += 1 + countDescendants(child.WBSId, data);
    }
    return count;
  }, []);

  const confirmDelete = async () => {
    if (!deleteRecord) return;
    const record = deleteRecord;
    setShowDeleteModal(false);
    setDeleteRecord(null);
    try {
      const response = await fetch(`${API_URL}/${record.WBSId}`, {
        method: 'DELETE',
        headers: await getAuthHeaders(),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to delete WBS item');
      }
      await fetchWBSItems();
    } catch (err) {
      showNotification(err.message, 'error');
      await fetchWBSItems();
    }
  };

  const handleCopyFromProject = async () => {
    if (!selectedSourceProject) {
      showNotification('Please select a source project.', 'error');
      return;
    }
    setCopyLoading(true);
    try {
      const response = await fetch(`${API_URL}/copy-from-project`, {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({
          sourceProjectId: parseInt(selectedSourceProject),
          targetProjectId: projectId,
        }),
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to copy WBS items');
      }
      const result = await response.json();
      showNotification(`Successfully copied ${result.copiedCount} WBS item(s) from the selected project.`, 'success');
      setShowCopyModal(false);
      setSelectedSourceProject('');
      await fetchWBSItems();
    } catch (err) {
      showNotification(err.message, 'error');
    } finally {
      setCopyLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) {
      fetchWBSItems();
    }
    fetchProductTypes();
    fetchStatuses();
    fetchProjects();
  }, [fetchWBSItems, fetchProductTypes, fetchStatuses, fetchProjects, projectId]);

  // Auto-refresh every 30 seconds (pauses during editing)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing) {
        fetchWBSItems();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchWBSItems, isEditing]);

  const filterSettings = { type: 'Excel' };
  const toolbar = [
    'Add', 'Edit',
    { text: 'Copy', tooltipText: 'Copy Selected WBS Item', id: 'copyWBS', prefixIcon: 'e-copy' },
    { text: 'Copy from Project', tooltipText: 'Copy all WBS items from another project', id: 'copyFromProject', prefixIcon: 'e-copy' },
    'Delete', 'Update', 'Cancel',
    'ExpandAll', 'CollapseAll'
  ];
  const editSettings = {
    allowEditing: true,
    allowAdding: true,
    allowDeleting: true,
    mode: 'Row',
    newRowPosition: 'Child'
  };

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') {
      setIsEditing(true);
    }
    if (args.requestType === 'delete') {
      args.cancel = true;
      const record = args.data && args.data[0] ? args.data[0] : args.data;
      if (record) {
        setDeleteRecord(record);
        setShowDeleteModal(true);
      }
    }
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' || args.requestType === 'cancel' || args.requestType === 'delete') {
      setIsEditing(false);
    }
    if (args.requestType === 'save') {
      try {
        if (args.action === 'add') {
          const response = await fetch(API_URL, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ParentId: args.data.ParentId || null,
              WBSNumber: args.data.WBSNumber,
              Description: args.data.Description,
              ProductType: args.data.ProductType,
              Status: args.data.Status || 'Active',
              ProjectId: projectId || null,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create WBS item');
          }
        } else if (args.action === 'edit') {
          const response = await fetch(`${API_URL}/${args.data.WBSId}`, {
            method: 'PUT',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ParentId: args.data.ParentId || null,
              WBSNumber: args.data.WBSNumber,
              Description: args.data.Description,
              ProductType: args.data.ProductType,
              Status: args.data.Status,
              ProjectId: projectId || null,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update WBS item');
          }
        }
        await fetchWBSItems();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchWBSItems();
      }
    }
  };

  // Collect all WBS numbers
  const getAllWBSNumbers = () => {
    return wbsData.map(item => item.WBSNumber);
  };

  // Get next WBS number in 00-000 format
  const getNextWBSNumber = (currentNumber, allNumbers) => {
    const [prefix, suffix] = currentNumber.split('-');
    let nextSuffix = parseInt(suffix, 10) + 1;
    let candidate;
    do {
      candidate = prefix + '-' + String(nextSuffix).padStart(3, '0');
      nextSuffix++;
    } while (allNumbers.includes(candidate));
    return candidate;
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'copyFromProject') {
      setSelectedSourceProject('');
      setShowCopyModal(true);
      return;
    }
    if (args.item.id === 'copyWBS') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const selected = selectedRecords[0];
        const allNumbers = getAllWBSNumbers();
        const nextNumber = getNextWBSNumber(selected.WBSNumber, allNumbers);
        try {
          const response = await fetch(API_URL, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ParentId: selected.ParentId || null,
              WBSNumber: nextNumber,
              Description: selected.Description + ' (Copy)',
              ProductType: selected.ProductType,
              Status: selected.Status,
              ProjectId: projectId || null,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to copy WBS item');
          }
          await fetchWBSItems();
        } catch (err) {
          showNotification(err.message, 'error');
        }
      } else {
        showNotification('Please select a WBS item to copy.', 'error');
      }
    }
  };

  const isWBSFirst = treeField === 'WBSNumber';

  if (loading && wbsData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading WBS items from database...</p>
        </div>
      </div>
    );
  }

  if (error && wbsData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to connect to database: {error}</p>
          <button onClick={fetchWBSItems} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  productTypesRef.current = productTypes;

  const statusEdit = {
    create: () => {
      const input = document.createElement('input');
      return input;
    },
    read: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        return element.ej2_instances[0].value;
      }
      return '';
    },
    destroy: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        element.ej2_instances[0].destroy();
      }
    },
    write: (args) => {
      new DropDownList({
        dataSource: statusesRef.current,
        value: args.rowData[args.column.field] || statusesRef.current[0] || 'Active',
        placeholder: 'Select Status',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  };

  const productTypeEdit = {
    create: () => {
      const input = document.createElement('input');
      return input;
    },
    read: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        return element.ej2_instances[0].value;
      }
      return '';
    },
    destroy: (element) => {
      if (element && element.ej2_instances && element.ej2_instances[0]) {
        element.ej2_instances[0].destroy();
      }
    },
    write: (args) => {
      new DropDownList({
        dataSource: productTypesRef.current,
        value: args.rowData[args.column.field],
        placeholder: 'Select Product Type',
        floatLabelType: 'Never'
      }).appendTo(args.element);
    }
  };

  const commonProps = {
    ref: gridRef,
    dataSource: wbsData,
    idMapping: 'WBSId',
    parentIdMapping: 'ParentId',
    treeColumnIndex: 1,
    height: '100%',
    allowSorting: true,
    sortSettings: { columns: [{ field: 'WBSNumber', direction: 'Ascending' }] },
    editSettings: editSettings,
    allowFiltering: true,
    filterSettings: filterSettings,
    toolbar: toolbar,
    toolbarClick: handleToolbarClick,
    actionBegin: handleActionBegin,
    actionComplete: handleActionComplete,
    allowResizing: true,
    allowSelection: true,
    selectionSettings: { type: 'Single' }
  };

  return (
    <div className='control-pane'>
      <div className='control-section'>
        {notification && (
          <div className={`notification-banner ${notification.type}`}>
            <span>{notification.message}</span>
            <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
          </div>
        )}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '8px',
          padding: '8px 12px', background: '#f5f5f5', borderBottom: '1px solid #e0e0e0',
          fontSize: '13px', color: '#333'
        }}>
          <span style={{ fontWeight: '500' }}>Tree display by:</span>
          <button
            onClick={() => setTreeField('WBSNumber')}
            style={{
              padding: '4px 14px', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer',
              background: isWBSFirst ? '#1976d2' : '#fff',
              color: isWBSFirst ? '#fff' : '#333',
              fontWeight: isWBSFirst ? '600' : '400',
              fontSize: '13px'
            }}
          >
            WBS Number
          </button>
          <button
            onClick={() => setTreeField('Description')}
            style={{
              padding: '4px 14px', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer',
              background: !isWBSFirst ? '#1976d2' : '#fff',
              color: !isWBSFirst ? '#fff' : '#333',
              fontWeight: !isWBSFirst ? '600' : '400',
              fontSize: '13px'
            }}
          >
            Description
          </button>
        </div>
        {isWBSFirst ? (
          <TreeGridComponent key='wbs' {...commonProps}>
            <ColumnsDirective>
              <ColumnDirective field='WBSId' headerText='ID' isPrimaryKey={true} visible={false} />
              <ColumnDirective field='WBSNumber' headerText='WBS Number' width='250' validationRules={{ required: true }} />
              <ColumnDirective field='Description' headerText='Description' width='300' validationRules={{ required: true }} clipMode='EllipsisWithTooltip' />
              <ColumnDirective field='ProductType' headerText='Product Type' width='150' editType='dropdownedit' edit={productTypeEdit} validationRules={{ required: true }} />
              <ColumnDirective field='Status' headerText='Status' width='120' editType='dropdownedit' edit={statusEdit} validationRules={{ required: true }} />
              <ColumnDirective field='ModifiedBy' headerText='Modified By' width='130' allowEditing={false} />
              <ColumnDirective field='ModifiedDate' headerText='Modified Date' width='160' type='dateTime' format='MM/dd/yyyy hh:mm a' allowEditing={false} />
            </ColumnsDirective>
            <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection]} />
          </TreeGridComponent>
        ) : (
          <TreeGridComponent key='desc' {...commonProps}>
            <ColumnsDirective>
              <ColumnDirective field='WBSId' headerText='ID' isPrimaryKey={true} visible={false} />
              <ColumnDirective field='Description' headerText='Description' width='350' validationRules={{ required: true }} clipMode='EllipsisWithTooltip' />
              <ColumnDirective field='WBSNumber' headerText='WBS Number' width='200' validationRules={{ required: true }} />
              <ColumnDirective field='ProductType' headerText='Product Type' width='150' editType='dropdownedit' edit={productTypeEdit} validationRules={{ required: true }} />
              <ColumnDirective field='Status' headerText='Status' width='120' editType='dropdownedit' edit={statusEdit} validationRules={{ required: true }} />
              <ColumnDirective field='ModifiedBy' headerText='Modified By' width='130' allowEditing={false} />
              <ColumnDirective field='ModifiedDate' headerText='Modified Date' width='160' type='dateTime' format='MM/dd/yyyy hh:mm a' allowEditing={false} />
            </ColumnsDirective>
            <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection]} />
          </TreeGridComponent>
        )}
      </div>

      {/* Copy from Project Modal */}
      {showCopyModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex',
          justifyContent: 'center', alignItems: 'center', zIndex: 10000
        }}>
          <div style={{
            backgroundColor: '#fff', borderRadius: '8px', padding: '24px',
            width: '440px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.2)'
          }}>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 600 }}>
              Copy WBS Items from Another Project
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#666' }}>
              This will copy all WBS items from the selected project into the current project.
              The current project must have no existing WBS items.
            </p>
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 500 }}>
                Source Project
              </label>
              <select
                value={selectedSourceProject}
                onChange={(e) => setSelectedSourceProject(e.target.value)}
                style={{
                  width: '100%', padding: '8px 10px', fontSize: '13px',
                  border: '1px solid #ccc', borderRadius: '4px'
                }}
              >
                <option value="">-- Select a project --</option>
                {projects
                  .filter(p => p.Id !== projectId)
                  .map(p => (
                    <option key={p.Id} value={p.Id}>
                      {p.Plant} - {p.ProjectNumber}
                    </option>
                  ))}
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                onClick={() => { setShowCopyModal(false); setSelectedSourceProject(''); }}
                style={{
                  padding: '8px 20px', fontSize: '13px', border: '1px solid #ccc',
                  borderRadius: '4px', backgroundColor: '#fff', cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleCopyFromProject}
                disabled={copyLoading || !selectedSourceProject}
                style={{
                  padding: '8px 20px', fontSize: '13px', border: 'none',
                  borderRadius: '4px', backgroundColor: '#1976d2', color: '#fff',
                  cursor: copyLoading || !selectedSourceProject ? 'not-allowed' : 'pointer',
                  opacity: copyLoading || !selectedSourceProject ? 0.6 : 1
                }}
              >
                {copyLoading ? 'Copying...' : 'Copy WBS Items'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && deleteRecord && (() => {
        const descendantCount = countDescendants(deleteRecord.WBSId, wbsData);
        return (
          <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 10000,
            display: 'flex', justifyContent: 'center', alignItems: 'center'
          }} onClick={() => { setShowDeleteModal(false); setDeleteRecord(null); }}>
            <div style={{
              backgroundColor: '#fff', borderRadius: '8px', padding: '24px',
              width: '460px', maxWidth: '90vw', boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
            }} onClick={(e) => e.stopPropagation()}>
              <h3 style={{ margin: '0 0 20px 0', fontSize: '18px', color: '#c62828', borderBottom: '1px solid #eee', paddingBottom: '12px' }}>
                Delete WBS Item
              </h3>
              <p style={{ margin: '0 0 12px 0', fontSize: '14px', color: '#555' }}>
                <strong>{deleteRecord.WBSNumber}</strong> &mdash; {deleteRecord.Description}
              </p>
              {descendantCount > 0 ? (
                <>
                  <p style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#666' }}>This will:</p>
                  <ul style={{ margin: '0 0 20px 0', paddingLeft: '20px', fontSize: '13px', color: '#555', lineHeight: '1.7' }}>
                    <li>Delete this WBS item</li>
                    <li>Delete <strong>{descendantCount}</strong> child item{descendantCount > 1 ? 's' : ''} under it</li>
                  </ul>
                </>
              ) : (
                <p style={{ margin: '0 0 20px 0', fontSize: '13px', color: '#666' }}>
                  Are you sure you want to delete this WBS item?
                </p>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid #eee', paddingTop: '16px' }}>
                <button onClick={() => { setShowDeleteModal(false); setDeleteRecord(null); }}
                  style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #ccc', backgroundColor: '#f5f5f5', color: '#333' }}>
                  Cancel
                </button>
                <button onClick={confirmDelete}
                  style={{ padding: '8px 20px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #c62828', backgroundColor: '#c62828', color: '#fff' }}>
                  Confirm Delete
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export default WBS;
