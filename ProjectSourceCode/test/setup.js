process.env.DB_HOST = 'localhost';
process.env.DB_PORT = '5433';

process.env.POSTGRES_DB = 'fashion_agent_test';
process.env.POSTGRES_USER = 'testuser';
process.env.POSTGRES_PASSWORD = 'testpassword';

process.env.SESSION_SECRET = 'test-session-secret';

// Tests never call a real AI provider; AI tests swap in a fake (see aiTagging.spec.js)
delete process.env.AI_PROVIDER;
delete process.env.GEMINI_API_KEY;