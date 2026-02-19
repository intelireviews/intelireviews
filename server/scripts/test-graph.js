/**
 * Quick test that Graph is configured and can obtain a token and call an API.
 * Run from repo root: node server/scripts/test-graph.js
 * Requires: server/.env with AZURE_AD_TENANT_ID, AZURE_AD_CLIENT_ID, AZURE_AD_CLIENT_SECRET
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.azure') });
}

const graph = require('../graph');

async function main() {
  console.log('Graph configured:', graph.isGraphConfigured());
  if (!graph.isGraphConfigured()) {
    console.error('Set AZURE_AD_CLIENT_SECRET in server/.env (use the secret Value from Azure, not the Secret ID).');
    process.exit(1);
  }
  try {
    const guests = await graph.listGuests();
    console.log('listGuests OK, guest count:', guests.length);
    console.log('Graph test passed.');
  } catch (e) {
    if (e.message && e.message.includes('403')) {
      console.error('Graph returned 403. Wait a few minutes after granting admin consent, then run again.');
    } else {
      console.error('Error:', e.message);
    }
    process.exit(1);
  }
}

main();
