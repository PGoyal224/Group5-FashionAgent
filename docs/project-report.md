# Naxos Project Report

Draft — November 28, 2026

This draft describes the implementation in the current local checkout.
The team should review it against the final project report requirements
and update it with final results before submission.

## Project Overview

Naxos is Team 5's digital wardrobe and outfit planning website for CSCI 3308.
It helps users keep track of clothing they own and combine those items into
saved outfits. The goal is to make wardrobe organization and outfit planning
easier while encouraging users to make more use of their existing clothes.

The team consists of Prisha Goyal, Jaden Cohavi, Ethan Guirguis, Sofia Antal,
and Aryan Choudhary. Contributor information is in the [README](../README.md).

## Implemented Features

| Feature | Current behavior |
| --- | --- |
| Accounts | Register with password confirmation, log in, and log out |
| Dashboard and account | Display the signed-in user's username and clothing and outfit counts |
| Clothing inventory | Add, browse, filter, edit, and delete owned clothing |
| Clothing details | Save category, type, colors, style, details, brand, and price |
| Photos | Optionally upload PNG, JPEG, WebP, or HEIC photos up to 5 MB; convert HEIC to JPEG |
| Item names | Generate names from selected colors and clothing type or category |
| Saved outfits | Build, view, edit, and delete outfits using owned clothing |
| Outfit details | Save a name, description, weather label, and occasion label |

The [feature guides](features/README.md) explain how to use and test these
features. The original project description also proposes AI recommendations,
AI tagging, and wear tracking. Those are planned capabilities rather than
implemented features in the code reviewed for this draft. Weather and
occasion are saved labels, not a live weather integration.

## Application Architecture

Naxos uses a Node.js and Express server, Handlebars templates, Bootstrap,
and PostgreSQL. The browser submits forms to Express routes. The routes
validate input, read or update PostgreSQL using pg-promise, and render
HTML through Handlebars.

A typical outfit save follows these steps:

1. The signed-in user submits an outfit name and selected clothing IDs.
2. Express checks the session, validates the fields, and checks ownership.
3. A database transaction saves the outfit and its clothing relationships.
4. The app redirects to the saved outfits page, which reads the user's outfits.

| Location | Responsibility |
| --- | --- |
| `ProjectSourceCode/src/index.js` | Start the HTTP server on port 3000 |
| `ProjectSourceCode/src/app.js` | Configure middleware, sessions, views, and routes |
| `ProjectSourceCode/src/db.js` | Configure the PostgreSQL connection |
| `ProjectSourceCode/src/views` | Store layouts, partials, and page templates |
| `ProjectSourceCode/src/resources` | Store CSS, browser JavaScript, and images |
| `ProjectSourceCode/src/validateRegistration.js` | Validate registration fields |
| `ProjectSourceCode/src/validateClothingItem.js` | Validate clothing input and photo formats |
| `ProjectSourceCode/src/preparePhoto.js` | Prepare photos and convert HEIC to JPEG |
| `ProjectSourceCode/src/clothingOptions.js` | Define clothing choices and generated names |

The [architecture decision record](../ArchitectureDecisionRecord.md)
proposes Python for future AI integrations. The current application runs
through the JavaScript server; the proposed Python integration should not
be described as completed without implementation evidence.

## Database Design

The schema is defined in
[create.sql](../ProjectSourceCode/src/init_data/create.sql).

| Table | Purpose | Primary key |
| --- | --- | --- |
| `users` | Store usernames and password hashes | `user_id` |
| `clothing_items` | Store owned clothing, details, and optional photo data | `item_id` |
| `clothing_item_colors` | Store multiple colors for each clothing item | `(item_id, color)` |
| `outfits` | Store owned outfits and their descriptive fields | `outfit_id` |
| `outfit_items` | Connect outfits to selected clothing | `(outfit_id, item_id)` |

A user can own many clothing items and outfits. Clothing can have several
colors. Outfits and clothing have a many-to-many relationship through
`outfit_items`, allowing one outfit to contain multiple items and one item
to appear in multiple outfits.

Composite foreign keys on `(outfit_id, user_id)` and `(item_id, user_id)`
ensure that linked outfits and clothing belong to the same user. Unique
indexes on those parent column pairs support the foreign keys. The link
table's primary key prevents adding the same item twice to an outfit.

Deleting an outfit removes its links but keeps the clothing. Deleting a
clothing item removes its colors and outfit links but keeps the outfits.
Deleting a user removes their owned clothing and outfits through cascading
foreign keys. Clothing and outfit saves use transactions for related rows.

Photo bytes and their MIME types are stored together in PostgreSQL.
HEIC uploads are converted to JPEG. Prices use `NUMERIC(8, 2)` for exact
decimal storage.

## Authentication and Data Access

Registration hashes passwords with bcrypt before storing them. Login
compares the submitted password against the stored hash. Express sessions
track the signed-in user, and protected routes redirect signed-out users
to login. Logout destroys the session.

Inventory and outfit queries use the signed-in user's ID to restrict access.
Database ownership constraints provide an additional check for outfit links.
Input validation checks field lengths, allowed clothing choices, price
format, and photo size and format. Uploaded photo types are detected from
file contents rather than trusting the filename alone.

## Testing Approach

The project uses Mocha, Chai, and Chai HTTP. Unit tests check registration
validation, clothing validation, and generated item names. Integration tests
exercise registration, login, sessions, inventory operations, photo access,
and outfit operations. Database tests check ownership, duplicate outfit
links, and cascade deletion behavior.

Integration tests use a separate PostgreSQL database named
`fashion_agent_test` on localhost port 5433. Its Docker Compose service uses
temporary storage. Setup and commands are in the
[feature testing guide](features/README.md#prepare-automated-tests).

The [user acceptance testing plan](../MilestoneSubmissions/uat-plan.md)
contains manual scenarios for registration, clothing inventory, and outfit
creation. Its result fields are currently marked Not run. These are planned
checks, not evidence of completed user acceptance testing.

No new automated test run was performed while writing this report.
Before submission, record the final tested commit, environment, date,
passing and failing totals, and any unresolved failures. Review the UAT
steps against the final forms and record actual results and follow-ups.

## Local Setup and Deployment

The [README](../README.md#running-locally) describes dependency installation,
environment configuration, and starting the website with Docker Compose.
The normal development database uses persistent storage; the test database
is separate and temporary. Initialization scripts create tables in a fresh
database. Existing tables require migrations when their structure changes.

The team's documented deployment URL is
[Naxos on Render](https://group5-fashionagent.onrender.com/). The README
records a manual rebuild process coordinated with Jaden. The deployed
version and availability were not checked while preparing this draft.

## Remaining Report Work

- Check the required project report format and add any missing sections.
- Add final screenshots of the implemented features.
- Record the final automated test results and completed UAT outcomes.
- Confirm the deployed version and document any deployment changes.
- Have each team member review their contributions and add a short reflection.
- Update implemented and planned features to match the final submitted version.
