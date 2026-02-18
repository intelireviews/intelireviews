import React, { useState, useEffect } from 'react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import SubscriptionBlockScreen from './SubscriptionBlockScreen';

const SUBSCRIPTION_STATUS_TIMEOUT_MS = 15000;

/**
 * When ENFORCE_SUBSCRIPTION_AT_LOGIN is true, the backend may return allowed: false.
 * This gate fetches /api/auth/subscription-status and shows SubscriptionBlockScreen if not allowed.
 * Uses 15s timeout to avoid hanging on slow backend; on timeout/error, fails open (allows access).
 */
function SubscriptionGate({ children }) {
  const [status, setStatus] = useState({ loading: true, allowed: true, reason: null });

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), SUBSCRIPTION_STATUS_TIMEOUT_MS);
    (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/auth/subscription-status`, {
          headers: await getAuthHeaders(),
          signal: controller.signal,
        });
        const data = await res.json();
        if (cancelled) return;
        setStatus({ loading: false, allowed: data.allowed !== false, reason: data.reason || null });
      } catch (_) {
        if (!cancelled) setStatus({ loading: false, allowed: true, reason: null });
      } finally {
        clearTimeout(timeoutId);
      }
    })();
    return () => { cancelled = true; controller.abort(); clearTimeout(timeoutId); };
  }, []);

  if (status.loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <p style={{ fontSize: 16, color: '#666' }}>Loading...</p>
      </div>
    );
  }
  if (!status.allowed) {
    return <SubscriptionBlockScreen reason={status.reason} />;
  }
  return children;
}

export default SubscriptionGate;
