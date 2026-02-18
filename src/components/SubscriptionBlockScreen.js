import React from 'react';
import LoginButton from './LoginButton';

/**
 * Shown when login-time enforcement denies access (no active company subscription).
 */
function SubscriptionBlockScreen({ reason }) {
  return (
    <div className="login-screen" style={{ padding: 24 }}>
      <div className="login-card" style={{ maxWidth: 480 }}>
        <h1 className="login-title" style={{ marginBottom: 12 }}>Subscription required</h1>
        <p className="login-subtitle" style={{ marginBottom: 24 }}>
          {reason || 'Your company does not have an active subscription. Please contact your administrator or billing to continue.'}
        </p>
        <p style={{ fontSize: 14, color: '#666', marginBottom: 24 }}>
          If you believe this is an error, contact support or your company administrator.
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <LoginButton />
        </div>
      </div>
    </div>
  );
}

export default SubscriptionBlockScreen;
