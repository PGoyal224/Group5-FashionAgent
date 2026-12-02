const { CATEGORIES, TYPES, COLOR_VALUES, STYLES } = require('../clothingOptions');

// Every type in every category; the type is matched to the category when cleaning
const ALL_TYPES = [...new Set(Object.values(TYPES).flat())];

// The model may only answer with values the item form accepts (see clothingOptions.js)
const TAG_SCHEMA = {
    type: 'object',
    properties: {
        is_clothing: {
            type: 'boolean',
            description: 'False if the photo does not show a clothing item, shoes, or an accessory'
        },
        category: { type: 'string', enum: CATEGORIES },
        item_type: {
            type: 'string',
            enum: ['', ...ALL_TYPES],
            description: 'The most specific type that belongs to the category, or empty if none fits'
        },
        colors: {
            type: 'array',
            items: { type: 'string', enum: COLOR_VALUES },
            description: 'Every clearly visible color of the item itself, not the background'
        },
        style: { type: 'string', enum: ['', ...STYLES], description: 'Empty if no style fits' },
        details: {
            type: 'string',
            description: 'Short description of distinguishing features, under 60 characters'
        }
    },
    required: ['is_clothing', 'category', 'item_type', 'colors', 'style', 'details'],
    additionalProperties: false
};

const TAG_INSTRUCTIONS = 'You help people catalog the clothes they own. You will see a photo of one '
    + 'clothing item, pair of shoes, or accessory. Describe only that item. For details, name what '
    + 'makes it recognizable, like "puff sleeves, cropped" or "cable knit, oversized". Do not repeat '
    + 'its colors or type in details, and do not mention brands unless a logo is clearly visible.';

// The longest details the item form accepts (see validateClothingItem.js)
const MAX_DETAILS_LENGTH = 200;

// Turn the model's answer into values the item form accepts. The answer is never
// trusted as is: anything that isn't in the app's lists is dropped.
// Returns null if the photo doesn't show clothing.
function cleanSuggestedTags(raw) {
    if (!raw || typeof raw !== 'object' || raw.is_clothing === false || !CATEGORIES.includes(raw.category)) {
        return null;
    }

    const colors = Array.isArray(raw.colors) ? raw.colors : [];
    const details = typeof raw.details === 'string' ? raw.details.replace(/\s+/g, ' ').trim() : '';

    return {
        category: raw.category,
        // a type from another category (like socks for a top) is dropped
        item_type: TYPES[raw.category].includes(raw.item_type) ? raw.item_type : '',
        // in the same order as the form's swatches, without duplicates
        colors: COLOR_VALUES.filter(c => colors.includes(c)),
        style: STYLES.includes(raw.style) ? raw.style : '',
        details: details.slice(0, MAX_DETAILS_LENGTH)
    };
}

// Suggest item form values for a photo ({ data: Buffer, type }) using ai (src/ai/index.js).
// Returns null if the photo doesn't show clothing.
async function suggestTags(ai, photo) {
    const raw = await ai.generateJson({
        instructions: TAG_INSTRUCTIONS,
        prompt: 'Describe the item in this photo.',
        image: photo,
        schema: TAG_SCHEMA
    });
    return cleanSuggestedTags(raw);
}

module.exports = { suggestTags, cleanSuggestedTags, TAG_SCHEMA };
