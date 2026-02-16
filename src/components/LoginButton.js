import React, { useState, useEffect } from 'react';
import { useMsal } from '@azure/msal-react';

/** Timeout after which we re-enable the button if MSAL appears stuck */
const IN_PROGRESS_TIMEOUT_MS = 8000;

/**
 * Renders sign-in/sign-out for Microsoft Entra ID (Azure AD).
 * Uses popup flow for reliability; falls back to redirect if popup is blocked.
 */
const LoginButton = () => {
    const { instance, accounts, inProgress } = useMsal();
    const [stuckOverride, setStuckOverride] = useState(false);

    // Re-enable button if inProgress is stuck (e.g. redirect callback never completes)
    useEffect(() => {
        if (inProgress && inProgress !== 'none') {
            const t = setTimeout(() => setStuckOverride(true), IN_PROGRESS_TIMEOUT_MS);
            return () => clearTimeout(t);
        }
        setStuckOverride(false);
    }, [inProgress]);

    const isDisabled = (inProgress && inProgress !== 'none') && !stuckOverride;

    const handleLogin = async () => {
        try {
            const keys = Object.keys(localStorage);
            keys.forEach((key) => {
                if (key.startsWith('msal.interaction')) {
                    localStorage.removeItem(key);
                }
            });
            await instance.loginRedirect({ scopes: ['User.Read'] });
        } catch (err) {
            console.warn('Login redirect failed:', err?.message);
        }
    };

    const handleLogout = async () => {
        try {
            await instance.logoutRedirect({
                postLogoutRedirectUri: '/',
            });
        } catch (err) {
            console.warn('Logout popup failed:', err?.message);
        }
    };

    return (
        <div className="login-container">
            {accounts.length > 0 ? (
                <div className="user-info">
                    <div className="user-details">
                        <span className="user-name">
                            {accounts[0].name || accounts[0].username}
                        </span>
                        <span className="user-email">
                            {accounts[0].username}
                        </span>
                    </div>
                    <button
                        className="logout-btn"
                        onClick={handleLogout}
                        disabled={isDisabled}
                        type="button"
                    >
                        Sign Out
                    </button>
                </div>
            ) : (
                <button
                    className="login-btn"
                    onClick={handleLogin}
                    disabled={isDisabled}
                    type="button"
                >
                    Sign In with Microsoft
                </button>
            )}
        </div>
    );
};

export default LoginButton;
