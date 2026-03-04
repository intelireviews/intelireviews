/**
 * One-time script to create all design review tables in the database.
 * Run from server directory: node scripts/ensure-design-review-tables.js
 * Uses the same ensure logic as designReviews.ensureTables (Projects, Members must exist).
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
if (process.env.DB_TARGET === 'azure') {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env.azure') });
}

const { getPool } = require('../db');
const designReviewsRouter = require('../routes/designReviews');

async function main() {
  const pool = await getPool();
  if (designReviewsRouter.ensureDesignReviewTables) {
    await designReviewsRouter.ensureDesignReviewTables(pool);
    console.log('Design review tables ensure complete.');
  } else {
    console.error('designReviews.ensureDesignReviewTables not available');
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
