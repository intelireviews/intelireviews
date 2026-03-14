# Azure Active Directory Authentication Setup

This application now includes Azure Active Directory authentication using Microsoft Authentication Library (MSAL) for React.

## Prerequisites

1. An Azure Active Directory tenant
2. An Azure AD app registration

## Setup Instructions

### 1. Create Azure AD App Registration

1. Go to the [Azure Portal](https://portal.azure.com/)
2. Navigate to **Microsoft Entra ID** (formerly Azure Active Directory)
3. Select **App registrations**
4. Click **New registration**
5. Fill in the details:
   - **Name**: Your application name (e.g., "Inteli Management System")
   - **Supported account types**: Choose based on your needs
   - **Redirect URI**: 
     - Platform: Single-page application (SPA)
     - URI: `http://localhost:3000` (for development)
6. Click **Register**

### 2. Configure Authentication

1. In your app registration, go to **Authentication**
2. Under **Single-page application**, add these redirect URIs:
   - `http://localhost:3000` (development)
   - `https://yourdomain.com` (production)
3. Under **Implicit grant and hybrid flows**, ensure these are checked:
   - ✅ Access tokens
   - ✅ ID tokens
4. Click **Save**

### 3. Configure Environment Variables

Create a `.env` file in your project root with the following variables:

```env
# Application (client) ID from your Azure AD app registration
REACT_APP_CLIENT_ID=your-client-id-here

# Directory (tenant) ID from your Azure AD app registration
# Use 'common' for multi-tenant applications or your specific tenant ID
REACT_APP_AUTHORITY=https://login.microsoftonline.com/your-tenant-id-here

# Redirect URI - should match what's configured in your Azure AD app registration
REACT_APP_REDIRECT_URI=http://localhost:3000

# Post logout redirect URI - where users go after signing out
REACT_APP_POST_LOGOUT_REDIRECT_URI=http://localhost:3000
```

### 4. Get Your Configuration Values

From your Azure AD app registration:

1. **Client ID**: Found on the **Overview** page as "Application (client) ID"
2. **Tenant ID**: Found on the **Overview** page as "Directory (tenant) ID"
3. **Authority**: Use `https://login.microsoftonline.com/{tenant-id}` or `https://login.microsoftonline.com/common` for multi-tenant

### 5. Test the Authentication

1. Start your development server: `npm start`
2. Click the "Sign In with Microsoft" button in the top right corner
3. Complete the Microsoft authentication flow
4. You should see your user information displayed after successful login

## Features Implemented

- ✅ Azure AD authentication using MSAL React
- ✅ Login/logout functionality
- ✅ User information display
- ✅ Responsive design for mobile devices
- ✅ Secure token handling
- ✅ Redirect-based authentication flow

## Security Notes

- Never commit your `.env` file to version control
- Use HTTPS in production
- Regularly rotate your application secrets
- Configure appropriate API permissions in Azure AD

### 6. Graph API Permissions (for user photos in Documents grid)

The server uses **client credentials flow** to call Microsoft Graph. To show Azure AD profile photos in the Documents Resource column (not just the signed-in user in the header), add:

1. In [Microsoft Entra admin center](https://entra.microsoft.com) → **App registrations** → select your app
2. Go to **API permissions** → **Add a permission**
3. Select **Microsoft Graph** → **Application permissions** (not Delegated)
4. Search for and select **User.Read.All**
5. Click **Add permissions**
6. Click **Grant admin consent for [your org]** → **Yes**

After admin consent, `/api/members/:id/photo` will return Azure AD photos for any project member. No code changes or restart needed—permissions take effect immediately.

## Troubleshooting

### Common Issues

1. **"AADSTS50011: The reply URL specified in the request does not match the reply URLs configured for the application"**
   - Ensure your redirect URI in `.env` matches exactly what's configured in Azure AD

2. **"AADSTS65001: The user or administrator has not consented to use the application"**
   - Grant admin consent for your application in Azure AD

3. **Login button not working**
   - Check browser console for errors
   - Verify your environment variables are set correctly

### Getting Help

- [MSAL.js Documentation](https://github.com/AzureAD/microsoft-authentication-library-for-js)
- [Azure AD B2C Documentation](https://docs.microsoft.com/en-us/azure/active-directory-b2c/)
- [Microsoft Graph API Documentation](https://docs.microsoft.com/en-us/graph/)
