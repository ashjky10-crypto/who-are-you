# Who Are You?

A mobile-first, **landscape** real-time multiplayer social deduction party card game where every player uses their own phone and joins with a **6-character room code** or **QR code**.

> Created by **Raj, Gautham and Mayur**. Original art, rules, branding, and synthesized audio. No accounts, no voice chat, and no text chat (**No talking** rule!).

---

## Rules Summary

- **Players:** 4 to 9 Crewmates and **exactly 1 publicly known Imposter**.
- **Modes:**
  - **Friends Mode:** 1 non-playing human Host (max 11 in lobby). Can configure settings and remove a Crew power-up from anyone caught talking.
  - **Online Mode:** App acts as automatic Host (max 10 players).
- **Setup Order:**
  1. Crew chooses team power-ups (duplicates count towards limit).
  2. Imposter sees them for **exactly 1 second**.
  3. Imposter secretly chooses their power-ups (never shown to Crew).
  4. Server deals `N` unique colours, `N` cards each, `N` per Crewmate (never an instant win). If **Dumpster Dive** is chosen, **6 locked Dumpster cards** are dealt secretly (not counted in `N`).
- **Power-Up Limits (Host may adjust ±1):**
  - 4–6 Crewmates: Crew `4`, Imposter `2`
  - 7–8 Crewmates: Crew `5`, Imposter `2`
  - 9 Crewmates: Crew `6`, Imposter `3`
- **Turns & Passing:** Strictly one card at a time, in turn, to the next living Crewmate in the chosen direction (`Clockwise` or `Anticlockwise`). Random living Crewmate starts; **4s inactivity** auto-passes a random colour card.
- **Kills & Countdown:** 20s kill countdown (restarts only after a kill). Killed players become spectators and lose their power-ups (any locked Dumpster cards transfer to survivors). Host death colour rule: **Remove colour** or **Leave as junk** (redistributed round-robin starting with fewest cards).
- **Win Conditions:**
  - **Crew:** Instantly and automatically when **every** living Crewmate holds all `N` cards of their own colour (even while holding junk/Dumpster cards).
  - **Imposter:** When all Crewmates are eliminated.

### Power-Ups
- **Crew:** **Life** (max 4, auto-saves normal kill), **Curse** (max 4, +10s, no stacking, chains Imposter except Impending Death), **Quick Trade** (max 1, 2s/5s/7s free send to any Crewmate; `-2s` once total penalty if anyone ends with `> N` colour cards).
- **Imposter (1 each):** **Impending Death** (after 5s elapsed / ≤15s left, unstoppable), **Blind Out** (mix 2 random colour cards from 2 Crewmates), **Change Cards** (swap whole colour hands of 2 Crewmates), **Dumpster Dive** (usable after all other Imposter cards are spent; countdown keeps running and Imposter can kill at 0s; cleared when all 6 reach target).

---

## Local Setup

```bash
npm install
npm run dev
```

- Client (Vite): `http://localhost:5173`
- Server (Node + Socket.IO): `http://localhost:3001`

### Verification

```bash
npm test          # Vitest unit tests (19/19 passing)
npm run typecheck # Shared + Server + Client strict TypeScript checks
npm run build     # Builds client/dist & server/dist for production
```

> Dev-only bots are enabled **only** outside production (`NODE_ENV !== "production"` and `ENABLE_DEV_BOTS !== "false"`). They are completely disabled on Render / public builds.

---

## Deploying to Render (Single Node + Socket.IO Service)

1. Push this repository to GitHub (make sure `legacy-nextjs/` stays ignored via `.gitignore`).
2. Create a new **Blueprint** or **Web Service** on [Render](https://render.com) connected to the repo — [render.yaml](render.yaml) is already configured:
   - **Build Command:** `npm ci --include=dev && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
   - **Env Vars:** `NODE_ENV=production`, `ENABLE_DEV_BOTS=false`
3. Render serves both the built Vite frontend and Socket.IO WebSockets from a single HTTPS URL (enabling real rear-camera QR scanning on mobile phones!).
