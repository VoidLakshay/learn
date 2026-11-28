# Learning Hub

A learning tracker built with React (Vite) and Node (Express).

## Tracks
AI / ML, ML Theory, DSA (NeetCode 150), System Design (backend + frontend), DDIA (1st and 2nd edition),
Technical Interview Prep, Go, Rust, Startup Research, Build a Product, Job Hunt.

Plus: a day-by-day Roadmap with daily checklists and notes, Applications tracker, Weekly Reviews,
streak / XP / badges, light and dark theme, and JSON backup.

## Run (development)
```
npm install
npm run dev
```
Web: http://localhost:5173 · API: http://localhost:5000

## Run (production)
```
npm run build
npm start
```
Open http://localhost:5000

## Data
Progress is saved to `server/data/state.json` through `GET/PUT /api/state` and mirrored in the browser's
localStorage. If the server is offline the app keeps working and syncs when it is back.

## Where the content lives
- `client/src/data/roadmap.js` day-by-day roadmap
- `client/src/data/tracks.js` tracks and topic lists (add new topics at the end of a list to keep saved progress)

## Deploy (Render, one web service)
- Build command: `npm install --include=dev && npm run build`
- Start command: `npm start`
- Environment: `APP_PASSWORD` = a password (the browser asks for it; username can be anything).
- Health check path: `/api/health` (stays open so Render can check it).

The free plan has no persistent disk, so `server/data/` is wiped on redeploy or sleep. The browser keeps its own
copy and re-uploads it when the server comes back, and Settings has Export backup. For permanent server storage
attach a Render disk mounted at `server/data`.
