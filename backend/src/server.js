// CampusDrive Backend Entry Point
const { createApp } = require('./app');
const { env } = require('./config/env');

const app = createApp();

app.listen(env.port, '0.0.0.0', () => {
  console.log(`[CampusDrive] Backend running on http://0.0.0.0:${env.port}`);
  console.log(`[CampusDrive] Health check: http://0.0.0.0:${env.port}/health`);
});
