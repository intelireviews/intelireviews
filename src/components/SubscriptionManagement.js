import React, { useState, useEffect, useCallback } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import CompanySubscriptionView from './CompanySubscriptionView';

const API = `${API_BASE_URL}/api`;
const GUEST_USERS_API = `${API_BASE_URL}/api/guest-users`;

const STATUS_OPTIONS = ['active', 'past_due', 'cancelled', 'suspended'];

export default function SubscriptionManagement() {
  const [isAppAdmin, setIsAppAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState([]);
  const [subscriptionsByCompany, setSubscriptionsByCompany] = useState({});
  const [notification, setNotification] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editingSubscription, setEditingSubscription] = useState(null);
  const [editingCompanyId, setEditingCompanyId] = useState(null);
  const [form, setForm] = useState({
    PlanCode: '',
    SeatLimit: '',
    StartsAt: '',
    ExpiresAt: '',
    Status: 'active',
    ExternalSubscriptionId: '',
  });

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 6000);
  };

  const fetchAppAdmin = useCallback(async () => {
    try {
      const r = await fetch(`${GUEST_USERS_API}/is-app-admin`, { headers: await getAuthHeaders() });
      const d = await r.json();
      return d.isAppAdmin === true;
    } catch {
      return false;
    }
  }, []);

  const fetchCompanies = useCallback(async () => {
    try {
      const res = await fetch(`${API}/companies`, { headers: await getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to load companies');
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch (e) {
      showNotification(e.message);
      return [];
    }
  }, []);

  const fetchSubscription = useCallback(async (companyId) => {
    try {
      const res = await fetch(`${API}/companies/${companyId}/subscription`, { headers: await getAuthHeaders() });
      if (!res.ok) return null;
      const data = await res.json();
      return data.active || (data.subscriptions && data.subscriptions[0]) || null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const admin = await fetchAppAdmin();
      if (cancelled) return;
      setIsAppAdmin(admin);
      if (!admin) {
        setLoading(false);
        return;
      }
      const list = await fetchCompanies();
      if (cancelled) return;
      setCompanies(list);
      const limit = 50;
      const toFetch = list.slice(0, limit).map((c) => c.Id);
      const results = await Promise.all(toFetch.map((id) => fetchSubscription(id)));
      if (cancelled) return;
      const byId = {};
      toFetch.forEach((id, i) => { byId[id] = results[i]; });
      setSubscriptionsByCompany(byId);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [fetchAppAdmin, fetchCompanies, fetchSubscription]);

  const openCreate = (companyId) => {
    setEditingSubscription(null);
    setEditingCompanyId(companyId);
    setForm({
      PlanCode: '',
      SeatLimit: '',
      StartsAt: '',
      ExpiresAt: '',
      Status: 'active',
      ExternalSubscriptionId: '',
    });
    setShowModal(true);
  };

  const openEdit = (companyId, sub) => {
    setEditingSubscription(sub);
    setEditingCompanyId(companyId);
    setForm({
      PlanCode: sub.planCode || '',
      SeatLimit: sub.seatLimit == null ? '' : String(sub.seatLimit),
      StartsAt: sub.startsAt ? new Date(sub.startsAt).toISOString().slice(0, 10) : '',
      ExpiresAt: sub.expiresAt ? new Date(sub.expiresAt).toISOString().slice(0, 10) : '',
      Status: sub.status || 'active',
      ExternalSubscriptionId: sub.externalSubscriptionId || '',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const seatLimit = form.SeatLimit === '' || form.SeatLimit === 'Unlimited' ? null : parseInt(form.SeatLimit, 10);
    if (form.SeatLimit !== '' && form.SeatLimit !== 'Unlimited' && (isNaN(seatLimit) || seatLimit < 0)) {
      showNotification('Seat limit must be a non-negative number or Unlimited');
      return;
    }
    if (!form.PlanCode.trim()) {
      showNotification('Plan code is required');
      return;
    }
    const payload = {
      PlanCode: form.PlanCode.trim(),
      SeatLimit: seatLimit,
      StartsAt: form.StartsAt || new Date().toISOString().slice(0, 10),
      ExpiresAt: form.ExpiresAt || null,
      Status: form.Status,
      ExternalSubscriptionId: form.ExternalSubscriptionId.trim() || undefined,
    };
    if (!payload.ExpiresAt) delete payload.ExpiresAt;
    const headers = await getAuthHeaders();
    try {
      if (editingSubscription) {
        const res = await fetch(
          `${API}/companies/${editingCompanyId}/subscription/${editingSubscription.id}`,
          { method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
        );
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || 'Update failed');
        }
        showNotification('Subscription updated', 'success');
      } else {
        const res = await fetch(
          `${API}/companies/${editingCompanyId}/subscription`,
          { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
        );
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || 'Create failed');
        }
        showNotification('Subscription created', 'success');
      }
      setShowModal(false);
      const updated = await fetchSubscription(editingCompanyId);
      setSubscriptionsByCompany((prev) => ({ ...prev, [editingCompanyId]: updated }));
    } catch (err) {
      showNotification(err.message);
    }
  };

  if (!isAppAdmin) {
    return (
      <div className="subscription-management">
        <h2>Subscription</h2>
        <CompanySubscriptionView />
      </div>
    );
  }

  if (loading) return <div className="subscription-management-loading">Loading…</div>;

  const companyName = (id) => companies.find((c) => c.Id === id)?.CompanyName || `Company ${id}`;

  return (
    <div className="subscription-management">
      <h2>Subscription management</h2>
      {notification && (
        <div className={`subscription-notification ${notification.type}`}>{notification.message}</div>
      )}
      <div className="subscription-table-wrap">
        <table className="subscription-table">
          <thead>
            <tr>
              <th>Company</th>
              <th>Plan</th>
              <th>Seats</th>
              <th>Active Members</th>
              <th>Status</th>
              <th>Marketplace ID</th>
              <th>Expires</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {companies.slice(0, 50).map((c) => {
              const sub = subscriptionsByCompany[c.Id];
              return (
                <tr key={c.Id}>
                  <td>{c.CompanyName}</td>
                  <td>{sub ? sub.planCode : '—'}</td>
                  <td>{sub ? (sub.seatLimit == null ? 'Unlimited' : sub.seatLimit) : '—'}</td>
                  <td>{sub ? (sub.activeMemberCount != null ? sub.activeMemberCount : '—') : '—'}</td>
                  <td>{sub ? <span className={`status status-${sub.status}`}>{sub.status}</span> : '—'}</td>
                  <td style={{ fontSize: '11px', color: '#666', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {sub && sub.azureMarketplaceSubId ? sub.azureMarketplaceSubId : '—'}
                  </td>
                  <td>{sub && sub.expiresAt ? new Date(sub.expiresAt).toLocaleDateString() : '—'}</td>
                  <td>
                    <button type="button" className="btn-edit" onClick={() => openEdit(c.Id, sub)} disabled={!sub}>
                      Edit
                    </button>
                    <button type="button" className="btn-add" onClick={() => openCreate(c.Id)}>
                      {sub ? 'Add another' : 'Create'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="subscription-modal-overlay" onClick={() => setShowModal(false)}>
          <div className="subscription-modal" onClick={(e) => e.stopPropagation()}>
            <h3>{editingSubscription ? 'Edit subscription' : 'Create subscription'}</h3>
            <p className="modal-company">{companyName(editingCompanyId)}</p>
            <form onSubmit={handleSubmit}>
              <label>
                Plan code
                <input
                  value={form.PlanCode}
                  onChange={(e) => setForm((f) => ({ ...f, PlanCode: e.target.value }))}
                  required
                />
              </label>
              <label>
                Seat limit (number or leave empty for unlimited)
                <input
                  type="text"
                  value={form.SeatLimit}
                  onChange={(e) => setForm((f) => ({ ...f, SeatLimit: e.target.value }))}
                  placeholder="Unlimited"
                />
              </label>
              <label>
                Starts at
                <input
                  type="date"
                  value={form.StartsAt}
                  onChange={(e) => setForm((f) => ({ ...f, StartsAt: e.target.value }))}
                />
              </label>
              <label>
                Expires at (optional)
                <input
                  type="date"
                  value={form.ExpiresAt}
                  onChange={(e) => setForm((f) => ({ ...f, ExpiresAt: e.target.value }))}
                />
              </label>
              <label>
                Status
                <select
                  value={form.Status}
                  onChange={(e) => setForm((f) => ({ ...f, Status: e.target.value }))}
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                External subscription ID (optional)
                <input
                  value={form.ExternalSubscriptionId}
                  onChange={(e) => setForm((f) => ({ ...f, ExternalSubscriptionId: e.target.value }))}
                />
              </label>
              <div className="modal-actions">
                <button type="button" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit">{editingSubscription ? 'Update' : 'Create'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
