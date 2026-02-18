/**
 * Configuration object to be passed to MSAL instance on creation.
 * Matches the official Microsoft MSAL React sample:
 * https://github.com/AzureAD/microsoft-authentication-library-for-js/blob/dev/samples/msal-react-samples/typescript-sample/src/authConfig.ts
 */
export const msalConfig = {
    auth: {
        clientId: process.env.REACT_APP_CLIENT_ID || 'your-client-id-here',
        authority: process.env.REACT_APP_AUTHORITY || 'https://login.microsoftonline.com/your-tenant-id-here',
        redirectUri: process.env.REACT_APP_REDIRECT_URI || '/',
        postLogoutRedirectUri: process.env.REACT_APP_POST_LOGOUT_REDIRECT_URI || '/',
        navigateToLoginRequestUrl: false,
    },
    cache: {
        cacheLocation: 'localStorage',
        storeAuthStateInCookie: false,
    },
    system: {
        allowPlatformBroker: false,
    },
};

/**
 * Scopes you add here will be prompted for user consent during sign-in.
 * By default, MSAL.js will add OIDC scopes (openid, profile, email) to any login request.
 */
export const loginRequest = {
    scopes: ['User.Read'],
};

/**
 * Scopes for acquiring an access token for our own backend API.
 * The audience of the resulting token will match AZURE_AD_CLIENT_ID,
 * which is what the backend auth middleware validates.
 */
export const apiTokenRequest = {
    scopes: [`api://${process.env.REACT_APP_CLIENT_ID || 'your-client-id-here'}/access_as_user`],
};
