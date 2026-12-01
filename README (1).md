# Neon Monopoly

A dark, liquid-glass inspired browser tabletop for playing a shared property game with friends. The frontend is plain HTML, CSS, and JavaScript; a Node.js server owns the room state and broadcasts updates to every connected browser using Server-Sent Events.

## Run locally

Requires Node.js 22 or newer. The game server has no third-party runtime packages; the Railway infrastructure authoring file uses the Railway SDK as a development dependency.

```sh
node server.js
```

Open [http://localhost:3000](http://localhost:3000). Set `PORT`, `HOST`, or `DATA_DIR` to override the defaults. `pnpm dev` starts the server in watch mode if pnpm is installed.

## Play with friends

1. Create a public or password-protected room.
2. Share the five-character room code or invite link.
3. Friends open the link on their own devices, enter the room password if needed, and take a seat.
4. The host starts once at least two players have joined.

Each seat gets a private random session token. Tokens are stored in the browser and only their hashes are kept in the room data. Game actions are validated by the server; clients cannot choose dice results or directly edit money, ownership, or positions. Room snapshots update live through SSE, and reconnecting with the same browser identity restores the seat.

## Current gameplay

Implemented rules include the 40-space classic board, 2–8 seats, configurable starting cash, server-generated dice, movement and GO payments, doubles, jail, purchasable properties, property and railroad and utility rent, color-set rent, auctions, even construction, mortgages and redemption, Chance and Community Chest effects, trades, debt handling, bankruptcy, and a last-player-standing win state.

The interface includes home, public room search and filtering, room creation and joining, private invitations, room chat and event feed, mobile layouts, property inspection, trading, statistics, and settings. Sound is off by default, and reduced-motion preferences are respected.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP listening port; Railway supplies this automatically. |
| `HOST` | `0.0.0.0` | Listening interface. |
| `DATA_DIR` | `./data` | Directory for `rooms.json`. |

Never commit `.env` files or the runtime `data/` folder. `.env.example` lists the available settings.

## Railway

The included `.railway/railway.ts` uses Railway Infrastructure as Code to define a service, persistent volume, build and start commands, and `/health` check. Install the dev dependency with `pnpm install`, then use Railway CLI 5.42.1+ with `railway login`, `railway link`, and `railway config plan`. Review the plan before `railway config apply`; it creates a 1 GB volume and places the service in `us-west2`. Railway will provide `PORT`.

Room state is currently stored in a JSON file on the included persistent Railway Volume. This single-process file store is suitable for a small hosted playtest, not a multi-instance production service. PostgreSQL, database migrations, account login, and durable cross-device player profiles are not included yet.

## GitHub

This folder is self-contained and ready to become a repository root. It includes the dependency manifest and lockfile, `.gitignore`, `.env.example`, tests, and Railway configuration. No remote repository is configured or published from this workspace.

## Verification

```sh
node --check server.js
node --check game.js
node --check public/app.js
node --test
```

The automated tests exercise room startup, shared-state redaction, authoritative movement and purchases, rent, auctions, even building, trades, and turn validation. A local HTTP integration check also exercised room creation, joining, private-room access, session-token rejection, and game startup.

## Remaining production work

This is a working multiplayer game foundation, not yet the full production scope in the original brief. The remaining work includes PostgreSQL-backed persistence and migrations; registered accounts and cross-device player profiles; official rule edge cases such as timed turns and mortgaged-deed trade rules; counteroffers; synchronized friend presence/invitations and moderation; richer sound controls; original 3D character and token art; browser-based multi-device QA; and a production deployment with a verified public URL. Finished-game statistics are currently saved only in the local browser.
