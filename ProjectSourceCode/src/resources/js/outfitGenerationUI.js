document.addEventListener('DOMContentLoaded', () => {
    const generateButton = document.getElementById('generateOutfitsButton');
    const promptInput = document.getElementById('outfitPrompt');
    const status = document.getElementById('outfitGenerationStatus');
    const resultsContainer = document.getElementById('generatedOutfits');

    // This script is only used on the Saved Outfits page.
    // If AI is disabled, the generator elements won't exist.
    if (!generateButton || !promptInput || !status || !resultsContainer) {
        return;
    }

    generateButton.addEventListener('click', async () => {
        const prompt = promptInput.value.trim();

        if (!prompt) {
            status.textContent = 'Please describe the outfit you want.';
            return;
        }

        if (prompt.length > 500) {
            status.textContent = 'Your description must be 500 characters or fewer.';
            return;
        }

        generateButton.disabled = true;
        status.textContent = 'Generating outfit suggestions...';
        resultsContainer.replaceChildren();

        try {
            const response = await fetch('/outfits/generate', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ prompt })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || 'Could not generate outfit suggestions.'
                );
            }

            status.textContent =
                `Successfully generated ${data.outfits.length} outfit suggestions.`;

            data.outfits.forEach(outfit => {
                const column = document.createElement('div');
                column.className = 'col';

                const card = document.createElement('div');
                card.className = 'card h-100';

                const cardBody = document.createElement('div');
                cardBody.className = 'card-body';

                const title = document.createElement('h3');
                title.className = 'h5';
                title.textContent = outfit.name;

                const description = document.createElement('p');
                description.className = 'text-muted';
                description.textContent = outfit.description;

                const itemsContainer = document.createElement('div');
                itemsContainer.className = 'd-flex flex-wrap gap-3';

                outfit.items.forEach(item => {
                    const itemContainer = document.createElement('div');
                    itemContainer.className = 'text-center';

                    if (item.imageUrl) {
                        const image = document.createElement('img');
                        image.src = item.imageUrl;
                        image.alt = `Photo of ${item.name}`;
                        image.className = 'img-fluid rounded';
                        image.style.width = '110px';
                        image.style.height = '110px';
                        image.style.objectFit = 'contain';
                        image.style.backgroundColor = 'white';
                        image.loading = 'lazy';

                        itemContainer.appendChild(image);
                    }

                    const itemName = document.createElement('p');
                    itemName.className = 'small mt-1 mb-0';
                    itemName.textContent = item.name;

                    itemContainer.appendChild(itemName);
                    itemsContainer.appendChild(itemContainer);
                });

                const params = new URLSearchParams();

                params.set('name', outfit.name);
                params.set('description', outfit.description);

                outfit.item_ids.forEach(itemId => {
                    params.append('item_ids', itemId);
                });

                const useButton = document.createElement('a');
                useButton.href = `/outfits/new?${params.toString()}`;
                useButton.className = 'btn btn-primary btn-sm mt-3';
                useButton.textContent = 'Use This Outfit';

                cardBody.append(title, description, itemsContainer, useButton);
                card.appendChild(cardBody);
                column.appendChild(card);
                resultsContainer.appendChild(column);
            });
        } catch (error) {
            console.error('Outfit generation error:', error);
            status.textContent = error.message;
        } finally {
            generateButton.disabled = false;
        }
    });
});
