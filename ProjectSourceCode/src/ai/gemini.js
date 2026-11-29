const { GoogleGenAI } = require('@google/genai');

// Used when GEMINI_MODEL isn't set in .env. Any model with a free tier works;
// check the daily limits for each at https://aistudio.google.com/rate-limit
// (gemini-4-hydrogen was often overloaded when this was written)
const DEFAULT_MODEL = 'gemini-3.6-flash';

// Users wait while a request runs, so give up after one retry of at most 20 seconds
// each, instead of the SDK's longer defaults (it retries when Gemini is overloaded)
const REQUEST_OPTIONS = { timeout: 20000, maxRetries: 1 };

// The Gemini provider. This is the only file that knows about Google's API;
// see src/ai/index.js for how providers are chosen.
// client can be passed in by tests so no real request is made.
function createGeminiProvider({ apiKey, model = DEFAULT_MODEL, client = new GoogleGenAI({ apiKey }) }) {

    // Ask the model for JSON that matches schema.
    // image is optional: { data: Buffer, type: 'image/jpeg' }
    async function generateJson({ instructions, prompt, image, schema }) {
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

    return { name: 'gemini', model, generateJson };
}

module.exports = createGeminiProvider;
