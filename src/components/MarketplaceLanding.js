import React, { useState, useEffect } from 'react';
import API_BASE_URL from '../config/api';

const MARKETPLACE_API = `${API_BASE_URL}/marketplace`;

export default function MarketplaceLanding() {
  const [step, setStep] = useState('loading');
  const [resolved, setResolved] = useState(null);
  const [notification, setNotification] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ companyName: '', companyCode: '' });

  const showNotification = (message, type = 'error') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 8000);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (!token) {
      setStep('error');
      showNotification('No marketplace token found. Please purchase from Azure Marketplace first.');
      return;
    }
    (async () => {
      try {
        const res = await fetch(`${MARKETPLACE_API}/signup?token=${encodeURIComponent(token)}`);
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `HTTP ${res.status}`);
        }
        const data = await res.json();
        setResolved(data);
        setStep('form');
      } catch (err) {
        showNotification(err.message);
        setStep('error');
      }
    })();
  }, []);

  const handleActivate = async (e) => {
    e.preventDefault();
    if (!form.companyName.trim()) {
      showNotification('Company name is required');
      return;
    }
    setSubmitting(true);
    try {
      const body = {
        subscriptionId: resolved.subscriptionId,
        planId: resolved.planId,
        quantity: resolved.quantity,
        offerId: resolved.offerId,
        companyName: form.companyName.trim(),
        companyCode: form.companyCode.trim() || null,
        beneficiaryTenantId: resolved.beneficiary?.tenantId || null,
        purchaserTenantId: resolved.purchaser?.tenantId || null,
        purchaserOid: resolved.purchaser?.objectId || null,
        purchaserEmail: resolved.purchaser?.emailId || null,
      };
      const res = await fetch(`${MARKETPLACE_API}/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }
      setStep('success');
    } catch (err) {
      showNotification(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: '#f8f9fa', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    }}>
      <div style={{
        background: '#fff', borderRadius: '8px', boxShadow: '0 2px 12px rgba(0,0,0,0.10)',
        padding: '40px', maxWidth: '520px', width: '100%',
      }}>
        <h2 style={{ margin: '0 0 8px', color: '#1976d2', fontSize: '22px', fontWeight: 600 }}>
          InteliPlanning
        </h2>
        <p style={{ margin: '0 0 24px', color: '#666', fontSize: '14px' }}>
          Azure Marketplace Subscription Setup
        </p>

        {notification && (
          <div className={`notification-banner ${notification.type}`} style={{ marginBottom: '16px' }}>
            <span>{notification.message}</span>
            <button className="close-btn" onClick={() => setNotification(null)}>&times;</button>
          </div>
        )}

        {step === 'loading' && (
          <div style={{ textAlign: 'center', padding: '32px 0', color: '#666' }}>
            Resolving your subscription...
          </div>
        )}

        {step === 'error' && (
          <div style={{ textAlign: 'center', padding: '32px 0' }}>
            <p style={{ color: '#d32f2f', marginBottom: '16px' }}>
              Unable to complete setup. Please try again from Azure Marketplace.
            </p>
            <a
              href="https://portal.azure.com"
              style={{
                display: 'inline-block', backgroundColor: '#1976d2', color: '#fff',
                padding: '10px 24px', borderRadius: '4px', textDecoration: 'none',
                fontSize: '14px', fontWeight: 500,
              }}
            >
              Go to Azure Portal
            </a>
          </div>
        )}

        {step === 'form' && resolved && (
          <>
            <div style={{
              background: '#f8f9fa', borderRadius: '6px', padding: '16px',
              marginBottom: '24px', border: '1px solid #e9ecef',
            }}>
              <div style={{ fontSize: '13px', color: '#666', marginBottom: '4px' }}>Plan</div>
              <div style={{ fontSize: '15px', fontWeight: 500, marginBottom: '12px' }}>
                {resolved.planId}
                {resolved.quantity && <span style={{ color: '#666', fontWeight: 400 }}> &mdash; {resolved.quantity} seats</span>}
              </div>
              <div style={{ fontSize: '13px', color: '#666', marginBottom: '4px' }}>Subscription</div>
              <div style={{ fontSize: '13px', color: '#333', wordBreak: 'break-all' }}>
                {resolved.subscriptionId}
              </div>
            </div>

            <form onSubmit={handleActivate}>
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#333', marginBottom: '4px' }}>
                  Company Name *
                </label>
                <input
                  type="text" required
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  style={{
                    width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0',
                    borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box',
                  }}
                  placeholder="Enter your company name"
                />
              </div>
              <div style={{ marginBottom: '24px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#333', marginBottom: '4px' }}>
                  Company Code
                </label>
                <input
                  type="text"
                  value={form.companyCode}
                  onChange={(e) => setForm({ ...form, companyCode: e.target.value })}
                  maxLength={20}
                  style={{
                    width: '100%', padding: '8px 12px', border: '1px solid #e0e0e0',
                    borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box',
                  }}
                  placeholder="Short code (optional)"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  width: '100%', backgroundColor: '#1976d2', color: '#fff',
                  border: '1px solid #1976d2', borderRadius: '4px',
                  padding: '10px 24px', fontSize: '14px', fontWeight: 500,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  opacity: submitting ? 0.7 : 1,
                }}
              >
                {submitting ? 'Activating...' : 'Activate Subscription'}
              </button>
            </form>
          </>
        )}

        {step === 'success' && (
          <div style={{ textAlign: 'center', padding: '24px 0' }}>
            <div style={{
              width: '48px', height: '48px', borderRadius: '50%', backgroundColor: '#e8f5e9',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              marginBottom: '16px',
            }}>
              <span style={{ color: '#2e7d32', fontSize: '24px' }}>&#10003;</span>
            </div>
            <h3 style={{ margin: '0 0 8px', color: '#2e7d32' }}>Subscription Activated</h3>
            <p style={{ color: '#666', fontSize: '14px', marginBottom: '24px' }}>
              Your company has been set up. Sign in to start using InteliPlanning.
            </p>
            <a
              href="/"
              style={{
                display: 'inline-block', backgroundColor: '#1976d2', color: '#fff',
                padding: '10px 24px', borderRadius: '4px', textDecoration: 'none',
                fontSize: '14px', fontWeight: 500,
              }}
            >
              Go to InteliPlanning
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
