/**
 * Vercel Serverless Function Entry Point
 * Routes requests to the Express application.
 */
const app = require('../server/index');

module.exports = (req, res) => {
  return app(req, res);
};

module.exports.app = app;

