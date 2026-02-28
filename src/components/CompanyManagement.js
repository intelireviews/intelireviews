import React, { useRef, useState, useEffect, useCallback } from 'react';
import { GridComponent, ColumnsDirective, ColumnDirective, Sort, Inject, Toolbar, Filter, Edit, Resize, Selection } from '@syncfusion/ej2-react-grids';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const API = `${API_BASE_URL}/api`;
const COMPANIES_API = `${API}/companies`;
const GUEST_USERS_API = `${API}/guest-users`;

const STATUS_OPTIONS = ['active', 'past_due', 'cancelled', 'suspended'];

function CompanyManagement() {
  const gridRef = useRef(null);
  const [activeTab, setActiveTab] = useState('companies');
  const [notification, setNotification] = useState(null);

  // Companies tab
  const [companiesData, setCompaniesData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isEditing, setIsEditing] = useState(false);

  // Subscriptions tab
  const [isAppAdmin, setIsAppAdmin] = useState(false);
  const [subscriptionsByCompany, setSubscriptionsByCompany] = useState({});
  const [selectedCompanyId, setSelectedCompanyId] = useState(null);
  const [showSubModal, setShowSubModal] = useState(false);
  const [editingSub, setEditingSub] = useState(null);
  const [subForm, setSubForm] = useState({
    PlanCode: '', SeatLimit: '', StartsAt: '', ExpiresAt: '', Status: 'active', ExternalSubscriptionId: '',
  });

  // Marketplace events tab
  const [marketplaceEvents, setMarketplaceEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  // ── Data fetching ──

  const fetchAppAdmin = useCallback(async () => {
    try {
      const r = await fetch(`${GUEST_USERS_API}/is-app-admin`, { headers: await getAuthHeaders() });
      const d = await r.json();
      return d.isAppAdmin === true;
    } catch { return false; }
  }, []);

  const fetchCompanies = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(COMPANIES_API, { headers: await getAuthHeaders() });
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      setCompaniesData(await response.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchSubscription = useCallback(async (companyId) => {
    try {
      const res = await fetch(`${COMPANIES_API}/${companyId}/subscription`, { headers: await getAuthHeaders() });
      if (!res.ok) return null;
      const data = await res.json();
      return data;
    } catch { return null; }
  }, []);

  const fetchAllSubscriptions = useCallback(async (companies) => {
    const limit = 50;
    const toFetch = companies.slice(0, limit).map((c) => c.Id);
    const results = await Promise.all(toFetch.map((id) => fetchSubscription(id)));
    const byId = {};
    toFetch.forEach((id, i) => { byId[id] = results[i]; });
    setSubscriptionsByCompany(byId);
  }, [fetchSubscription]);

  const fetchMarketplaceEvents = useCallback(async () => {
    try {
      setEventsLoading(true);
      const res = await fetch(`${COMPANIES_API}/marketplace-events/all`, { headers: await getAuthHeaders() });
      if (res.ok) setMarketplaceEvents(await res.json());
    } catch (_) {}
    finally { setEventsLoading(false); }
  }, []);

  useEffect(() => {
    (async () => {
      const admin = await fetchAppAdmin();
      setIsAppAdmin(admin);
      const response = await fetch(COMPANIES_API, { headers: await getAuthHeaders() });
      if (response.ok) {
        const data = await response.json();
        setCompaniesData(data);
        if (admin) await fetchAllSubscriptions(data);
      }
      setLoading(false);
    })();
  }, [fetchAppAdmin, fetchAllSubscriptions]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (!isEditing && !error) fetchCompanies();
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchCompanies, isEditing, error]);

  // ── Companies grid CRUD ──

  const activeTemplate = (props) => {
    const isActive = props.IsActive;
    return (
      <span style={{
        display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '2px 8px',
        borderRadius: '4px', backgroundColor: isActive ? '#e8f5e9' : '#ffebee',
        color: isActive ? '#2e7d32' : '#c62828', fontSize: '12px', fontWeight: 500,
      }}>
        <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: isActive ? '#4caf50' : '#ef5350' }} />
        {isActive ? 'Active' : 'Inactive'}
      </span>
    );
  };

  const handleActionBegin = (args) => {
    if (args.requestType === 'beginEdit' || args.requestType === 'add') setIsEditing(true);
  };

  const handleActionComplete = async (args) => {
    if (args.requestType === 'save' || args.requestType === 'cancel' || args.requestType === 'delete') setIsEditing(false);
    if (args.requestType === 'save') {
      try {
        if (args.action === 'add') {
          const response = await fetch(COMPANIES_API, {
            method: 'POST', headers: await getAuthHeaders(),
            body: JSON.stringify({
              CompanyName: args.data.CompanyName, CompanyCode: args.data.CompanyCode,
              Address: args.data.Address, City: args.data.City, State: args.data.State,
              ZipCode: args.data.ZipCode, Country: args.data.Country, Phone: args.data.Phone,
              Email: args.data.Email, Website: args.data.Website, IsActive: args.data.IsActive,
            }),
          });
          if (!response.ok) { const err = await response.json(); throw new Error(err.error || 'Failed to create company'); }
        } else if (args.action === 'edit') {
          const response = await fetch(`${COMPANIES_API}/${args.data.Id}`, {
            method: 'PUT', headers: await getAuthHeaders(),
            body: JSON.stringify({
              CompanyName: args.data.CompanyName, CompanyCode: args.data.CompanyCode,
              Address: args.data.Address, City: args.data.City, State: args.data.State,
              ZipCode: args.data.ZipCode, Country: args.data.Country, Phone: args.data.Phone,
              Email: args.data.Email, Website: args.data.Website, IsActive: args.data.IsActive,
            }),
          });
          if (!response.ok) { const err = await response.json(); throw new Error(err.error || 'Failed to update company'); }
        }
        await fetchCompanies();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchCompanies();
      }
    } else if (args.requestType === 'delete') {
      try {
        for (const record of args.data) {
          const response = await fetch(`${COMPANIES_API}/${record.Id}`, { method: 'DELETE', headers: await getAuthHeaders() });
          if (!response.ok) { const err = await response.json(); throw new Error(err.error || 'Failed to delete company'); }
        }
        await fetchCompanies();
      } catch (err) {
        showNotification(err.message, 'error');
        await fetchCompanies();
      }
    }
  };

  const handleToolbarClick = async (args) => {
    if (args.item.id === 'copyCompany') {
      const selectedRecords = gridRef.current.getSelectedRecords();
      if (selectedRecords.length > 0) {
        const s = selectedRecords[0];
        try {
          const response = await fetch(COMPANIES_API, {
            method: 'POST', headers: await getAuthHeaders(),
            body: JSON.stringify({
              CompanyName: `${s.CompanyName} (Copy)`, CompanyCode: s.CompanyCode ? `${s.CompanyCode}_COPY` : null,
              Address: s.Address, City: s.City, State: s.State, ZipCode: s.ZipCode,
              Country: s.Country, Phone: s.Phone, Email: s.Email, Website: s.Website, IsActive: s.IsActive,
            }),
          });
          if (!response.ok) { const err = await response.json(); throw new Error(err.error || 'Failed to copy company'); }
          await fetchCompanies();
        } catch (err) { showNotification(err.message, 'error'); }
      } else {
        showNotification('Please select a company to copy.', 'error');
      }
    }
  };

  // ── Subscription CRUD ──

  const openCreateSub = (companyId) => {
    setEditingSub(null);
    setSelectedCompanyId(companyId);
    setSubForm({ PlanCode: '', SeatLimit: '', StartsAt: '', ExpiresAt: '', Status: 'active', ExternalSubscriptionId: '' });
    setShowSubModal(true);
  };

  const openEditSub = (companyId, sub) => {
    setEditingSub(sub);
    setSelectedCompanyId(companyId);
    setSubForm({
      PlanCode: sub.planCode || '',
      SeatLimit: sub.seatLimit == null ? '' : String(sub.seatLimit),
      StartsAt: sub.startsAt ? new Date(sub.startsAt).toISOString().slice(0, 10) : '',
      ExpiresAt: sub.expiresAt ? new Date(sub.expiresAt).toISOString().slice(0, 10) : '',
      Status: sub.status || 'active',
      ExternalSubscriptionId: sub.externalSubscriptionId || '',
    });
    setShowSubModal(true);
  };

  const handleSubSubmit = async (e) => {
    e.preventDefault();
    const seatLimit = subForm.SeatLimit === '' || subForm.SeatLimit === 'Unlimited' ? null : parseInt(subForm.SeatLimit, 10);
    if (subForm.SeatLimit !== '' && subForm.SeatLimit !== 'Unlimited' && (isNaN(seatLimit) || seatLimit < 0)) {
      showNotification('Seat limit must be a non-negative number or Unlimited'); return;
    }
    if (!subForm.PlanCode.trim()) { showNotification('Plan code is required'); return; }
    const payload = {
      PlanCode: subForm.PlanCode.trim(), SeatLimit: seatLimit,
      StartsAt: subForm.StartsAt || new Date().toISOString().slice(0, 10),
      ExpiresAt: subForm.ExpiresAt || null, Status: subForm.Status,
      ExternalSubscriptionId: subForm.ExternalSubscriptionId.trim() || undefined,
    };
    if (!payload.ExpiresAt) delete payload.ExpiresAt;
    try {
      const headers = await getAuthHeaders();
      if (editingSub) {
        const res = await fetch(`${COMPANIES_API}/${selectedCompanyId}/subscription/${editingSub.id}`, {
          method: 'PATCH', headers, body: JSON.stringify(payload),
        });
        if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Update failed'); }
        showNotification('Subscription updated', 'success');
      } else {
        const res = await fetch(`${COMPANIES_API}/${selectedCompanyId}/subscription`, {
          method: 'POST', headers, body: JSON.stringify(payload),
        });
        if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Create failed'); }
        showNotification('Subscription created', 'success');
      }
      setShowSubModal(false);
      const updated = await fetchSubscription(selectedCompanyId);
      setSubscriptionsByCompany((prev) => ({ ...prev, [selectedCompanyId]: updated }));
    } catch (err) { showNotification(err.message); }
  };

  // ── Tab styling ──

  const tabStyle = (tab) => ({
    fontWeight: activeTab === tab ? 600 : 400,
    borderBottom: activeTab === tab ? '2px solid #1976d2' : 'none',
    background: 'none', border: 'none', padding: '8px 16px', cursor: 'pointer',
    fontSize: '14px', color: activeTab === tab ? '#1976d2' : '#666',
  });

  const statusBadge = (status) => {
    const colors = {
      active: { bg: '#e8f5e9', color: '#2e7d32', dot: '#4caf50' },
      past_due: { bg: '#fff3e0', color: '#e65100', dot: '#ff9800' },
      suspended: { bg: '#fff3e0', color: '#e65100', dot: '#ff9800' },
      cancelled: { bg: '#ffebee', color: '#c62828', dot: '#ef5350' },
    };
    const c = colors[status] || colors.cancelled;
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '2px 10px', borderRadius: '4px', backgroundColor: c.bg, color: c.color, fontSize: '12px', fontWeight: 500 }}>
        <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: c.dot }} />
        {status}
      </span>
    );
  };

  const companyName = (id) => companiesData.find((c) => c.Id === id)?.CompanyName || `Company ${id}`;

  // ── Loading / error ──

  if (loading && companiesData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>Loading companies...</p>
        </div>
      </div>
    );
  }

  if (error && companiesData.length === 0) {
    return (
      <div className='control-pane'>
        <div className='control-section' style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '400px', gap: '16px' }}>
          <p style={{ fontSize: '16px', color: '#d32f2f' }}>Failed to load companies: {error}</p>
          <button onClick={fetchCompanies} style={{ padding: '8px 24px', fontSize: '14px', cursor: 'pointer', borderRadius: '4px', border: '1px solid #1976d2', backgroundColor: '#1976d2', color: '#fff' }}>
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

        <div style={{ display: 'flex', gap: '0', borderBottom: '1px solid #e9ecef', marginBottom: '16px' }}>
          <button onClick={() => setActiveTab('companies')} style={tabStyle('companies')}>Companies</button>
          <button onClick={() => setActiveTab('subscriptions')} style={tabStyle('subscriptions')}>Subscriptions</button>
          <button onClick={() => { setActiveTab('events'); if (marketplaceEvents.length === 0) fetchMarketplaceEvents(); }} style={tabStyle('events')}>Marketplace Events</button>
        </div>

        {/* ── Companies Tab ── */}
        {activeTab === 'companies' && (
          <GridComponent
            ref={gridRef}
            dataSource={companiesData}
            height='100%'
            allowSorting={true}
            editSettings={{ allowEditing: true, allowAdding: true, allowDeleting: true }}
            allowFiltering={true}
            filterSettings={{ type: 'Excel' }}
            toolbar={['Add', 'Edit', { text: 'Copy', tooltipText: 'Copy Selected Company', id: 'copyCompany', prefixIcon: 'e-copy' }, 'Delete', 'Update', 'Cancel']}
            toolbarClick={handleToolbarClick}
            actionBegin={handleActionBegin}
            actionComplete={handleActionComplete}
            allowResizing={true}
            allowSelection={true}
            selectionSettings={{ type: 'Single' }}
          >
            <ColumnsDirective>
              <ColumnDirective field='Id' headerText='ID' width='70' textAlign='Right' isPrimaryKey={true} visible={false} />
              <ColumnDirective field='CompanyName' headerText='Company Name' width='200' validationRules={{ required: true }} />
              <ColumnDirective field='CompanyCode' headerText='Code' width='100' />
              <ColumnDirective field='City' headerText='City' width='120' />
              <ColumnDirective field='State' headerText='State' width='80' />
              <ColumnDirective field='Country' headerText='Country' width='100' />
              <ColumnDirective field='Phone' headerText='Phone' width='130' />
              <ColumnDirective field='Email' headerText='Email' width='200' />
              <ColumnDirective field='IsActive' headerText='Status' width='100' textAlign='Center' template={activeTemplate} editType='booleanedit' edit={{ params: { checked: true } }} displayAsCheckBox={false} />
              <ColumnDirective field='ModifiedBy' headerText='Modified By' width='120' allowEditing={false} />
              <ColumnDirective field='ModifiedDate' headerText='Modified Date' width='160' type='dateTime' format='MM/dd/yyyy hh:mm a' allowEditing={false} />
            </ColumnsDirective>
            <Inject services={[Sort, Toolbar, Filter, Edit, Resize, Selection]} />
          </GridComponent>
        )}

        {/* ── Subscriptions Tab ── */}
        {activeTab === 'subscriptions' && (
          <div>
            {!isAppAdmin ? (
              <div style={{ padding: '20px', textAlign: 'center', color: '#666' }}>
                <p>Only app administrators can manage subscriptions.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {companiesData.slice(0, 50).map((c) => {
                  const subData = subscriptionsByCompany[c.Id];
                  const sub = subData?.active || (subData?.subscriptions && subData.subscriptions[0]) || null;
                  const isMarketplace = !!(sub?.azureMarketplaceSubId);
                  return (
                    <div key={c.Id} style={{
                      border: '1px solid #e9ecef', borderRadius: '8px', padding: '16px',
                      backgroundColor: sub ? '#fff' : '#fafafa',
                      borderLeft: sub ? `4px solid ${sub.status === 'active' ? '#4caf50' : sub.status === 'suspended' ? '#ff9800' : '#ef5350'}` : '4px solid #e0e0e0',
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
                        <div style={{ flex: '1 1 200px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                            <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: '#333' }}>{c.CompanyName}</h4>
                            {c.CompanyCode && <span style={{ fontSize: '11px', color: '#999', backgroundColor: '#f5f5f5', padding: '1px 6px', borderRadius: '3px' }}>{c.CompanyCode}</span>}
                          </div>
                          {sub ? (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '13px', color: '#555' }}>
                              <div><span style={{ fontWeight: 500, color: '#888' }}>Plan:</span> <strong>{sub.planCode}</strong></div>
                              <div><span style={{ fontWeight: 500, color: '#888' }}>Seats:</span> {sub.seatLimit == null ? 'Unlimited' : sub.seatLimit}</div>
                              <div><span style={{ fontWeight: 500, color: '#888' }}>Status:</span> {statusBadge(sub.status)}</div>
                              {sub.expiresAt && <div><span style={{ fontWeight: 500, color: '#888' }}>Expires:</span> {new Date(sub.expiresAt).toLocaleDateString()}</div>}
                              {isMarketplace && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <span style={{ display: 'inline-block', width: '14px', height: '14px', borderRadius: '3px', backgroundColor: '#0078d4', color: '#fff', fontSize: '9px', fontWeight: 700, textAlign: 'center', lineHeight: '14px' }}>M</span>
                                  <span style={{ fontSize: '11px', color: '#0078d4', fontWeight: 500 }}>Azure Marketplace</span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <p style={{ margin: 0, fontSize: '13px', color: '#999' }}>No subscription</p>
                          )}
                          {isMarketplace && sub && (
                            <div style={{ marginTop: '8px', fontSize: '11px', color: '#888', display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                              {sub.azureMarketplaceSubId && <span>Sub ID: <code style={{ fontSize: '10px' }}>{sub.azureMarketplaceSubId.slice(0, 12)}...</code></span>}
                              {sub.azureMarketplacePlanId && <span>Plan ID: <code style={{ fontSize: '10px' }}>{sub.azureMarketplacePlanId}</code></span>}
                              {sub.beneficiaryTenantId && <span>Tenant: <code style={{ fontSize: '10px' }}>{sub.beneficiaryTenantId.slice(0, 12)}...</code></span>}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                          {sub && (
                            <button className="e-btn e-flat e-small" onClick={() => openEditSub(c.Id, sub)} title="Edit subscription">
                              <span className="e-btn-icon e-icons e-edit" style={{ marginRight: 4 }} />Edit
                            </button>
                          )}
                          <button className="e-btn e-flat e-primary e-small" onClick={() => openCreateSub(c.Id)} title={sub ? 'Add another subscription' : 'Create subscription'}>
                            <span className="e-btn-icon e-icons e-add" style={{ marginRight: 4 }} />{sub ? 'Add' : 'Create'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Marketplace Events Tab ── */}
        {activeTab === 'events' && (
          <div>
            {eventsLoading ? (
              <p style={{ textAlign: 'center', color: '#666', padding: '40px 0' }}>Loading marketplace events...</p>
            ) : marketplaceEvents.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 0', color: '#999' }}>
                <span className="e-icons e-info" style={{ fontSize: '32px', display: 'block', marginBottom: '12px' }} />
                <p style={{ fontSize: '14px', margin: 0 }}>No marketplace events recorded yet.</p>
                <p style={{ fontSize: '12px', margin: '4px 0 0', color: '#bbb' }}>Events appear here when subscriptions are activated, changed, suspended, or cancelled via Azure Marketplace.</p>
              </div>
            ) : (
              <GridComponent
                dataSource={marketplaceEvents}
                height={400}
                toolbar={['Search']}
                allowFiltering={true}
                filterSettings={{ type: 'Excel' }}
                allowResizing={true}
                allowSorting={true}
              >
                <ColumnsDirective>
                  <ColumnDirective field='Id' headerText='ID' width='60' isPrimaryKey={true} visible={false} />
                  <ColumnDirective field='EventType' headerText='Event' width='140' template={(props) => {
                    const colors = {
                      Activated: '#4caf50', ChangePlan: '#1976d2', ChangeQuantity: '#1976d2',
                      Suspend: '#ff9800', Reinstate: '#4caf50', Unsubscribe: '#ef5350', Renew: '#4caf50',
                    };
                    return (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 500 }}>
                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: colors[props.EventType] || '#999' }} />
                        {props.EventType}
                      </span>
                    );
                  }} />
                  <ColumnDirective field='SubscriptionId' headerText='Subscription ID' width='280' template={(props) => (
                    <code style={{ fontSize: '11px', color: '#555' }}>{props.SubscriptionId}</code>
                  )} />
                  <ColumnDirective field='Success' headerText='Status' width='90' textAlign='Center' template={(props) => (
                    <span style={{
                      padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 500,
                      backgroundColor: props.Success ? '#e8f5e9' : '#ffebee',
                      color: props.Success ? '#2e7d32' : '#c62828',
                    }}>
                      {props.Success ? 'OK' : 'Failed'}
                    </span>
                  )} />
                  <ColumnDirective field='ErrorMessage' headerText='Error' width='250' />
                  <ColumnDirective field='ProcessedAt' headerText='Time' width='180' type='dateTime' format='MM/dd/yyyy hh:mm a' />
                </ColumnsDirective>
                <Inject services={[Sort, Toolbar, Filter, Resize]} />
              </GridComponent>
            )}
          </div>
        )}

        {/* ── Subscription Modal ── */}
        {showSubModal && (
          <div className="subscription-modal-overlay" onClick={() => setShowSubModal(false)}>
            <div className="subscription-modal" onClick={(e) => e.stopPropagation()}>
              <h3>{editingSub ? 'Edit Subscription' : 'Create Subscription'}</h3>
              <p style={{ fontSize: '13px', color: '#666', margin: '0 0 16px' }}>{companyName(selectedCompanyId)}</p>
              <form onSubmit={handleSubSubmit}>
                <div style={{ marginBottom: '12px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>Plan Code *</label>
                  <input
                    value={subForm.PlanCode} required
                    onChange={(e) => setSubForm((f) => ({ ...f, PlanCode: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' }}
                  />
                </div>
                <div style={{ marginBottom: '12px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>Seat Limit (empty = unlimited)</label>
                  <input
                    type="text" value={subForm.SeatLimit} placeholder="Unlimited"
                    onChange={(e) => setSubForm((f) => ({ ...f, SeatLimit: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: '12px', marginBottom: '12px' }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>Starts At</label>
                    <input
                      type="date" value={subForm.StartsAt}
                      onChange={(e) => setSubForm((f) => ({ ...f, StartsAt: e.target.value }))}
                      style={{ width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>Expires At</label>
                    <input
                      type="date" value={subForm.ExpiresAt}
                      onChange={(e) => setSubForm((f) => ({ ...f, ExpiresAt: e.target.value }))}
                      style={{ width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
                <div style={{ marginBottom: '12px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>Status</label>
                  <select
                    value={subForm.Status}
                    onChange={(e) => setSubForm((f) => ({ ...f, Status: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' }}
                  >
                    {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div style={{ marginBottom: '16px' }}>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '4px' }}>External Subscription ID</label>
                  <input
                    value={subForm.ExternalSubscriptionId}
                    onChange={(e) => setSubForm((f) => ({ ...f, ExternalSubscriptionId: e.target.value }))}
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button type="button" className="e-btn e-flat" onClick={() => setShowSubModal(false)}>Cancel</button>
                  <button type="submit" className="e-btn e-primary">
                    <span className="e-btn-icon e-icons e-save" style={{ marginRight: 4 }} />
                    {editingSub ? 'Update' : 'Create'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default CompanyManagement;
