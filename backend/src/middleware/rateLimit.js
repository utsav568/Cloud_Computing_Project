// Rate limiting middleware for sensitive endpoints.
const { rateLimit } = require('express-rate-limit');

const isTestEnv = process.env.NODE_ENV === 'test';

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isTestEnv ? 10000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and try again shortly.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTestEnv ? 10000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please wait a few minutes.' },
});

const uploadLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: isTestEnv ? 10000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Upload rate limit reached. Please wait a moment and try again.' },
});

const shareLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: isTestEnv ? 10000 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many share link requests. Please try again shortly.' },
});

module.exports = { apiLimiter, authLimiter, uploadLimiter, shareLimiter };
