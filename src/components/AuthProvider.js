import React from 'react';
import { MsalProvider } from '@azure/msal-react';
import { getMsalInstance } from '../utils/auth';

const msalInstance = getMsalInstance();

/**
 * This file is used to provide the MSAL instance to all other components.
 * We recommend wrapping all components that use MSAL with the MsalProvider component.
 */
const AuthProvider = ({ children }) => {
    return (
        <MsalProvider instance={msalInstance}>
            {children}
        </MsalProvider>
    );
};

export default AuthProvider;
