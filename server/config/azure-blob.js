// Azure Blob Storage Configuration
// Uses environment variables for security - never commit secrets to version control!

const config = {
  // Azure Storage Account Name (from environment variable or default)
  accountName: process.env.AZURE_STORAGE_ACCOUNT_NAME || '',
  
  // Azure Storage Account Key (from environment variable)
  accountKey: process.env.AZURE_STORAGE_ACCOUNT_KEY || '',
  
  // Main container for all project documents (organized by folder structure)
  containerName: process.env.AZURE_STORAGE_CONTAINER_NAME || 'inteliplanning',
  
  // Connection string (alternative - from environment variable)
  connectionString: process.env.AZURE_STORAGE_CONNECTION_STRING || '',
  
  // Set to true to use connection string instead of account name + key
  useConnectionString: false
};

console.log('[azure-blob.js] Config loaded:', {
  accountName: config.accountName,
  containerName: config.containerName,
  hasKey: !!config.accountKey
});

module.exports = config;
