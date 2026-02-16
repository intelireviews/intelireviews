import React from 'react';
import { useMsal } from '@azure/msal-react';
import { loginRequest } from '../authConfig';

/**
 * Renders information about the signed-in user or a button to retrieve data from Microsoft Graph
 */
const LoginButton = () => {
    const { instance, accounts, inProgress } = useMsal();

    const handleLogin = (loginType) => {
        if (loginType === 'popup') {
            instance.loginPopup(loginRequest).catch(() => {
                // Error handled silently
            });
        } else if (loginType === 'redirect') {
            instance.loginRedirect(loginRequest).catch(() => {
                // Error handled silently
            });
        }
    };

    const handleLogout = (logoutType) => {
        if (logoutType === 'popup') {
            instance.logoutPopup({
                postLogoutRedirectUri: '/',
                mainWindowRedirectUri: '/',
            });
        } else if (logoutType === 'redirect') {
            instance.logoutRedirect({
                postLogoutRedirectUri: '/',
            });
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
                        onClick={() => handleLogout('redirect')}
                        disabled={inProgress}
                    >
                        Sign Out
                    </button>
                </div>
            ) : (
                <button
                    className="login-btn"
                    onClick={() => handleLogin('redirect')}
                    disabled={inProgress}
                >
                    Sign In with Microsoft
                </button>
            )}
        </div>
    );
};

export default LoginButton;
