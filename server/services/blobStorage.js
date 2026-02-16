const { BlobServiceClient, StorageSharedKeyCredential, generateBlobSASQueryParameters, BlobSASPermissions } = require('@azure/storage-blob');
const azureConfig = require('../config/azure-blob');

let blobServiceClient = null;
let containerClient = null;
let sharedKeyCredential = null;

/**
 * Initialize the Azure Blob Storage client
 */
async function initializeBlobStorage() {
  try {
    console.log('[BlobStorage] Initializing with config:', {
      accountName: azureConfig.accountName,
      containerName: azureConfig.containerName,
      useConnectionString: azureConfig.useConnectionString
    });

    // Store credentials for SAS token generation
    sharedKeyCredential = new StorageSharedKeyCredential(
      azureConfig.accountName,
      azureConfig.accountKey
    );
    
    if (azureConfig.useConnectionString) {
      // Use connection string
      blobServiceClient = BlobServiceClient.fromConnectionString(azureConfig.connectionString);
    } else {
      // Use account name and key
      blobServiceClient = new BlobServiceClient(
        `https://${azureConfig.accountName}.blob.core.windows.net`,
        sharedKeyCredential
      );
    }

    // Get or create the container
    containerClient = blobServiceClient.getContainerClient(azureConfig.containerName);
    console.log('[BlobStorage] Container client for:', azureConfig.containerName);
    
    // Create container if it doesn't exist (private by default)
    const exists = await containerClient.exists();
    console.log('[BlobStorage] Container exists:', exists);
    if (!exists) {
      await containerClient.create();
      console.log(`[BlobStorage] Created private blob container: ${azureConfig.containerName}`);
    }

    console.log('[BlobStorage] Azure Blob Storage initialized successfully');
    return true;
  } catch (error) {
    console.error('[BlobStorage] Failed to initialize Azure Blob Storage:', error.message);
    return false;
  }
}

/**
 * Upload a file to blob storage with folder organization
 * @param {Buffer} fileBuffer - The file content as a buffer
 * @param {string} fileName - Original file name
 * @param {string} contentType - MIME type of the file
 * @param {string} folderPath - Optional folder path (e.g., "projects/1/rfis")
 * @param {boolean} skipTimestamp - If true, don't add timestamp prefix to filename
 * @returns {Promise<{success: boolean, url?: string, error?: string}>}
 */
async function uploadFile(fileBuffer, fileName, contentType, folderPath = '', skipTimestamp = false) {
  try {
    console.log('[BlobStorage] uploadFile called with:', { fileName, contentType, folderPath, skipTimestamp });
    
    if (!containerClient) {
      console.log('[BlobStorage] No containerClient, initializing...');
      const initResult = await initializeBlobStorage();
      if (!initResult) {
        throw new Error('Failed to initialize blob storage');
      }
    }

    // Generate blob name - with or without timestamp prefix
    const sanitizedFileName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
    let blobName;
    if (skipTimestamp) {
      blobName = sanitizedFileName;
    } else {
      const timestamp = Date.now();
      blobName = `${timestamp}-${sanitizedFileName}`;
    }
    
    // Build full blob path: folder/filename
    if (folderPath) {
      // Ensure no leading/trailing slashes and clean path
      const cleanPath = folderPath.replace(/^\/+|\/+$/g, '');
      blobName = `${cleanPath}/${blobName}`;
    }

    console.log('[BlobStorage] Uploading to blob:', blobName);
    console.log('[BlobStorage] Container:', containerClient.containerName);

    // Get a block blob client
    const blockBlobClient = containerClient.getBlockBlobClient(blobName);

    // Upload the file
    await blockBlobClient.upload(fileBuffer, fileBuffer.length, {
      blobHTTPHeaders: {
        blobContentType: contentType
      }
    });

    // Return the URL
    const url = blockBlobClient.url;
    console.log(`[BlobStorage] File uploaded successfully: ${url}`);

    return {
      success: true,
      url: url,
      blobName: blobName
    };
  } catch (error) {
    console.error('Failed to upload file to blob storage:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Delete a file from blob storage
 * @param {string} blobUrl - The full URL of the blob to delete
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function deleteFile(blobUrl) {
  try {
    if (!containerClient) {
      await initializeBlobStorage();
    }

    // Extract full blob path from URL (everything after container name)
    // URL format: https://account.blob.core.windows.net/container/path/to/file.pdf
    const url = new URL(blobUrl.split('?')[0]); // Remove query params
    const pathParts = url.pathname.split('/');
    // pathParts[0] is empty, pathParts[1] is container name, rest is blob path
    const blobName = pathParts.slice(2).join('/');

    console.log('[BlobStorage] Deleting blob:', blobName);
    const blockBlobClient = containerClient.getBlockBlobClient(blobName);
    await blockBlobClient.delete();

    console.log(`[BlobStorage] File deleted successfully: ${blobName}`);
    return { success: true };
  } catch (error) {
    console.error('[BlobStorage] Failed to delete file from blob storage:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Generate a SAS URL for secure, time-limited access to a blob
 * @param {string} blobUrl - The base blob URL or blob name
 * @param {number} expiryMinutes - How long the SAS token is valid (default 60 minutes)
 * @returns {string} - The blob URL with SAS token appended
 */
function generateSasUrl(blobUrl, expiryMinutes = 60) {
  try {
    if (!sharedKeyCredential) {
      // Initialize if not done yet
      sharedKeyCredential = new StorageSharedKeyCredential(
        azureConfig.accountName,
        azureConfig.accountKey
      );
    }

    // Extract full blob path from URL if full URL provided
    // URL format: https://account.blob.core.windows.net/container/path/to/file.pdf
    let blobName = blobUrl;
    if (blobUrl.includes('blob.core.windows.net')) {
      const url = new URL(blobUrl.split('?')[0]); // Remove query params
      const pathParts = url.pathname.split('/');
      // pathParts[0] is empty, pathParts[1] is container name, rest is blob path
      blobName = pathParts.slice(2).join('/');
    }
    console.log('[BlobStorage] Generating SAS URL for blob:', blobName);

    // Set SAS token expiry
    const startsOn = new Date();
    const expiresOn = new Date(startsOn.getTime() + expiryMinutes * 60 * 1000);

    // Generate SAS token
    const sasToken = generateBlobSASQueryParameters({
      containerName: azureConfig.containerName,
      blobName: blobName,
      permissions: BlobSASPermissions.parse('r'), // Read-only
      startsOn: startsOn,
      expiresOn: expiresOn,
    }, sharedKeyCredential).toString();

    // Construct full URL with SAS token
    const baseUrl = `https://${azureConfig.accountName}.blob.core.windows.net/${azureConfig.containerName}/${blobName}`;
    return `${baseUrl}?${sasToken}`;
  } catch (error) {
    console.error('Failed to generate SAS URL:', error.message);
    return null;
  }
}

/**
 * Check if blob storage is configured and working
 */
async function checkConnection() {
  try {
    if (!blobServiceClient) {
      await initializeBlobStorage();
    }
    
    // Try to list containers as a connection test
    const iter = blobServiceClient.listContainers();
    await iter.next();
    
    return { connected: true };
  } catch (error) {
    return { 
      connected: false, 
      error: error.message 
    };
  }
}

/**
 * Download a file from blob storage as a Buffer
 * @param {string} blobUrl - The full URL or blob name
 * @returns {Promise<Buffer>}
 */
async function downloadFileBuffer(blobUrl) {
  if (!containerClient) {
    await initializeBlobStorage();
  }
  // Extract full blob path from URL if full URL provided
  // URL format: https://account.blob.core.windows.net/container/path/to/file.pdf
  let blobName = blobUrl;
  if (blobUrl.includes('blob.core.windows.net')) {
    const url = new URL(blobUrl.split('?')[0]); // Remove query params
    const pathParts = url.pathname.split('/');
    // pathParts[0] is empty, pathParts[1] is container name, rest is blob path
    blobName = pathParts.slice(2).join('/');
  }
  console.log('[BlobStorage] Downloading blob:', blobName);
  const blockBlobClient = containerClient.getBlockBlobClient(blobName);
  const downloadResponse = await blockBlobClient.download(0);
  // Collect stream into buffer
  const chunks = [];
  for await (const chunk of downloadResponse.readableStreamBody) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

module.exports = {
  initializeBlobStorage,
  uploadFile,
  deleteFile,
  generateSasUrl,
  checkConnection,
  downloadFileBuffer
};
