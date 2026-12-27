// CampusDrive Express Application Factory (separated from server.js for testing)
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { env } = require('./config/env');
const { getPublicSystemConfig } = require('./config/systemConfig');
const { apiLimiter } = require('./middleware/rateLimit');

const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const tenantRoutes = require('./routes/tenants');
const fileRoutes = require('./routes/files');
const shareRoutes = require('./routes/share');

function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  // Security headers (relaxed cross-origin resource policy for authenticated file downloads/previews)
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    })
  );

  // Strict CORS configuration
  const allowedOrigins = env.frontendUrl
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const cleanOrigin = origin.replace(/\/+$/, '');
        if (
          allowedOrigins.includes('*') ||
          allowedOrigins.includes(cleanOrigin) ||
          (env.nodeEnv !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(cleanOrigin))
        ) {
          return callback(null, true);
        }
        const err = new Error(`CORS blocked for origin: ${origin}`);
        err.statusCode = 403;
        return callback(err);
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'x-tenant-id'],
      exposedHeaders: ['Content-Disposition', 'X-Content-Hash', 'X-Deduplicated'],
    })
  );

  app.use(express.json({ limit: '1mb' }));

  // Root metadata
  app.get('/', (req, res) => {
    res.json({
      name: 'CampusDrive — Multi-Tenant SaaS File Vault API',
      college: 'ABES Engineering College, Ghaziabad',
      subject: 'Fundamental Cloud Computing (25VA302)',
      problem: 3,
      health: '/health',
      config: '/api/config',
    });
  });

  // Public non-secret system parameters endpoint (single source of truth for frontend)
  app.get('/api/config', (req, res) => {
    res.json(getPublicSystemConfig());
  });

  // Health check (unthrottled for Render probes)
  app.use('/health', healthRoutes);

  // Public expiring share download links
  app.use('/s', shareRoutes);

  // Rate-limited REST API routes
  app.use('/api', apiLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/tenants', tenantRoutes);
  app.use('/api/files', fileRoutes);

  // 404 handler
  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
  });

  // Global error handler
  app.use((err, req, res, next) => {
    const statusCode = err.statusCode || 500;
    if (statusCode >= 500) {
      console.error('[ServerError]', err.message);
    }
    res.status(statusCode).json({
      error:
        statusCode >= 500 && env.nodeEnv === 'production'
          ? 'Internal server error.'
          : err.message || 'Internal server error.',
    });
  });

  return app;
}

module.exports = { createApp };
