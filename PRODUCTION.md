# Production Deployment Checklist

## Azure AD App Registration

For Microsoft sign-in to work in production, add these **Redirect URIs** (SPA) in Azure Portal:

1. Go to [Azure Portal](https://portal.azure.com) → Azure Active Directory → App registrations → Your app
2. **Authentication** → Add the following under **Single-page application**:
   - `https://inteliplanning.azurewebsites.net`
   - `https://inteliplanning.com` (when custom domain is active)
   - `https://www.inteliplanning.com` (if used)

3. Save changes.

## Security (Already Configured)

- **HTTPS**: Azure App Service serves over HTTPS by default
- **Helmet**: Security headers (CSP, X-Frame-Options, etc.)
- **Rate limiting**: 1000 requests per 15 minutes
- **CORS**: Only allowed origins (App Service, custom domain, localhost)

## Environment

- `.env.production` sets `REACT_APP_REDIRECT_URI` for the production build
- Build uses these values: `npm run build` (NODE_ENV=production)
