import React from 'react';
import LoginButton from './LoginButton';

/**
 * Shown when login-time enforcement denies access (no active company subscription).
 * Includes link to Azure Marketplace for purchase.
 */
function SubscriptionBlockScreen({ reason }) {
  const marketplaceUrl = 'https://azuremarketplace.microsoft.com';

  return (
    <div className="login-screen" style={{ padding: 24 }}>
      <div className="login-card" style={{ maxWidth: 480 }}>
        <h1 className="login-title" style={{ marginBottom: 12 }}>Subscription Required</h1>
        <p className="login-subtitle" style={{ marginBottom: 24 }}>
          {reason || 'Your company does not have an active subscription. Please purchase from Azure Marketplace or contact your administrator.'}
        </p>
        <p style={{ fontSize: 14, color: '#666', marginBottom: 24 }}>
          If you believe this is an error, contact support or your company administrator.
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <a
            href={marketplaceUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-block', backgroundColor: '#1976d2', color: '#fff',
              padding: '10px 24px', borderRadius: '4px', textDecoration: 'none',
              fontSize: '14px', fontWeight: 500, border: '1px solid #1976d2',
            }}
          >
            Purchase on Azure Marketplace
          </a>
          <LoginButton />
        </div>
      </div>
    </div>
  );
}

export default SubscriptionBlockScreen;
