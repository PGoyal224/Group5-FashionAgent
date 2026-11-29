CREATE TABLE IF NOT EXISTS users (
    user_id SERIAL PRIMARY KEY,
    username VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL
);

-- Clothing items in a user's wardrobe. Items are deleted along with their owner.
-- Uploaded photos are stored in the database (image_data) so they survive
-- redeploys on hosts whose disk is wiped on every deploy, like Render.
-- Allowed categories and styles must match src/clothingOptions.js.
CREATE TABLE IF NOT EXISTS clothing_items (
    item_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    -- generated from the colors and type (or category) every time the item is saved,
    -- e.g. "Navy Socks" (see generateItemName in src/clothingOptions.js)
    name VARCHAR(100) NOT NULL,
    category VARCHAR(20) NOT NULL
        CHECK (category IN ('tops', 'bottoms', 'dresses', 'outerwear', 'shoes', 'accessories')),
    -- optional type within the category, e.g. 'blouse' for tops (lists in src/clothingOptions.js)
    item_type VARCHAR(30),
    style VARCHAR(20)
        CHECK (style IN ('casual', 'formal', 'business', 'athletic', 'going out')),
    -- optional descriptors typed by the user, e.g. "puff sleeves, cropped"
    details VARCHAR(200),
    brand VARCHAR(100),
    -- what the user paid; exact decimal (not a float) so money adds up correctly
    price_paid NUMERIC(8, 2) CHECK (price_paid >= 0),
    image_data BYTEA,
    image_type VARCHAR(20)
        CHECK (image_type IN ('image/png', 'image/jpeg', 'image/webp')),
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    -- set when the item is edited; also used to make browsers reload a replaced photo
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    -- an image and its type are always saved together
    CHECK ((image_data IS NULL) = (image_type IS NULL))
);

-- Colors of each clothing item, one row per color, so an item can have several
-- (a white shirt with red flowers is both white and red).
-- Allowed colors must match src/clothingOptions.js.
CREATE TABLE IF NOT EXISTS clothing_item_colors (
    item_id INT NOT NULL REFERENCES clothing_items(item_id) ON DELETE CASCADE,
    color VARCHAR(20) NOT NULL
        CHECK (color IN ('black', 'white', 'gray', 'beige', 'brown', 'red', 'orange', 'yellow',
                         'green', 'blue', 'navy', 'purple', 'pink', 'gold', 'silver')),
    PRIMARY KEY (item_id, color)
);


--saved outfits for users.

CREATE TABLE IF NOT EXISTS outfits (
    outfit_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL CHECK (LENGTH(TRIM(name)) > 0),
    description TEXT,
    weather VARCHAR(50),
    occasion VARCHAR(100),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- for retreving a users saved outfits
    CREATE INDEX IF NOT EXISTS outfits_user_id_idx
    ON outfits(user_id);


--outfit relationships to include the owner's ID.

    CREATE UNIQUE INDEX IF NOT EXISTS outfits_id_user_id_idx
    ON outfits(outfit_id, user_id);

CREATE UNIQUE INDEX IF NOT EXISTS clothing_items_id_user_id_idx
    ON clothing_items(item_id, user_id);



-- Connect outfits to clothing items belonging to the same user.
    CREATE TABLE IF NOT EXISTS outfit_items (
    outfit_id INT NOT NULL,
    item_id INT NOT NULL,
    user_id INT NOT NULL,

    PRIMARY KEY (outfit_id, item_id),

    FOREIGN KEY (outfit_id, user_id)
        REFERENCES outfits(outfit_id, user_id)
        ON DELETE CASCADE,

    FOREIGN KEY (item_id, user_id)
        REFERENCES clothing_items(item_id, user_id)
        ON DELETE CASCADE
    );

-- Helps find outfit relationships when a clothing item is deleted.

CREATE INDEX IF NOT EXISTS outfit_items_item_id_idx
    ON outfit_items(item_id);


-- One row per AI request (e.g. photo suggestions), used to limit how many
-- requests each user can make per day. See recordAiRequest in src/app.js.
CREATE TABLE IF NOT EXISTS ai_requests (
    request_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    feature VARCHAR(30) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Helps count a user's requests in the last 24 hours
CREATE INDEX IF NOT EXISTS ai_requests_user_id_created_at_idx
    ON ai_requests(user_id, created_at);
