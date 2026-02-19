import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection } from '@syncfusion/ej2-react-grids';
import { DropDownList } from '@syncfusion/ej2-dropdowns';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const API_URL = `${API_BASE_URL}/api/product-types`;
const STATUSES_API_URL = `${API_BASE_URL}/api/statuses`;

function ProductType() {
  const gridRef = useRef(null);
  const statusesRef = useRef([]);
  const [productTypeData, setProductTypeData] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  // Headers are now fetched dynamically via getAuthHeaders()

  const fetchProductTypes = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(API_URL, {
        headers: await getAuthHeaders(),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const data = await response.json();
      setProductTypeData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const [isEditing, setIsEditing] = useState(false);

  const fetchStatuses = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(STATUSES_API_URL, { headers });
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

  useEffect(() => {
    fetchProductTypes();
    fetchStatuses();
  }, [fetchProductTypes, fetchStatuses]);

  // Auto-refresh every 30 seconds (pauses during editing)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing) {
        fetchProductTypes();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchProductTypes, isEditing]);

  const filterSettings = { type: 'Excel' };
  const toolbar = [
    'Add',
    'Edit',
    { text: 'Copy', tooltipText: 'Copy Selected Product Type', id: 'copyProductType', prefixIcon: 'e-copy' },
    'Delete',
    'Update',
    'Cancel'
  ];
  const editSettings = { allowEditing: true, allowAdding: true, allowDeleting: true };
  const sortSettings = { columns: [{ field: 'WBSNumber', direction: 'Ascending' }] };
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

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') {
      setIsEditing(true);
    }
    // Validate fields on save
    if (args.requestType === 'save' && args.data) {
      const wbsNumber = args.data.WBSNumber;
      if (wbsNumber && !/^\d{2}-\d{3}$/.test(wbsNumber)) {
        args.cancel = true;
        showNotification('WBS Number must be in 00-000 format (e.g. 01-001).', 'error');
        return;
      }
      if (!args.data.Status || args.data.Status.trim() === '') {
        args.cancel = true;
        showNotification('Status cannot be blank.', 'error');
        return;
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
              ProductTypeCode: args.data.ProductTypeCode,
              Name: args.data.Name,
              WBSNumber: args.data.WBSNumber,
              Status: args.data.Status || 'Active',
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to create product type');
          }
        } else if (args.action === 'edit') {
          const response = await fetch(`${API_URL}/${args.data.Id}`, {
            method: 'PUT',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ProductTypeCode: args.data.ProductTypeCode,
              Name: args.data.Name,
              WBSNumber: args.data.WBSNumber,
              Status: args.data.Status,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to update product type');
          }
        }
        await fetchProductTypes();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchProductTypes();
      }
    } else if (args.requestType === 'delete') {
      try {
        const deletedRecords = args.data;
        for (const record of deletedRecords) {
          const response = await fetch(`${API_URL}/${record.Id}`, {
            method: 'DELETE',
            headers: await getAuthHeaders(),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to delete product type');
          }
        }
        await fetchProductTypes();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchProductTypes();
      }
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'copyProductType') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const selected = selectedRecords[0];
        try {
          const response = await fetch(API_URL, {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({
              ProductTypeCode: selected.ProductTypeCode + '-COPY',
              Name: selected.Name + ' (Copy)',
              WBSNumber: selected.WBSNumber,
              Status: selected.Status,
            }),
          });
          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'Failed to copy product type');
          }
          await fetchProductTypes();
        } catch (err) {
          showNotification(err.message, 'error');
        }
      } else {
        showNotification('Please select a product type to copy.', 'error');
      }
    }
  };

  if (loading && productTypeData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading product types from database...</p>
        </div>
      </div>
    );
  }

  if (error && productTypeData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to connect to database: {error}</p>
          <button onClick={fetchProductTypes} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className='control-pane'>
      <div className='control-section'>
        {notification && (
          <div className={`notification-banner ${notification.type}`}>
            <span>{notification.message}</span>
            <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
          </div>
        )}
        <GridComponent
          ref={gridRef}
          dataSource={productTypeData}
          height='100%'
          allowSorting={true}
          sortSettings={sortSettings}
          editSettings={editSettings}
          allowFiltering={true}
          filterSettings={filterSettings}
          toolbar={toolbar}
          toolbarClick={handleToolbarClick}
          actionBegin={handleActionBegin}
          actionComplete={handleActionComplete}
          allowResizing={true}
          allowSelection={true}
          selectionSettings={{ type: 'Single' }}
        >
          <ColumnsDirective>
            <ColumnDirective field='Id' headerText='ID' width='80' textAlign='Right' isPrimaryKey={true} visible={false} />
            <ColumnDirective field='ProductTypeCode' headerText='Code' width='120' validationRules={{ required: true }} />
            <ColumnDirective field='Name' headerText='Name' width='180' validationRules={{ required: true }} />
            <ColumnDirective field='WBSNumber' headerText='WBS Number' width='140' validationRules={{ required: true }} />
            <ColumnDirective field='Status' headerText='Status' width='120' editType='dropdownedit' edit={statusEdit} />
            <ColumnDirective field='ModifiedBy' headerText='Modified By' width='130' allowEditing={false} />
            <ColumnDirective field='ModifiedDate' headerText='Modified Date' width='160' type='dateTime' format='MM/dd/yyyy hh:mm a' allowEditing={false} />
          </ColumnsDirective>
          <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection]} />
        </GridComponent>
      </div>
    </div>
  );
}

export default ProductType;
