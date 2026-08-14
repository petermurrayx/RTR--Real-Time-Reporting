// Rate limiting for the submission API, to blunt abuse given there are no
// user accounts to hold anyone accountable beyond IP/MAC. In-memory and
// per-process — resets on restart, which is fine for this app's scale.

const rateLimit = require('express-rate-limit');

const submissionRateLimiter = rateLimit({
  windowMs: 60_000,
  max: 20, // generous starting point; revisit once real usage is observed
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many submissions from this device — please slow down.' },
});

module.exports = { submissionRateLimiter };
