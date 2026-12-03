// Maximum number of outfits Gemini can return per request.
const MAX_OUTFITS = 3;

// Maximum length of a user's prompt.
const MAX_PROMPT_LENGTH = 500;

// Expected structure of Gemini's response.
const OUTFIT_SCHEMA = {
    type: 'object',
    properties: {
        outfits: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    name: {
                        type: 'string'
                    },
                    description: {
                        type: 'string'
                    },
                    item_ids: {
                        type: 'array',
                        items: {
                            type: 'integer'
                        }
                    }
                },
                required: ['name', 'description', 'item_ids'],
                additionalProperties: false
            }
        }
    },
    required: ['outfits'],
    additionalProperties: false
};

// Instructions that define Gemini's role as a personal stylist.
const OUTFIT_INSTRUCTIONS = `
You are a personal fashion stylist.

Your job is to create outfit recommendations using ONLY
the clothing items provided in the user's wardrobe.

Follow these rules:

1. Only select clothing items from the provided inventory.
2. Never invent clothing items or database IDs.
3. Consider the user's requested occasion, style,
   weather, and other preferences.
4. Choose items that complement each other in color,
   style, and overall appearance.
5. Consider the category and type of each clothing item.
6. A dress can serve as the main outfit instead of
   combining a separate top and bottom.
7. Include shoes when suitable and available.
8. Accessories and outerwear are optional.
9. Generate up to 3 distinct outfit recommendations.
10. Each outfit must contain at least 2 distinct items.
11. Never recommend the same combination of clothing items more than once.
12. Different combinations must contain different sets of item IDs, regardless of their order.
13. Return the exact database IDs of the selected items.
14. Explain briefly why each combination works.

If the user's request cannot be satisfied with their
available wardrobe, do not invent missing items.
`;

// Validate the user's prompt before sending it to Gemini.
function validatePrompt(prompt) {
    if (typeof prompt !== 'string' || !prompt.trim()) {
        throw new Error('Please enter an outfit description.');
    }

    const cleaned = prompt.trim();

    if (cleaned.length > MAX_PROMPT_LENGTH) {
        throw new Error(
            `Your prompt must be ${MAX_PROMPT_LENGTH} characters or fewer.`
        );
    }

    return cleaned;
}

// Prepare clothing data for Gemini.
// Never send image_data or unnecessary user information.
function prepareWardrobe(wardrobe) {
    if (!Array.isArray(wardrobe) || wardrobe.length === 0) {
        throw new Error('Your wardrobe is empty. Add clothing items first.');
    }

    return wardrobe.map(item => {
        if (
            !item ||
            !Number.isSafeInteger(Number(item.item_id))
        ) {
            throw new Error('Your wardrobe contains an invalid clothing item.');
        }

        return {
            item_id: Number(item.item_id),
            name: item.name,
            category: item.category,
            item_type: item.item_type || null,
            colors: Array.isArray(item.colors) ? item.colors : [],
            style: item.style || null,
            details: item.details || null
        };
    });
}

// Validate Gemini's response against the actual wardrobe.
function validateOutfits(raw, wardrobe) {
    if (!raw || !Array.isArray(raw.outfits)) {
        throw new Error('Gemini returned an invalid outfit response.');
    }

    if (raw.outfits.length === 0) {
        throw new Error('No suitable outfits could be generated.');
    }

    const inventoryIds = new Set(
        wardrobe.map(item => Number(item.item_id))
    );

    const outfits = raw.outfits.slice(0, MAX_OUTFITS);
    const seenCombinations = new Set();

    return outfits.map(outfit => {
        if (
            !outfit ||
            typeof outfit.name !== 'string' ||
            !outfit.name.trim() ||
            typeof outfit.description !== 'string' ||
            !Array.isArray(outfit.item_ids)
        ) {
            throw new Error('Gemini returned an invalid outfit.');
        }

        const ids = outfit.item_ids;

        if (
            ids.length < 2 ||
            ids.some(id =>
                !Number.isSafeInteger(id) ||
                !inventoryIds.has(id)
            ) ||
            new Set(ids).size !== ids.length
        ) {
            throw new Error(
                'Gemini selected invalid clothing items. Please try again.'
            );
        }

        // Treat combinations as identical even if the item order differs.
        const combinationKey = [...ids].sort((a, b) => a - b).join(',');

        if (seenCombinations.has(combinationKey)) {
            return null;
        }

        seenCombinations.add(combinationKey);


        return {
            name: outfit.name.trim().slice(0, 100),
            description: outfit.description.trim().slice(0, 500),
            item_ids: ids
        };
    }).filter(outfit => outfit !== null);
}

// Generate outfits from a user's prompt and wardrobe.
async function generateOutfits(ai, prompt, wardrobe) {
    if (!ai || !ai.enabled) {
        throw new Error('AI outfit generation is currently unavailable.');
    }

    const cleanedPrompt = validatePrompt(prompt);
    const clothing = prepareWardrobe(wardrobe);

    const raw = await ai.generateJson({
        instructions: OUTFIT_INSTRUCTIONS,
        prompt: `
User's outfit request:
${cleanedPrompt}

Available clothing inventory:
${JSON.stringify(clothing, null, 2)}

Generate up to ${MAX_OUTFITS} outfit recommendations.
Use only the provided item IDs.
`,
        schema: OUTFIT_SCHEMA
    });

    return validateOutfits(raw, wardrobe);
}

module.exports = {
    generateOutfits,
    validatePrompt,
    prepareWardrobe,
    validateOutfits,
    OUTFIT_SCHEMA
};
