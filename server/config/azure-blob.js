// Azure Blob Storage Configuration
// In production, authentication is handled by Managed Identity (no keys needed).
// For local dev, DefaultAzureCredential uses Azure CLI credentials (az login).
// Set USE_STORAGE_KEY=true in .env to fall back to account key auth.

const config = {
  accountName: process.env.AZURE_STORAGE_ACCOUNT_NAME || '',
  containerName: process.env.AZURE_STORAGE_CONTAINER_NAME || 'inteliplanning',

  // Only needed when USE_STORAGE_KEY=true (local dev fallback)
  accountKey: process.env.AZURE_STORAGE_ACCOUNT_KEY || '',
};

module.exports = config;
