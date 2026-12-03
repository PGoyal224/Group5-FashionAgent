const { expect } = require('chai');

const {
    generateOutfits,
    validatePrompt,
    prepareWardrobe,
    validateOutfits,
    OUTFIT_SCHEMA
} = require('../src/ai/outfitGeneration');

describe('Outfit Generation', function () {

    const wardrobe = [
        {
            item_id: 12,
            name: 'Black Sweater',
            category: 'tops',
            item_type: 'sweater',
            colors: ['black'],
            style: 'casual',
            details: 'Oversized knit'
        },
        {
            item_id: 18,
            name: 'Blue Jeans',
            category: 'bottoms',
            item_type: 'jeans',
            colors: ['blue'],
            style: 'casual',
            details: 'Straight leg'
        },
        {
            item_id: 25,
            name: 'White Sneakers',
            category: 'shoes',
            item_type: 'sneakers',
            colors: ['white'],
            style: 'casual',
            details: ''
        }
    ];

    const validResponse = {
        outfits: [
            {
                name: 'Casual Campus Look',
                description: 'A comfortable outfit for school.',
                item_ids: [12, 18, 25]
            }
        ]
    };

    describe('validatePrompt()', function () {

        it('should accept a valid prompt', function () {
            expect(validatePrompt('Casual outfit for school'))
                .to.equal('Casual outfit for school');
        });

        it('should reject an empty prompt', function () {
            expect(() => validatePrompt(''))
                .to.throw('Please enter an outfit description.');
        });

        it('should reject whitespace-only prompts', function () {
            expect(() => validatePrompt('   '))
                .to.throw();
        });

        it('should reject prompts exceeding 500 characters', function () {
            expect(() => validatePrompt('a'.repeat(501)))
                .to.throw();
        });

    });

    describe('prepareWardrobe()', function () {

        it('should prepare clothing attributes for Gemini', function () {
            const result = prepareWardrobe(wardrobe);

            expect(result).to.have.length(3);
            expect(result[0].item_id).to.equal(12);
            expect(result[0].name).to.equal('Black Sweater');
        });

        it('should reject an empty wardrobe', function () {
            expect(() => prepareWardrobe([]))
                .to.throw('Your wardrobe is empty. Add clothing items first.');
        });

        it('should reject invalid wardrobe data', function () {
            expect(() => prepareWardrobe(null)).to.throw();
        });

    });

    describe('validateOutfits()', function () {

        it('should accept valid outfit recommendations', function () {
            const result = validateOutfits(validResponse, wardrobe);

            expect(result).to.have.length(1);
            expect(result[0].item_ids).to.deep.equal([12, 18, 25]);
        });

        it('should reject clothing IDs not in the wardrobe', function () {
            const invalid = {
                outfits: [{
                    ...validResponse.outfits[0],
                    item_ids: [12, 18, 999]
                }]
            };

            expect(() => validateOutfits(invalid, wardrobe))
                .to.throw('Gemini selected invalid clothing items.');
        });

        it('should reject duplicate clothing IDs', function () {
            const invalid = {
                outfits: [{
                    ...validResponse.outfits[0],
                    item_ids: [12, 12, 25]
                }]
            };

            expect(() => validateOutfits(invalid, wardrobe))
                .to.throw();
        });

        it('should reject outfits with fewer than two items', function () {
            const invalid = {
                outfits: [{
                    ...validResponse.outfits[0],
                    item_ids: [12]
                }]
            };

            expect(() => validateOutfits(invalid, wardrobe))
                .to.throw();
        });

        it('should reject malformed responses', function () {
            expect(() => validateOutfits({}, wardrobe)).to.throw();
        });

        it('should limit recommendations to three outfits', function () {
            const response = {
                outfits: Array(4).fill(validResponse.outfits[0])
            };

            const result = validateOutfits(response, wardrobe);

            expect(result).to.have.length(3);
        });

    });

    describe('generateOutfits()', function () {

        it('should call Gemini with the prompt and wardrobe', async function () {
            let receivedOptions;

            const mockAI = {
                enabled: true,
                generateJson: async (options) => {
                    receivedOptions = options;
                    return validResponse;
                }
            };

            const result = await generateOutfits(
                mockAI,
                'Give me a casual outfit for school',
                wardrobe
            );

            expect(result).to.have.length(1);
            expect(receivedOptions.instructions).to.be.a('string');
            expect(receivedOptions.prompt).to.include('casual outfit');
            expect(receivedOptions.prompt).to.include('Black Sweater');
            expect(receivedOptions.schema).to.equal(OUTFIT_SCHEMA);
        });

        it('should reject when AI is disabled', async function () {
            const mockAI = { enabled: false };

            try {
                await generateOutfits(
                    mockAI,
                    'Casual outfit',
                    wardrobe
                );

                throw new Error('Expected function to reject');
            } catch (error) {
                expect(error.message).to.equal(
                    'AI outfit generation is currently unavailable.'
                );
            }
        });

    });

});




