![ReceptAPI](docs/readme/banner.webp)

# ReceptAPI

15,890 Swedish recipes as structured data, through a REST API and a public recipe site.

[receptapi.se](https://receptapi.se)

> This is the public version of the code. The recipe data, the scripts that collect it and the watermarking logic are kept in a private repository.

```bash
curl https://receptapi.se/api/v1/recipes/kladdkaka-i-mikro
```

You can try it without a key, up to 50 calls a day.

## What you get

- **Parsed ingredients.** "3 dl strösocker" becomes an amount, a unit and a normalised ingredient with a category.
- **Allergens** according to the EU's list of 14.
- **Steps with timers**, and amounts that scale with the number of servings.
- **OpenAPI specification** and `llms.txt` for AI agents.
- **API keys and plans**, paid through Stripe.

## Worth a look in the code

- **Harvest detection.** Scores each key on whether it behaves like an app or like someone copying the whole database. [`apps/web/lib/harvest.ts`](apps/web/lib/harvest.ts)
- **Ingredient parser.** Turns Swedish ingredient lines into amount, unit, name and note, including fractions, ranges and plurals. [`packages/pipeline/normalize/ingredient_parser.py`](packages/pipeline/normalize/ingredient_parser.py)

## Stack

| | |
|---|---|
| Web and API | Next.js 15, React 19, TypeScript |
| Data | PostgreSQL on Neon, Drizzle ORM |
| Ingredient parser | Python |
| Payments | Stripe |
| Monorepo | pnpm workspaces |

## Run it locally

You need Node.js 22 or later and pnpm. Copy the variables you need from [`.env.example`](.env.example).

```bash
pnpm install
pnpm dev
pnpm test
```

## Where things are

```
apps/web/           website and API
packages/db/        database schema and loading
packages/pipeline/  ingredient parser
```

The format for loading your own recipes is described in [packages/db/FORMAT.md](packages/db/FORMAT.md) (in Swedish).
