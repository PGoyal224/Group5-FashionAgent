const { GoogleGenAI } = require('@google/genai');

// Models to try, in order, when GEMINI_MODEL isn't set in .env. Free models are
// often briefly overloaded, so a busy model falls back to the next one.
// Every model must have a free tier; check the daily limits for each at
// https://aistudio.google.com/rate-limit
const DEFAULT_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.1-flash-lite'];

// Users wait while a request runs, so each model gets one attempt of at most
// 20 seconds; a busy model moves on to the next one instead of retrying
const REQUEST_OPTIONS = { timeout: 20000, maxRetries: 0 };

// Overloaded (503, which timeouts are reported as) or out of free quota for
// this model (429; free limits are per model): worth trying another model
const tryAnotherModel = error => error.status === 503 || error.status === 429;

// The Gemini provider. This is the only file that knows about Google's API;
// see src/ai/index.js for how providers are chosen.
// client can be passed in by tests so no real request is made.
function createGeminiProvider({ apiKey, models = DEFAULT_MODELS, client = new GoogleGenAI({ apiKey }) }) {

    // Ask one model for JSON that matches schema
    async function askModel(model, { instructions, prompt, image, schema }) {
        const content = [{ type: 'text', text: prompt }];
        if (image) {
            content.push({ type: 'image', data: image.data.toString('base64'), mime_type: image.type });
        }

        let interaction;
        try {
            interaction = await client.interactions.create({
                model,
                system_instruction: instructions,
                // the stable (v1) API needs the text and photo wrapped in one user_input step
                input: [{ type: 'user_input', content }],
                response_format: { type: 'text', mime_type: 'application/json', schema },
                // don't keep users' photos on Google's servers for later retrieval
                store: false
            }, REQUEST_OPTIONS);
        } catch (error) {
            // report a timeout like an overloaded service (503), so features can
            // handle both the same way without knowing about Gemini's error types
            if (error.status === undefined && /timeout/i.test(error.name + error.message)) {
                error.status = 503;
            }
            throw error;
        }

        if (!interaction.output_text) {
            throw new Error('Gemini returned no text');
        }
        return JSON.parse(interaction.output_text);
    }

    // Ask for JSON that matches schema, moving on to the next model while they're busy.
    // image is optional: { data: Buffer, type: 'image/jpeg' }
    async function generateJson(request) {
        let lastError;
        for (const model of models) {
            try {
                return await askModel(model, request);
            } catch (error) {
                if (!tryAnotherModel(error)) {
                    throw error;
                }
                console.log(`Gemini model ${model} is unavailable (${error.status}), trying the next one`);
                lastError = error;
            }
        }
        throw lastError;
    }

    return { name: 'gemini', models, generateJson };
}

module.exports = createGeminiProvider;
