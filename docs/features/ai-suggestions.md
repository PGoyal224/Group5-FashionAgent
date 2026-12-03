# AI Photo Suggestions

## Goal

Suggest a clothing item's category, type, colors, style, and details from its
photo, so users can add items quickly. Suggestions only fill in the form; the
user reviews them and saves as usual.

## Set up

AI features are off unless a provider and key are set. Without them, the app
works normally and the Suggest button is hidden.

1. Sign in at [Google AI Studio](https://aistudio.google.com) and choose
   **Get API key**. The free tier needs no billing.
2. From `ProjectSourceCode`, install Google's package: `npm install`.
3. Add to `ProjectSourceCode/.env` (see `.env.example`):

   ```sh
   AI_PROVIDER=gemini
   GEMINI_API_KEY=your_key
   ```

4. If your local database existed before this feature, add its new table
   (safe to run; it only creates what's missing):

   ```sh
   docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < src/init_data/create.sql
   ```

5. Recreate the website container so it reads the new settings:
   `docker compose up -d --force-recreate web`. (A plain `restart` keeps
   the old settings.)

On Render, add the same variables under the web service's **Environment**
settings.

Optional settings:

- `GEMINI_MODEL`: free-tier models to try, as one name or a comma-separated
  list (default `gemini-3.5-flash-lite,gemini-3.6-flash,gemini-3.1-flash-lite`).
  Free models are often briefly overloaded; when one is busy or out of free
  quota, the next one is tried. Compare daily limits at
  https://aistudio.google.com/rate-limit. Models marked Paid in AI Studio
  won't work on a free key.
- `AI_DAILY_LIMIT`: AI requests each user may make per 24 hours, across all
  AI features (default 20).

Things to know about the free tier:

- **Data use:** Google may use what's sent on the free tier to improve its
  products. Photos are only sent when a user clicks the Suggest button, and
  the form says so.
- **Shared limits:** Gemini's limits apply per Google Cloud project, not per
  key, and reset at midnight Pacific time. Use your own key for local
  development and a separate key for the Render site.

## How to use

1. Open Add Clothing Item and choose a photo, or edit an item with a photo.
2. Choose **Suggest details from photo**.
3. Review the filled-in category, type, colors, style, and details, then save.

Details are only filled in when the field is empty, so typed text is kept.

## Routes and database

| Route | Purpose |
| --- | --- |
| `POST /inventory/suggest-tags` | Return suggestions as JSON for an uploaded photo, or for the saved photo of an owned item (`item_id`) |

Responses: `200` with `suggestions`; `400` for a missing or unsupported
photo; `422` when the photo isn't clothing; `429` at the daily limit; `502`
or `503` when the AI is unavailable or turned off.

`ai_requests` stores one row per AI request (user, feature, time) to enforce
the daily limit. Nothing about the photo or answer is stored.

## Adding another AI feature

Features call `req.app.locals.ai`, never Gemini directly, so they work with
any provider (see `src/ai/index.js`):

```js
if (!await recordAiRequest(userId, 'outfits')) {
    // over the daily limit: respond with 429
}
const answer = await req.app.locals.ai.generateJson({
    instructions: '...',   // what the model's job is
    prompt: '...',         // this request, e.g. the user's items as text
    schema: OUTFIT_SCHEMA  // JSON Schema the answer must match
});
```

- Build schemas from `clothingOptions.js` so answers use the app's values.
- Always check the answer before using it, as `cleanSuggestedTags` does in
  `src/ai/tagging.js`, for example that item IDs belong to the user.
- In tests, set `app.locals.ai` to a fake (see `test/aiTagging.spec.js`) so
  no real requests are made.

To switch providers, add a provider file with the same `generateJson`
function (like `src/ai/gemini.js`) and choose it in `src/ai/index.js`.

## Manual checks

- With no key set, the Suggest button is hidden.
- With a key, add a photo of a top and get suggestions; check every field.
- Try a HEIC photo from an iPhone.
- Edit an item that has a photo and get suggestions without choosing a new one.
- Type details first, then get suggestions; your details should be kept.
- Try a photo that isn't clothing; a message should explain.
- Try `test/testClothingItems/tops/yellowBlouse.png` (7.2 MB). It's kept over
  the 5 MB limit on purpose, so the upload should be rejected.

## Automated tests

Complete the [test setup](README.md#prepare-automated-tests), then run from
`ProjectSourceCode`:

```sh
npx mocha --require ./test/setup.js --timeout 10000 test/aiTagging.spec.js
```

These tests use a fake AI provider and never call Gemini. They cover provider
setup, the request sent to Gemini, cleaning up answers, ownership of saved
photos, errors, and the daily limit.

## Implementation

- [Provider choice](../../ProjectSourceCode/src/ai/index.js)
- [Gemini](../../ProjectSourceCode/src/ai/gemini.js)
- [Tagging schema and cleanup](../../ProjectSourceCode/src/ai/tagging.js)
- [Route and daily limit](../../ProjectSourceCode/src/app.js)
- [Form button](../../ProjectSourceCode/src/views/pages/item-form.hbs)
