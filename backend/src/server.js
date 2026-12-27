// CampusDrive Backend Entry Point
const { createApp } = require('./app');
const { env } = require('./config/env');

const app = createApp();

app.listen(env.port, () => {
  console.log(`[CampusDrive] Backend running on http://localhost:${env.port}`);
  console.log(`[CampusDrive] Health check: http://localhost:${env.port}/health`);
});
