// CampusDrive Backend Entry Point (Express.js)
const express = require('express');
const cors = require('cors');
const { env } = require('./config/env');

const healthRoutes = require('./routes/health');
const authRoutes = require('./routes/auth');
const tenantRoutes = require('./routes/tenants');
const fileRoutes = require('./routes/files');
const shareRoutes = require('./routes/share');

const app = express();

// Trust proxy headers when deployed behind Render so req.protocol is https
app.set('trust proxy', 1);

// Configure CORS so only our frontend (and localhost during dev) can call the API
const allowedOrigins = env.frontendUrl
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow curl, Postman, Render health checks, and direct browser share-link visits
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes('*') || allowedOrigins.includes(cleanOrigin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'x-tenant-id'],
    exposedHeaders: ['Content-Disposition'],
  })
);

app.use(express.json({ limit: '1mb' }));

// Simple root message
app.get('/', (req, res) => {
  res.json({
    name: 'CampusDrive Multi-Tenant SaaS File Vault API',
    health: '/health',
  });
});

// Register all routes
app.use('/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/tenants', tenantRoutes);
app.use('/api/files', fileRoutes);
app.use('/s', shareRoutes);

// 404 handler for unknown routes
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('[ServerError]', err.message);
  res.status(err.statusCode || 500).json({
    error: err.message || 'Internal server error.',
  });
});

app.listen(env.port, () => {
  console.log(`[CampusDrive] Backend running on http://localhost:${env.port}`);
  console.log(`[CampusDrive] Health check: http://localhost:${env.port}/health`);
});
