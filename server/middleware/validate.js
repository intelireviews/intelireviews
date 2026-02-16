const { validationResult } = require('express-validator');

/**
 * Middleware to check validation results from express-validator.
 * Use after express-validator check chains in route definitions.
 *
 * Example:
 *   router.post('/', [body('Name').notEmpty()], validate, async (req, res) => { ... });
 */
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation failed',
      details: errors.array().map(e => ({ field: e.path, message: e.msg })),
    });
  }
  next();
}

/**
 * Parse pagination query params with sensible defaults.
 * Returns { page, limit, offset } for use in SQL queries.
 */
function parsePagination(req, defaultLimit = 100, maxLimit = 500) {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(req.query.limit, 10) || defaultLimit));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

module.exports = { validate, parsePagination };
