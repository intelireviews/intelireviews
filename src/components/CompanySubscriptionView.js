import React, { useState, useEffect } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';

const API = `${API_BASE_URL}/api`;

export default function CompanySubscriptionView() {
  const [company, setCompany] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const headers = await getAuthHeaders();
        const meRes = await fetch(`${API}/me/company`, { headers });
        if (!meRes.ok) {
          const d = await meRes.json().catch(() => ({}));
          throw new Error(d.error || 'Failed to load your company');
        }
        const me = await meRes.json();
        if (cancelled) return;
        if (!me.companyId) {
          setCompany(null);
          setSubscription(null);
          return;
        }
        setCompany({ companyId: me.companyId, companyName: me.companyName });
        const subRes = await fetch(`${API}/companies/${me.companyId}/subscription`, { headers });
        if (!subRes.ok) {
          if (subRes.status === 403) setError('You do not have permission to view this subscription.');
          else throw new Error('Failed to load subscription');
          return;
        }
        const subData = await subRes.json();
        setSubscription(subData.active || (subData.subscriptions && subData.subscriptions[0]) || null);
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (loading) return <div className="subscription-view-loading">Loading subscription…</div>;
  if (error) return <div className="subscription-view-error">{error}</div>;
  if (!company) return <div className="subscription-view-empty">No company associated with your account.</div>;

  const sub = subscription;
  return (
    <div className="company-subscription-view">
      <h3>Your company subscription</h3>
      <p className="company-name">{company.companyName}</p>
      {!sub ? (
        <p className="no-subscription">No active subscription on file. Contact your administrator or support.</p>
      ) : (
        <div className="subscription-card">
          <div className="subscription-row"><span className="label">Plan</span><span>{sub.planCode}</span></div>
          <div className="subscription-row">
            <span className="label">Seats</span>
            <span>{sub.seatLimit == null ? 'Unlimited' : sub.seatLimit}</span>
          </div>
          <div className="subscription-row">
            <span className="label">Status</span>
            <span className={`status status-${sub.status}`}>{sub.status}</span>
          </div>
          {sub.expiresAt && (
            <div className="subscription-row">
              <span className="label">Renewal / Expiry</span>
              <span>{new Date(sub.expiresAt).toLocaleDateString()}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
