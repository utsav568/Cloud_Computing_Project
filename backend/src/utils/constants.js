// Re-exports central configuration from config/systemConfig.js
// Kept for backwards compatibility with existing imports.
const systemConfig = require('../config/systemConfig');

module.exports = {
  ...systemConfig,
  PROBLEM_NUMBER: systemConfig.PROBLEM_TITLE,
};
