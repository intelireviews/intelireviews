import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useMsal } from '@azure/msal-react';
import API_BASE_URL from '../config/api';
import { getAuthHeaders } from '../utils/auth';
import UserSettings from './UserSettings';

const IN_PROGRESS_TIMEOUT_MS = 8000;

const LoginButton = () => {
    const { instance, accounts, inProgress } = useMsal();
    const [stuckOverride, setStuckOverride] = useState(false);
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [photo, setPhoto] = useState(null);
    const dropdownRef = useRef(null);

    useEffect(() => {
        if (inProgress && inProgress !== 'none') {
            const t = setTimeout(() => setStuckOverride(true), IN_PROGRESS_TIMEOUT_MS);
            return () => clearTimeout(t);
        }
        setStuckOverride(false);
    }, [inProgress]);

    const fetchPhoto = useCallback(async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/members/me/photo`, {
                headers: await getAuthHeaders(),
            });
            if (res.ok) {
                const data = await res.json();
                if (data.photo) setPhoto(data.photo);
            }
        } catch (_) {}
    }, []);

    useEffect(() => {
        if (accounts.length > 0) fetchPhoto();
    }, [accounts, fetchPhoto]);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                setDropdownOpen(false);
            }
        };
        if (dropdownOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            return () => document.removeEventListener('mousedown', handleClickOutside);
        }
    }, [dropdownOpen]);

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
            await instance.logoutRedirect({ postLogoutRedirectUri: '/' });
        } catch (err) {
            console.warn('Logout failed:', err?.message);
        }
    };

    if (accounts.length === 0) {
        return (
            <div className="login-container">
                <button
                    className="login-btn"
                    onClick={handleLogin}
                    disabled={isDisabled}
                    type="button"
                >
                    Sign In with Microsoft
                </button>
            </div>
        );
    }

    const account = accounts[0];
    const displayName = account.name || account.username;
    const email = account.username;
    const initials = (displayName || '')
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2) || '?';

    return (
        <div className="login-container" ref={dropdownRef}>
            <button
                className="user-profile-trigger"
                onClick={() => setDropdownOpen(!dropdownOpen)}
                type="button"
            >
                <div className="user-details">
                    <span className="user-name">{displayName}</span>
                    <span className="user-email">{email}</span>
                </div>
                <div className="user-avatar">
                    {photo ? (
                        <img src={photo} alt={displayName} />
                    ) : (
                        <span>{initials}</span>
                    )}
                </div>
            </button>

            {dropdownOpen && (
                <div className="user-dropdown">
                    <div className="user-dropdown-header">
                        <div className="user-dropdown-avatar">
                            {photo ? (
                                <img src={photo} alt={displayName} />
                            ) : (
                                <span>{initials}</span>
                            )}
                        </div>
                        <div className="user-dropdown-info">
                            <span className="user-dropdown-name">{displayName}</span>
                            <span className="user-dropdown-email">{email}</span>
                        </div>
                    </div>
                    <div className="user-dropdown-divider" />
                    <button
                        className="user-dropdown-item"
                        onClick={() => { setDropdownOpen(false); setSettingsOpen(true); }}
                        type="button"
                    >
                        <span className="e-icons e-settings user-dropdown-icon"></span>
                        Settings
                    </button>
                    <div className="user-dropdown-divider" />
                    <button
                        className="user-dropdown-item user-dropdown-signout"
                        onClick={handleLogout}
                        disabled={isDisabled}
                        type="button"
                    >
                        <span className="e-icons e-export user-dropdown-icon"></span>
                        Sign Out
                    </button>
                </div>
            )}

            {settingsOpen && (
                <UserSettings onClose={() => setSettingsOpen(false)} photo={photo} />
            )}
        </div>
    );
};

export default LoginButton;
