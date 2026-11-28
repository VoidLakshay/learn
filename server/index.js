import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const FILE = path.join(DATA_DIR, "state.json");
const DIST = path.join(__dirname, "..", "client", "dist");
const PORT = process.env.PORT || 5000;

fs.mkdirSync(DATA_DIR, { recursive: true });

const EMPTY = { days: {}, items: {}, apps: [], reviews: {}, trackers: {}, updatedAt: null };

function read() {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return { ...EMPTY };
  }
}

// atomic write: write to temp file, then rename
function write(state) {
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 1));
  fs.renameSync(tmp, FILE);
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true })); // open so the host's health check works

// Optional password lock for public deployments: set APP_PASSWORD and the browser asks for it (any username).
const PASS = process.env.APP_PASSWORD;
if (PASS) {
  const want = Buffer.from(PASS);
  app.use((req, res, next) => {
    const [type, token] = (req.headers.authorization || "").split(" ");
    if (type === "Basic" && token) {
      const decoded = Buffer.from(token, "base64").toString();
      const got = Buffer.from(decoded.slice(decoded.indexOf(":") + 1));
      if (got.length === want.length && crypto.timingSafeEqual(got, want)) return next();
    }
    res.set("WWW-Authenticate", 'Basic realm="Learning Hub"').status(401).send("Password required");
  });
}

app.get("/api/state", (_req, res) => res.json(read()));

app.put("/api/state", (req, res) => {
  const b = req.body;
  if (!b || typeof b !== "object" || typeof b.days !== "object" || typeof b.items !== "object") {
    return res.status(400).json({ error: "Invalid state" });
  }
  const next = {
    days: b.days,
    items: b.items,
    apps: Array.isArray(b.apps) ? b.apps : [],
    reviews: b.reviews && typeof b.reviews === "object" ? b.reviews : {},
    trackers: b.trackers && typeof b.trackers === "object" ? b.trackers : {},
    updatedAt: new Date().toISOString(),
  };
  write(next);
  res.json({ ok: true, updatedAt: next.updatedAt });
});

// whiteboard scenes (Excalidraw), one JSON file per board id
const BOARDS = path.join(DATA_DIR, "boards");
fs.mkdirSync(BOARDS, { recursive: true });
const boardFile = (id) => (/^[a-z0-9]{1,16}$/.test(id) ? path.join(BOARDS, id + ".json") : null);

app.get("/api/boards/:id", (req, res) => {
  const f = boardFile(req.params.id);
  if (!f) return res.status(400).json({ error: "Bad id" });
  try { res.json(JSON.parse(fs.readFileSync(f, "utf8"))); } catch { res.json(null); }
});

app.put("/api/boards/:id", (req, res) => {
  const f = boardFile(req.params.id);
  if (!f) return res.status(400).json({ error: "Bad id" });
  if (!req.body || !Array.isArray(req.body.elements)) return res.status(400).json({ error: "Invalid scene" });
  const tmp = f + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify({ elements: req.body.elements, appState: req.body.appState || {}, updatedAt: new Date().toISOString() }));
  fs.renameSync(tmp, f);
  res.json({ ok: true });
});

// serve the built client in production
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(DIST, "index.html")));
}

app.listen(PORT, () => console.log(`Learning Hub API on http://localhost:${PORT}`));
