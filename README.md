# Rover

**AI-powered DeFi savings co-pilot built on YO Protocol.**

Rover is a conversational agent that helps users discover, deposit into, and manage yield-bearing vaults across Ethereum, Base, and Arbitrum — using natural language. It abstracts away wallet complexity through smart accounts, session keys, and gasless transactions.

---

## What it does

- **Chat-driven DeFi** — ask Rover to find the best yield, deposit funds, or check your positions in plain English
- **Smart accounts** — ZeroDev Kernel v3.1 smart accounts with ERC-4337, no raw private key handling
- **Gasless transactions** — Pimlico paymaster covers gas on supported chains
- **Session keys** — one-time approval lets Rover execute future transactions without repeated wallet popups
- **Multi-chain** — Ethereum mainnet, Base, Arbitrum
- **Real-time streaming** — AI responses stream token-by-token via SSE

---

## Stack

| Layer             | Technology                                         |
| ----------------- | -------------------------------------------------- |
| Frontend          | Next.js 16 (App Router), Tailwind CSS 4, shadcn/ui |
| Backend           | Hono on Bun, PostgreSQL, Drizzle ORM               |
| AI                | Claude Sonnet 4 (Anthropic), tool-use agent        |
| Auth              | Privy (embedded wallets + external wallets)        |
| Smart accounts    | ZeroDev SDK (Kernel v3.1, EntryPoint 0.7)          |
| Bundler/Paymaster | Pimlico                                            |
| Yield             | YO Protocol SDK                                    |
| State             | Zustand                                            |

---

## Project structure

```
rover/
├── server/          # Hono API server (Bun)
│   ├── src/
│   │   ├── routes/  # auth, chat, session-keys, transactions
│   │   ├── llm/     # Claude agent + tool definitions
│   │   ├── services/# ZeroDev, Pimlico, YO Protocol integrations
│   │   └── db/      # Drizzle schema + client
│   └── drizzle/     # Migration files
└── web/             # Next.js frontend
    └── src/
        ├── app/     # App Router pages (landing + /app)
        ├── components/
        └── lib/     # API client, stores, utilities
```

---

## Local development

### Prerequisites

- [Bun](https://bun.sh) v1.1+
- PostgreSQL (Docker recommended)
- Accounts: Privy, Anthropic, Alchemy, Pimlico, ZeroDev, LI.FI

### Setup

```bash
# Install dependencies
bun install

# Configure environment variables
cp server/.env.example server/.env
cp web/.env.example web/.env.local
# Fill in both files with your keys

# Start PostgreSQL (Docker)
docker run -d --name rover-db \
  -e POSTGRES_DB=rover \
  -e POSTGRES_USER=rover \
  -e POSTGRES_PASSWORD=rover \
  -p 5432:5432 postgres:16

# Run database migrations
cd server && bun drizzle-kit migrate && cd ..

# Start both server and frontend
bun dev
```

Server runs at `http://localhost:4000`, frontend at `http://localhost:3000`.

---

## Deployment

| Service    | Platform                  |
| ---------- | ------------------------- |
| Frontend   | Vercel (root: `web/`)     |
| API server | Railway (root: `server/`) |
| Database   | Railway PostgreSQL        |

**Required environment variables are documented in:**

- [`server/.env.example`](server/.env.example)
- [`web/.env.example`](web/.env.example)

After deploying the server, run migrations once via Railway shell:

```bash
bun drizzle-kit migrate
```

---

## License

Source available — view only. See [LICENSE](LICENSE) for details.
