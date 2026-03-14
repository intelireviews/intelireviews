const { BlobServiceClient, StorageSharedKeyCredential, generateBlobSASQueryParameters, BlobSASPermissions } = require('@azure/storage-blob');
const { DefaultAzureCredential } = require('@azure/identity');
const azureConfig = require('../config/azure-blob');

let blobServiceClient = null;
let containerClient = null;

// Use Managed Identity / Azure CLI unless explicitly opting into storage key auth
const useStorageKey = process.env.USE_STORAGE_KEY === 'true';

// Cache for User Delegation Key (avoids calling getUserDelegationKey on every SAS request)
let cachedDelegationKey = null;
let delegationKeyExpiry = null;
const DELEGATION_KEY_CACHE_MS = 60 * 60 * 1000; // 1 hour
// Buffer for clock skew between server and Azure (minutes). Avoids "Signature not valid in the specified time frame".
const CLOCK_SKEW_BUFFER_MINUTES = 15;

/**
 * Extract the blob name (path within the container) from a full blob URL.
 * URL format: https://account.blob.core.windows.net/container/path/to/file.pdf
 */
function extractBlobName(blobUrl) {
  if (blobUrl.includes('blob.core.windows.net')) {
    const url = new URL(blobUrl.split('?')[0]);
    const pathParts = url.pathname.split('/');
    return pathParts.slice(2).join('/');
  }
  return blobUrl;
}

/**
 * Initialize the Azure Blob Storage client.
 * Uses DefaultAzureCredential (Managed Identity in Azure, Azure CLI locally)
 * unless USE_STORAGE_KEY=true, in which case it falls back to account key.
 */
async function initializeBlobStorage() {
  try {
    if (useStorageKey) {
      const sharedKeyCredential = new StorageSharedKeyCredential(
        azureConfig.accountName,
        azureConfig.accountKey
      );
      blobServiceClient = new BlobServiceClient(
        `https://${azureConfig.accountName}.blob.core.windows.net`,
        sharedKeyCredential
      );
      console.log('[BlobStorage] Initialized with account key');
    } else {
      const credential = new DefaultAzureCredential();
      blobServiceClient = new BlobServiceClient(
        `https://${azureConfig.accountName}.blob.core.windows.net`,
        credential
      );
      console.log('[BlobStorage] Initialized with DefaultAzureCredential');
    }

    containerClient = blobServiceClient.getContainerClient(azureConfig.containerName);

    const exists = await containerClient.exists();
    if (!exists) {
      await containerClient.create();
      console.log('[BlobStorage] Created private blob container:', azureConfig.containerName);
    }

    console.log('[BlobStorage] Azure Blob Storage initialized successfully');
    return true;
  } catch (error) {
    console.error('[BlobStorage] Failed to initialize Azure Blob Storage:', error.message);
    return false;
  }
}

/**
 * Upload a file to blob storage with folder organization.
 * @param {Buffer} fileBuffer - The file content as a buffer
 * @param {string} fileName - Original file name
 * @param {string} contentType - MIME type of the file
 * @param {string} folderPath - Optional folder path (e.g., "projects/1/rfis")
 * @param {boolean} skipTimestamp - If true, don't add timestamp prefix to filename
 * @returns {Promise<{success: boolean, url?: string, versionId?: string|null, error?: string}>}
 */
async function uploadFile(fileBuffer, fileName, contentType, folderPath = '', skipTimestamp = false) {
  try {
    if (!containerClient) {
      const initResult = await initializeBlobStorage();
      if (!initResult) {
        throw new Error('Failed to initialize blob storage');
      }
    }

    const sanitizedFileName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
    let blobName;
    if (skipTimestamp) {
      blobName = sanitizedFileName;
    } else {
      const timestamp = Date.now();
      blobName = `${timestamp}-${sanitizedFileName}`;
    }

    if (folderPath) {
      const cleanPath = folderPath.replace(/^\/+|\/+$/g, '');
      blobName = `${cleanPath}/${blobName}`;
    }

    const blockBlobClient = containerClient.getBlockBlobClient(blobName);

    const uploadResponse = await blockBlobClient.upload(fileBuffer, fileBuffer.length, {
      blobHTTPHeaders: {
        blobContentType: contentType
      }
    });

    return {
      success: true,
      url: blockBlobClient.url,
      blobName: blobName,
      versionId: uploadResponse.versionId || null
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
 * Delete a file from blob storage.
 * @param {string} blobUrl - The full URL of the blob to delete
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function deleteFile(blobUrl) {
  try {
    if (!containerClient) {
      await initializeBlobStorage();
    }

    const blobName = extractBlobName(blobUrl);
    const blockBlobClient = containerClient.getBlockBlobClient(blobName);
    await blockBlobClient.delete();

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
 * Get a cached or fresh User Delegation Key for signing SAS tokens.
 * The key is cached for 1 hour to avoid calling getUserDelegationKey on every request.
 */
async function getUserDelegationKeyCached() {
  const now = new Date();
  if (cachedDelegationKey && delegationKeyExpiry && now < delegationKeyExpiry) {
    return cachedDelegationKey;
  }

  const startsOn = new Date(now.getTime() - CLOCK_SKEW_BUFFER_MINUTES * 60 * 1000);
  const expiresOn = new Date(now.getTime() + DELEGATION_KEY_CACHE_MS);
  cachedDelegationKey = await blobServiceClient.getUserDelegationKey(startsOn, expiresOn);
  delegationKeyExpiry = expiresOn;
  return cachedDelegationKey;
}

/**
 * Generate a SAS URL for secure, time-limited access to a blob.
 * Uses User Delegation SAS (signed by Azure AD) when using Managed Identity,
 * or account-key SAS when using storage key fallback.
 *
 * @param {string} blobUrl - The base blob URL or blob name
 * @param {number} expiryMinutes - How long the SAS token is valid (default 60 minutes)
 * @param {string|null} versionId - Optional blob version ID to scope the SAS to a specific version
 * @returns {Promise<string|null>} - The blob URL with SAS token appended
 */
async function generateSasUrl(blobUrl, expiryMinutes = 60, versionId = null) {
  try {
    if (!blobServiceClient) {
      await initializeBlobStorage();
    }

    const blobName = extractBlobName(blobUrl);

    const now = new Date();
    // Start validity in the past to tolerate server clock being ahead of Azure
    const startsOn = new Date(now.getTime() - CLOCK_SKEW_BUFFER_MINUTES * 60 * 1000);
    const expiresOn = new Date(now.getTime() + expiryMinutes * 60 * 1000);

    let sasToken;

    if (useStorageKey) {
      // Fallback: account-key SAS
      const sharedKeyCredential = new StorageSharedKeyCredential(
        azureConfig.accountName,
        azureConfig.accountKey
      );
      sasToken = generateBlobSASQueryParameters({
        containerName: azureConfig.containerName,
        blobName: blobName,
        permissions: BlobSASPermissions.parse('r'),
        startsOn: startsOn,
        expiresOn: expiresOn,
      }, sharedKeyCredential).toString();
    } else {
      // User Delegation SAS (signed by Azure AD, not account key)
      const userDelegationKey = await getUserDelegationKeyCached();
      sasToken = generateBlobSASQueryParameters({
        containerName: azureConfig.containerName,
        blobName: blobName,
        permissions: BlobSASPermissions.parse('r'),
        startsOn: startsOn,
        expiresOn: expiresOn,
      }, userDelegationKey, azureConfig.accountName).toString();
    }

    const baseUrl = `https://${azureConfig.accountName}.blob.core.windows.net/${azureConfig.containerName}/${blobName}`;
    const versionSuffix = versionId ? `&versionid=${encodeURIComponent(versionId)}` : '';
    return `${baseUrl}?${sasToken}${versionSuffix}`;
  } catch (error) {
    console.error('Failed to generate SAS URL:', error.message);
    return null;
  }
}

/**
 * Check if blob storage is configured and working.
 */
async function checkConnection() {
  try {
    if (!blobServiceClient) {
      await initializeBlobStorage();
    }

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
 * Download a file from blob storage as a Buffer.
 * @param {string} blobUrl - The full URL or blob name
 * @param {string|null} versionId - Optional blob version ID to download a specific version
 * @returns {Promise<Buffer>}
 */
async function downloadFileBuffer(blobUrl, versionId = null) {
  if (!containerClient) {
    await initializeBlobStorage();
  }
  const blobName = extractBlobName(blobUrl);
  let client = containerClient.getBlockBlobClient(blobName);
  if (versionId) {
    client = client.withVersion(versionId);
  }
  const downloadResponse = await client.download(0);
  const chunks = [];
  for await (const chunk of downloadResponse.readableStreamBody) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * List all versions of a blob (requires blob versioning enabled on the storage account).
 * @param {string} blobUrl - The full URL or blob name
 * @returns {Promise<Array<{versionId: string, createdOn: Date, isCurrentVersion: boolean}>>}
 */
async function listBlobVersions(blobUrl) {
  if (!containerClient) {
    await initializeBlobStorage();
  }
  const blobName = extractBlobName(blobUrl);
  const versions = [];
  const iter = containerClient.listBlobsFlat({ prefix: blobName, includeVersions: true });
  for await (const item of iter) {
    if (item.name === blobName && item.versionId) {
      versions.push({
        versionId: item.versionId,
        createdOn: item.properties.createdOn || null,
        isCurrentVersion: item.isCurrentVersion || false
      });
    }
  }
  return versions;
}

/**
 * List blob names under a prefix (folder path).
 * @param {string} prefix - Folder path (e.g. "companies/1/knowledge-source/15200/")
 * @param {number} limit - Optional max items to return (0 = no limit)
 * @returns {Promise<Array<{name: string, url: string}>>}
 */
async function listBlobsByPrefix(prefix, limit = 0) {
  try {
    if (!containerClient) {
      await initializeBlobStorage();
    }
    const cleanPrefix = prefix.replace(/^\/+|\/+$/g, '');
    const list = [];
    const iter = containerClient.listBlobsFlat({ prefix: cleanPrefix });
    for await (const item of iter) {
      list.push({
        name: item.name,
        url: `https://${azureConfig.accountName}.blob.core.windows.net/${azureConfig.containerName}/${item.name}`,
      });
      if (limit > 0 && list.length >= limit) break;
    }
    return list;
  } catch (error) {
    console.error('[BlobStorage] listBlobsByPrefix failed:', error.message);
    return [];
  }
}

/**
 * Check whether a blob currently exists.
 * @param {string} blobUrl - Full blob URL or blob name
 * @returns {Promise<boolean>}
 */
async function blobExists(blobUrl) {
  try {
    if (!containerClient) {
      await initializeBlobStorage();
    }
    const blobName = extractBlobName(blobUrl);
    if (!blobName) return false;
    const blobClient = containerClient.getBlockBlobClient(blobName);
    return await blobClient.exists();
  } catch (error) {
    console.warn('[BlobStorage] blobExists failed:', error.message);
    return false;
  }
}

/**
 * Stream a file from blob storage directly to an Express response (avoids buffering entire file in memory).
 * @param {string} blobUrl - The full URL or blob name
 * @param {import('express').Response} res - Express response object
 * @param {string|null} versionId - Optional blob version ID
 */
async function streamFileToResponse(blobUrl, res, versionId = null) {
  if (!containerClient) {
    await initializeBlobStorage();
  }
  const blobName = extractBlobName(blobUrl);
  let client = containerClient.getBlockBlobClient(blobName);
  if (versionId) {
    client = client.withVersion(versionId);
  }
  const downloadResponse = await client.download(0);
  if (downloadResponse.contentLength) {
    res.setHeader('Content-Length', downloadResponse.contentLength);
  }
  downloadResponse.readableStreamBody.pipe(res);
}

module.exports = {
  initializeBlobStorage,
  uploadFile,
  deleteFile,
  generateSasUrl,
  checkConnection,
  downloadFileBuffer,
  streamFileToResponse,
  listBlobVersions,
  listBlobsByPrefix,
  blobExists,
};
