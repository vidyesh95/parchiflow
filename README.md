# ParchiFlow

ParchiFlow is a Next.js 16 application configured to start cleanly with a single Docker Compose command on port `3000` without requiring a `.env` file or secret API keys.

## Quick Start with Docker

Start the app with one command (no `.env` file required):

```bash
docker compose up --build
```

Then open [http://localhost:3000](http://localhost:3000).

To stop the container:

```bash
docker compose down
```

## Environment Variables & Optional AI Keys

The application starts and serves its main screen with zero environment configuration. Optional AI keys can be supplied when available:

1. Copy the template if you want local overrides:

    ```bash
    cp .env.example .env
    ```

2. Available variables in [`.env.example`](.env.example):

    | Variable               | Default      | Description                                            |
    | ---------------------- | ------------ | ------------------------------------------------------ |
    | `PORT`                 | `3000`       | Server port inside the container                       |
    | `NEXT_PUBLIC_APP_NAME` | `ParchiFlow` | Application display name                               |
    | `AI_PROVIDER`          | `auto`       | AI provider preference (`auto`, `openai`, or `gemini`) |
    | `OPENAI_API_KEY`       | unset        | Optional OpenAI API key                                |
    | `GEMINI_API_KEY`       | unset        | Optional Google Gemini API key                         |

When `OPENAI_API_KEY` and `GEMINI_API_KEY` are unset (or still placeholder strings), [`lib/env.ts`](lib/env.ts) and [`GET /api/health`](app/api/health/route.ts) report `"Key not set"` so AI-backed features can degrade cleanly instead of crashing at startup.

## Local Development

```bash
pnpm install
pnpm dev
```

Useful scripts:

- `pnpm build` — build the standalone production bundle
- `pnpm start` — start the production Next.js server
- `pnpm lint` — run `oxlint`
- `pnpm fmt:check` — verify formatting with `oxfmt`
