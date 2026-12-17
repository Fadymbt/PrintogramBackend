// Test-only settings, loaded before any test file runs (see "test" in package.json).
// The real .env is never used by the tests.
process.env.NODE_ENV = 'test';
process.env.SECRET_KEY = 'test-secret';
process.env.EXPIRES_IN = '1h';
// Uploads go to a throwaway folder, never the real uploads folder
process.env.UPLOAD_DIR = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'printogram-uploads-'));
