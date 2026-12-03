const chai = require('chai');
const chaiHttp = require('chai-http');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const expect = chai.expect;

chai.use(chaiHttp);

const app = require('../src/app');
const db = require('../src/db');
const { createAi } = require('../src/ai');
const createGeminiProvider = require('../src/ai/gemini');
const { cleanSuggestedTags, TAG_SCHEMA } = require('../src/ai/tagging');
const { CATEGORIES, COLOR_VALUES, STYLES } = require('../src/clothingOptions');

// first bytes of a real PNG file, followed by some filler
const pngBytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(64, 1)
]);

// a real (tiny) photo in iPhone HEIC format
const heicBytes = fs.readFileSync(path.join(__dirname, 'fixtures', 'sample.heic'));

// what a well-behaved model answers for a gray blouse
const blouseAnswer = {
    is_clothing: true,
    category: 'tops',
    item_type: 'blouse',
    colors: ['gray'],
    style: 'business',
    details: 'puff sleeves'
};

// A stand-in for src/ai/index.js that records each request and returns answer
// (or throws it, if it's an Error). Tests never call a real AI provider.
const fakeAi = answer => ({
    enabled: true,
    provider: 'fake',
    calls: [],
    async generateJson(options) {
        this.calls.push(options);
        if (answer instanceof Error) {
            throw answer;
        }
        return answer;
    }
});

describe('AI Photo Suggestions', () => {

    describe('createAi (choosing a provider)', () => {
        it('should be turned off when no provider is set', async () => {
            const ai = createAi({});

            expect(ai.enabled).to.equal(false);
            let error = null;
            try {
                await ai.generateJson({});
            } catch (e) {
                error = e;
            }
            expect(error).to.be.an('error');
        });

        it('should be turned off when Gemini is chosen without a key', () => {
            expect(createAi({ AI_PROVIDER: 'gemini' }).enabled).to.equal(false);
        });

        it('should use Gemini with its default model when a key is set', () => {
            const ai = createAi({ AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-key' });

            expect(ai.enabled).to.equal(true);
            expect(ai.provider).to.equal('gemini');
            expect(ai.model).to.equal('gemini-3.6-flash');
        });

        it('should use GEMINI_MODEL when it is set', () => {
            const ai = createAi({ AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'gemini-4-hydrogen' });

            expect(ai.model).to.equal('gemini-4-hydrogen');
        });
    });

    
    describe('Gemini provider', () => {
        // A stand-in for Google's client that records the request.
        const fakeClient = outputText => {
            const client = {
                lastRequest: null,
                models: {
                    async generateContent(request, options) {
                        client.lastRequest = request;
                        client.lastOptions = options;
                        return { text: outputText };
                    }
                }
            };
            return client;
        };

        it('should send the prompt, photo, and adapted schema, and parse the JSON answer', async () => {
            const client = fakeClient(JSON.stringify({ ok: true }));
            const gemini = createGeminiProvider({ apiKey: 'test-key', model: 'test-model', client });

            const result = await gemini.generateJson({
                instructions: 'Be helpful.',
                prompt: 'Describe this.',
                image: { data: pngBytes, type: 'image/png' },
                schema: TAG_SCHEMA
            });

            expect(result).to.deep.equal({ ok: true });

            const request = client.lastRequest;

            expect(request.model).to.equal('test-model');
            expect(request.contents).to.deep.equal([{
                role: 'user',
                parts: [
                    { text: 'Describe this.' },
                    {
                        inlineData: {
                            data: pngBytes.toString('base64'),
                            mimeType: 'image/png'
                        }
                    }
                ]
            }]);

            expect(request.config.systemInstruction).to.equal('Be helpful.');
            expect(request.config.responseMimeType).to.equal('application/json');

            // Empty strings in the original schema become nullable fields for Gemini.
            expect(request.config.responseSchema.properties.item_type.enum).to.not.include('');
            expect(request.config.responseSchema.properties.item_type.nullable).to.equal(true);
            expect(request.config.responseSchema.properties.style.enum).to.not.include('');
            expect(request.config.responseSchema.properties.style.nullable).to.equal(true);

            // The original tagging schema must remain unchanged.
            expect(TAG_SCHEMA.properties.item_type.enum).to.include('');
            expect(TAG_SCHEMA.properties.style.enum).to.include('');

            // Users' photos are sent as inline image data, not stored for later retrieval.
            expect(client.lastOptions).to.deep.equal({ timeout: 60000, maxRetries: 1 });
        });

        it('should report a timeout as a busy service (503)', async () => {
            const client = {
                models: {
                    async generateContent() {
                        const error = new Error('Request timed out');
                        error.name = 'APIConnectionTimeoutError';
                        throw error;
                    }
                }
            };

            const gemini = createGeminiProvider({ apiKey: 'test-key', client });

            let error = null;
            try {
                await gemini.generateJson({ prompt: 'Describe this.', schema: {} });
            } catch (e) {
                error = e;
            }

            expect(error.status).to.equal(503);
        });

        it('should throw when Gemini returns no text', async () => {
            const gemini = createGeminiProvider({
                apiKey: 'test-key',
                client: fakeClient(undefined)
            });

            let error = null;
            try {
                await gemini.generateJson({ prompt: 'Describe this.', schema: {} });
            } catch (e) {
                error = e;
            }

            expect(error).to.be.an('error');
        });
    });


    describe('Tagging schema and answer cleanup', () => {
        it('should only allow the values the item form accepts', () => {
            const props = TAG_SCHEMA.properties;

            expect(props.category.enum).to.deep.equal(CATEGORIES);
            expect(props.colors.items.enum).to.deep.equal(COLOR_VALUES);
            expect(props.style.enum).to.deep.equal(['', ...STYLES]);
            expect(TAG_SCHEMA.required).to.have.members(Object.keys(props));
            expect(TAG_SCHEMA.additionalProperties).to.equal(false);
        });

        it('should keep a valid answer as is', () => {
            const { is_clothing, ...expected } = blouseAnswer;

            expect(cleanSuggestedTags(blouseAnswer)).to.deep.equal(expected);
        });

        it('should drop a type from a different category', () => {
            const cleaned = cleanSuggestedTags({ ...blouseAnswer, item_type: 'socks' });

            expect(cleaned.item_type).to.equal('');
        });

        it('should drop unknown colors and styles and order the colors like the form', () => {
            const cleaned = cleanSuggestedTags({
                ...blouseAnswer,
                colors: ['red', 'chartreuse', 'black', 'red'],
                style: 'preppy'
            });

            expect(cleaned.colors).to.deep.equal(['black', 'red']);
            expect(cleaned.style).to.equal('');
        });

        it('should tidy details and cut them to 200 characters', () => {
            expect(cleanSuggestedTags({ ...blouseAnswer, details: '  puff \n sleeves ' }).details).to.equal('puff sleeves');
            expect(cleanSuggestedTags({ ...blouseAnswer, details: 'x'.repeat(250) }).details).to.have.length(200);
        });

        it('should return null when the photo is not clothing or the answer is unusable', () => {
            expect(cleanSuggestedTags({ ...blouseAnswer, is_clothing: false })).to.equal(null);
            expect(cleanSuggestedTags({ ...blouseAnswer, category: 'furniture' })).to.equal(null);
            expect(cleanSuggestedTags(null)).to.equal(null);
            expect(cleanSuggestedTags('tops')).to.equal(null);
        });
    });

    describe('POST /inventory/suggest-tags', () => {
        const owner = 'ai_test_owner';
        const otherUser = 'ai_test_other';
        const realAi = app.locals.ai;
        let ownerAgent;
        let ownerId;
        let ownerItemId;
        let otherItemId;

        const cleanup = () => db.none(
            'DELETE FROM users WHERE username IN ($1, $2)',
            [owner, otherUser]
        );

        const requestCount = () => db.one(
            'SELECT COUNT(*)::int AS count FROM ai_requests WHERE user_id = $1',
            [ownerId],
            row => row.count
        );

        before(async () => {
            await cleanup();
            const hash = await bcrypt.hash('password123', 10);
            const insertUser = 'INSERT INTO users (username, password) VALUES ($1, $2) RETURNING user_id';
            ownerId = await db.one(insertUser, [owner, hash], row => row.user_id);
            const otherId = await db.one(insertUser, [otherUser, hash], row => row.user_id);

            const insertItem = `INSERT INTO clothing_items (user_id, name, category, image_data, image_type)
                                VALUES ($1, 'Top', 'tops', $2, 'image/png') RETURNING item_id`;
            ownerItemId = await db.one(insertItem, [ownerId, pngBytes], row => row.item_id);
            otherItemId = await db.one(insertItem, [otherId, pngBytes], row => row.item_id);

            // agent keeps the session cookie between requests
            ownerAgent = chai.request.agent(app);
            await ownerAgent.post('/login').type('form').send({ username: owner, password: 'password123' });
        });

        // start every test with the real (turned off) AI, no requests used, and the default limit
        beforeEach(async () => {
            app.locals.ai = realAi;
            delete process.env.AI_DAILY_LIMIT;
            await db.none('DELETE FROM ai_requests WHERE user_id = $1', [ownerId]);
        });

        after(async () => {
            app.locals.ai = realAi;
            delete process.env.AI_DAILY_LIMIT;
            ownerAgent.close();
            await cleanup();
        });

        it('should redirect to login when signed out', async () => {
            const res = await chai.request(app).post('/inventory/suggest-tags').redirects(0);

            expect(res).to.have.status(302);
            expect(res).to.redirectTo('/login');
        });

        it('should explain when AI is turned off', async () => {
            const res = await ownerAgent
                .post('/inventory/suggest-tags')
                .attach('image', pngBytes, 'shirt.png');

            expect(res).to.have.status(503);
            expect(res.body.error).to.equal('Photo suggestions are turned off.');
        });

        it('should return cleaned-up suggestions for an uploaded photo and count the request', async () => {
            const ai = fakeAi({ ...blouseAnswer, colors: ['gray', 'chartreuse'] });
            app.locals.ai = ai;

            const res = await ownerAgent
                .post('/inventory/suggest-tags')
                .attach('image', pngBytes, 'shirt.png');

            expect(res).to.have.status(200);
            expect(res.body.suggestions).to.deep.equal({
                category: 'tops',
                item_type: 'blouse',
                colors: ['gray'],
                style: 'business',
                details: 'puff sleeves'
            });
            expect(ai.calls).to.have.length(1);
            expect(ai.calls[0].image.type).to.equal('image/png');
            expect(Buffer.compare(ai.calls[0].image.data, pngBytes)).to.equal(0);
            expect(ai.calls[0].schema).to.equal(TAG_SCHEMA);
            expect(await requestCount()).to.equal(1);

            // nothing is saved to the inventory
            const items = await db.one('SELECT COUNT(*)::int AS count FROM clothing_items WHERE user_id = $1', [ownerId], row => row.count);
            expect(items).to.equal(1);
        });

        it('should convert an iPhone HEIC photo to JPEG before sending it', async () => {
            const ai = fakeAi(blouseAnswer);
            app.locals.ai = ai;

            const res = await ownerAgent
                .post('/inventory/suggest-tags')
                .attach('image', heicBytes, 'IMG_0001.HEIC');

            expect(res).to.have.status(200);
            expect(ai.calls[0].image.type).to.equal('image/jpeg');
            expect([...ai.calls[0].image.data.subarray(0, 3)]).to.deep.equal([0xff, 0xd8, 0xff]);
        });

        it('should use the saved photo of the user\'s own item when no photo is uploaded', async () => {
            const ai = fakeAi(blouseAnswer);
            app.locals.ai = ai;

            const res = await ownerAgent
                .post('/inventory/suggest-tags')
                .field('item_id', String(ownerItemId));

            expect(res).to.have.status(200);
            expect(Buffer.compare(ai.calls[0].image.data, pngBytes)).to.equal(0);
        });

        it("should not use another user's saved photo", async () => {
            const ai = fakeAi(blouseAnswer);
            app.locals.ai = ai;

            const res = await ownerAgent
                .post('/inventory/suggest-tags')
                .field('item_id', String(otherItemId));

            expect(res).to.have.status(400);
            expect(res.body.error).to.equal('Choose a photo first.');
            expect(ai.calls).to.have.length(0);
            expect(await requestCount()).to.equal(0);
        });

        it('should reject a missing photo or a file that is not a supported photo', async () => {
            const ai = fakeAi(blouseAnswer);
            app.locals.ai = ai;

            const noPhoto = await ownerAgent.post('/inventory/suggest-tags').field('item_id', '');
            expect(noPhoto).to.have.status(400);

            const notPhoto = await ownerAgent
                .post('/inventory/suggest-tags')
                .attach('image', Buffer.from('not really an image'), 'fake.png');
            expect(notPhoto).to.have.status(400);
            expect(notPhoto.body.error).to.equal('Photo must be a PNG, JPEG, WebP, or HEIC file.');

            expect(ai.calls).to.have.length(0);
        });

        it('should explain when the photo is not clothing', async () => {
            app.locals.ai = fakeAi({ ...blouseAnswer, is_clothing: false });

            const res = await ownerAgent
                .post('/inventory/suggest-tags')
                .attach('image', pngBytes, 'cat.png');

            expect(res).to.have.status(422);
            expect(res.body.error).to.include("doesn't look like a clothing item");
        });

        it('should give a friendly message when the AI request fails', async () => {
            app.locals.ai = fakeAi(new Error('network down'));

            const res = await ownerAgent
                .post('/inventory/suggest-tags')
                .attach('image', pngBytes, 'shirt.png');

            expect(res).to.have.status(502);
            expect(res.body.error).to.include("Couldn't get suggestions right now.");
        });

        it("should explain when the provider's free quota is used up", async () => {
            const quotaError = new Error('RESOURCE_EXHAUSTED');
            quotaError.status = 429;
            app.locals.ai = fakeAi(quotaError);

            const res = await ownerAgent
                .post('/inventory/suggest-tags')
                .attach('image', pngBytes, 'shirt.png');

            expect(res).to.have.status(503);
            expect(res.body.error).to.include('free AI quota is used up');
        });

        it('should explain when the provider is busy', async () => {
            const busyError = new Error('high demand');
            busyError.status = 503;
            app.locals.ai = fakeAi(busyError);

            const res = await ownerAgent
                .post('/inventory/suggest-tags')
                .attach('image', pngBytes, 'shirt.png');

            expect(res).to.have.status(503);
            expect(res.body.error).to.include('The AI service is busy right now.');
        });

        it('should stop at the daily limit without calling the AI', async () => {
            process.env.AI_DAILY_LIMIT = '2';
            const ai = fakeAi(blouseAnswer);
            app.locals.ai = ai;

            for (let i = 0; i < 2; i++) {
                const ok = await ownerAgent.post('/inventory/suggest-tags').attach('image', pngBytes, 'shirt.png');
                expect(ok).to.have.status(200);
            }
            const res = await ownerAgent.post('/inventory/suggest-tags').attach('image', pngBytes, 'shirt.png');

            expect(res).to.have.status(429);
            expect(res.body.error).to.equal("You've used all 2 AI suggestions for today. Try again tomorrow.");
            expect(ai.calls).to.have.length(2);
            expect(await requestCount()).to.equal(2);
        });

        it('should only count requests from the last 24 hours', async () => {
            process.env.AI_DAILY_LIMIT = '1';
            app.locals.ai = fakeAi(blouseAnswer);
            await db.none(
                `INSERT INTO ai_requests (user_id, feature, created_at)
                 VALUES ($1, 'tagging', NOW() - INTERVAL '25 hours')`,
                [ownerId]
            );

            const res = await ownerAgent.post('/inventory/suggest-tags').attach('image', pngBytes, 'shirt.png');

            expect(res).to.have.status(200);
        });

        describe('Suggest button on the item form', () => {
            it('should only appear when AI is turned on', async () => {
                const off = await ownerAgent.get('/inventory/add');
                expect(off.text).to.not.include('id="suggestButton"');

                app.locals.ai = fakeAi(blouseAnswer);
                const on = await ownerAgent.get('/inventory/add');
                expect(on.text).to.include('id="suggestButton"');
                expect(on.text).to.include('Sends the photo to Google Gemini');
            });

            it('should be ready to use the saved photo when editing an item that has one', async () => {
                app.locals.ai = fakeAi(blouseAnswer);

                const res = await ownerAgent.get(`/inventory/${ownerItemId}/edit`);

                expect(res.text).to.include(`data-item-id="${ownerItemId}"`);
                expect(res.text).to.not.match(/id="suggestButton"[^>]*disabled/);
            });
        });
    });
});
