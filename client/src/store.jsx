import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { PLAN } from "./data/roadmap.js";
import { TRACKS } from "./data/tracks.js";
import { NOTION_DAYS } from "./data/notion/index.js";

const LS = "lh.state.v1";
const EMPTY = { days: {}, items: {}, apps: [], reviews: {}, trackers: {} };
const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

export const TOTAL_DAYS = PLAN.days.length;
export const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ---------- roadmap helpers ----------
export const dayRow = (n) => PLAN.days[n - 1];
export const isRecovery = (n) => n % 7 === 0;
export const phaseOf = (n) => PLAN.phases.find((p) => n >= p.range[0] && n <= p.range[1])?.n ?? PLAN.phases.length;

// "Work day" / "Long day" / "Recovery day" from the Notion page header
export const dayType = (n) => NOTION_DAYS[n]?.header?.split(" · ")[2] || (isRecovery(n) ? "Recovery day" : "Work day");

export function tasksFor(n) {
  const nd = NOTION_DAYS[n];
  if (nd?.tasks?.length) {
    return nd.tasks.map((t, i) => ({ id: "n" + i, tag: t.label, text: t.detail || "", outcome: t.outcome || "" }));
  }
  const r = dayRow(n);
  const list = [];
  r[2].split(" · ").forEach((seg, i) => {
    const m = seg.match(/^([^:]+):\s*(.*)$/);
    let tag = m ? m[1] : seg;
    let text = m ? m[2] : seg;
    if (/^(DSA|DDIA|Go|Rust)/.test(seg)) { tag = seg.split(" ")[0]; text = seg; }
    list.push({ id: "s" + i, tag, text });
  });
  if (!isRecovery(n)) list.unshift({ id: PLAN.work.id, tag: "Work", text: `${PLAN.work.label} — ${PLAN.work.note}` });
  PLAN.habits.forEach((h) => list.push({ id: h.id, tag: "Habit", text: `${h.label} — ${h.note}` }));
  if (isRecovery(n)) PLAN.recovery.forEach((h) => list.push({ id: h.id, tag: "Recovery", text: `${h.label} — ${h.note}` }));
  return list;
}

export function dayProgress(state, n) {
  const t = tasksFor(n);
  const d = state.days[n];
  const done = d ? t.filter((x) => d.tasks?.[x.id]).length : 0;
  return { done, total: t.length };
}

// ---------- provider ----------
export function StoreProvider({ children }) {
  const [state, setState] = useState(() => {
    try { const s = JSON.parse(localStorage.getItem(LS)); if (s?.days) return { ...EMPTY, ...s }; } catch {}
    return EMPTY;
  });
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const dirty = useRef(false);
  const timer = useRef(null);

  // initial load: server state wins if it exists and is newer
  useEffect(() => {
    fetch("/api/state")
      .then((r) => r.json())
      .then((srv) => {
        const hasSrv = srv && (Object.keys(srv.days || {}).length || Object.keys(srv.items || {}).length || (srv.apps || []).length);
        if (hasSrv) setState({ ...EMPTY, ...srv });
        else if (Object.keys(state.days).length || Object.keys(state.items).length) dirty.current = true; // push local up
        setOnline(true);
      })
      .catch(() => setOnline(false))
      .finally(() => setReady(true));
    // eslint-disable-next-line
  }, []);

  // persist: localStorage immediately, server debounced
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(LS, JSON.stringify(state)); } catch {}
    if (!dirty.current) { dirty.current = true; return; }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      fetch("/api/state", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) })
        .then((r) => setOnline(r.ok))
        .catch(() => setOnline(false));
    }, 500);
  }, [state, ready]);

  const update = useCallback((fn) => setState((s) => fn(structuredClone(s))), []);

  const api = {
    state, ready, online, update,
    setItem: (id, patch) => update((s) => { s.items[id] = { ...(s.items[id] || {}), ...patch }; return s; }),
    setDay: (n, patch) => update((s) => { s.days[n] = { tasks: {}, note: "", done: false, ...(s.days[n] || {}), ...patch }; return s; }),
    toggleTask: (n, id) => update((s) => {
      const d = (s.days[n] ||= { tasks: {}, note: "", done: false });
      d.tasks = { ...d.tasks, [id]: !d.tasks?.[id] };
      return s;
    }),
    replaceAll: (next) => { dirty.current = true; setState({ ...EMPTY, ...next }); },
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

// ---------- derived stats ----------
export function trackStats(state, track) {
  let done = 0, doing = 0;
  track.items.forEach((it) => {
    const st = state.items[it.id]?.status;
    if (st === "done") done++; else if (st === "doing") doing++;
  });
  return { done, doing, total: track.items.length };
}
export const daysDone = (s) => Object.values(s.days).filter((d) => d.done).length;
export function currentDay(s) {
  for (let n = 1; n <= TOTAL_DAYS; n++) if (!s.days[n]?.done) return n;
  return TOTAL_DAYS;
}
export function calcXp(s) {
  let x = 0;
  Object.values(s.days).forEach((d) => { x += Object.values(d.tasks || {}).filter(Boolean).length * 10; if (d.done) x += 50; });
  Object.values(s.items).forEach((i) => { if (i.status === "done") x += 15; });
  return x;
}
export function calcStreak(s) {
  const set = new Set(Object.values(s.days).filter((d) => d.done && d.doneOn).map((d) => d.doneOn));
  const d = new Date();
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  if (!set.has(iso(d))) d.setDate(d.getDate() - 1);
  let c = 0;
  while (set.has(iso(d))) { c++; d.setDate(d.getDate() - 1); }
  return c;
}
export { TRACKS };
