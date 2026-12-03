// Set up AI features from the environment (.env locally, Environment settings on Render):
//   AI_PROVIDER=gemini
//   GEMINI_API_KEY=...         (free key from https://aistudio.google.com)
//   GEMINI_MODEL=...           (optional: one model, or a comma-separated list to try
//                               in order while models are busy; see src/ai/gemini.js)
// Anything else, or a missing key, turns AI features off, so the app still runs
// for teammates, graders, and the tests without a key.
//
// Every provider has one function, generateJson({ instructions, prompt, image, schema }),
// which returns parsed JSON matching schema. Features (like src/ai/tagging.js) only call
// generateJson, so switching providers means adding a provider file and a branch below,
// not changing any feature.
function createAi(env = process.env) {
    let provider = null;
    if (env.AI_PROVIDER === 'gemini' && env.GEMINI_API_KEY) {
        // loaded only when used, so the app still starts with AI off
        // before `npm install` has added Google's package
        const createGeminiProvider = require('./gemini');
        const models = (env.GEMINI_MODEL || '').split(',').map(m => m.trim()).filter(Boolean);
        provider = createGeminiProvider({
            apiKey: env.GEMINI_API_KEY,
            models: models.length ? models : undefined
        });
    }

    return {
        enabled: Boolean(provider),
        provider: provider ? provider.name : null,
        models: provider ? provider.models : [],
        generateJson: async options => {
            if (!provider) {
                throw new Error('AI features are turned off');
            }
            return provider.generateJson(options);
        }
    };
}

module.exports = { createAi };
