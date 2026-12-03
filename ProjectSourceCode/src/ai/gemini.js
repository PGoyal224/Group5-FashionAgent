const { GoogleGenAI } = require('@google/genai');

// Used when GEMINI_MODEL isn't set in .env. Any model with a free tier works;
// check the daily limits for each at https://aistudio.google.com/rate-limit
// (gemini-4-hydrogen was often overloaded when this was written)
const DEFAULT_MODEL = 'gemini-3.5-flash';

// Users wait while a request runs, so give up after one retry of at most 20 seconds
// each, instead of the SDK's longer defaults (it retries when Gemini is overloaded)
const REQUEST_OPTIONS = { timeout: 60000, maxRetries: 1 };

// Gemini does not allow empty strings in enum values.
// Convert them to nullable fields instead.
function adaptSchemaForGemini(schema) {
    if (Array.isArray(schema)) {
        return schema.map(adaptSchemaForGemini);
    }

    if (!schema || typeof schema !== 'object') {
        return schema;
    }

    const adapted = Object.fromEntries(
        Object.entries(schema).map(([key, value]) => [
            key,
            adaptSchemaForGemini(value)
        ])
    );

    if (Array.isArray(adapted.enum) && adapted.enum.includes('')) {
        adapted.enum = adapted.enum.filter(value => value !== '');
        adapted.nullable = true;
    }

    return adapted;
}

// The Gemini provider. This is the only file that knows about Google's API;
// see src/ai/index.js for how providers are chosen.
// client can be passed in by tests so no real request is made.
function createGeminiProvider({ apiKey, model = DEFAULT_MODEL, client = new GoogleGenAI({ apiKey }) }) {

    // Ask the model for JSON that matches schema.
    // image is optional: { data: Buffer, type: 'image/jpeg' }
    async function generateJson({ instructions, prompt, image, schema }) {
        const parts = [{ text: prompt }];

        if (image) {
            parts.push({
                inlineData: {
                    data: image.data.toString('base64'),
                    mimeType: image.type
                }
            });
        }

        let result;
        try {
            result = await client.models.generateContent({
                model,
                contents: [{ role: 'user', parts }],
                config: {
                    systemInstruction: instructions,
                    responseMimeType: 'application/json',
                    responseSchema: adaptSchemaForGemini(schema)
                }
            }, REQUEST_OPTIONS);
        } catch (error) {
            if (error.status === undefined && /timeout/i.test(error.name + error.message)) {
                error.status = 503;
            }
            throw error;
        }

        if (!result.text) {
            throw new Error('Gemini returned no text');
        }

        return JSON.parse(result.text);
    }

    return { name: 'gemini', model, generateJson };
}

module.exports = createGeminiProvider;
