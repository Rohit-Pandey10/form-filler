/**
 * Vercel Serverless Function Entry Point
 * Routes requests to the Express application.
 */
let app;
let bootError = null;

try {
  app = require('../server/index');
} catch (err) {
  bootError = {
    name: err.name,
    message: err.message,
    stack: err.stack,
  };
}

module.exports = (req, res) => {
  if (bootError) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({
      error: 'BOOT_ERROR',
      bootError,
    }));
  }

  try {
    return app(req, res);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({
      error: 'HANDLER_ERROR',
      message: err.message,
      stack: err.stack,
    }));
  }
};

