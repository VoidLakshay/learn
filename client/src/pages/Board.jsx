import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useStore, TRACKS } from "../store.jsx";
import { hash } from "../data/content.js";

const Canvas = lazy(() => import("../components/Canvas.jsx"));

const LS = (id) => "lh.board." + id;
const pad = (n) => String(n).padStart(2, "0");

function useTimer() {
  const [minutes, setMinutes] = useState(40);
  const [left, setLeft] = useState(40 * 60);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setLeft((s) => (s <= 1 ? (setRunning(false), 0) : s - 1)), 1000);
    return () => clearInterval(t);
  }, [running]);
  const pick = (m) => { setMinutes(m); setLeft(m * 60); setRunning(false); };
  return { minutes, left, running, pick, toggle: () => setRunning((r) => !r), reset: () => { setLeft(minutes * 60); setRunning(false); } };
}

export default function Board() {
  const { id: raw } = useParams();
  const itemId = decodeURIComponent(raw);
  const bid = hash(itemId);
  const found = TRACKS.flatMap((t) => t.items.map((it) => ({ ...it, track: t }))).find((it) => it.id === itemId);
  const title = found?.title || (itemId === "scratch" ? "Scratch whiteboard" : itemId);
  const { state, setItem } = useStore();
  const item = state.items[itemId] || {};
  const timer = useTimer();
  const [scene, setScene] = useState(undefined); // undefined = loading, null = empty
  const [full, setFull] = useState(false);
  const [saved, setSaved] = useState("");
  const dark = document.documentElement.dataset.theme === "dark" || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
  const saveTimer = useRef(null);

  // load: local first, then server if nothing local
  useEffect(() => {
    let cancelled = false;
    let local = null;
    try { local = JSON.parse(localStorage.getItem(LS(bid))); } catch {}
    if (local) { setScene(local); return; }
    fetch(`/api/boards/${bid}`).then((r) => r.json()).then((s) => !cancelled && setScene(s)).catch(() => !cancelled && setScene(null));
    return () => { cancelled = true; };
  }, [bid]);

  const onChange = useCallback((elements, appState) => {
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const els = elements.filter((e) => !e.isDeleted);
      const data = { elements: els, appState: { viewBackgroundColor: appState.viewBackgroundColor } };
      try { localStorage.setItem(LS(bid), JSON.stringify(data)); } catch {}
      fetch(`/api/boards/${bid}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
        .then((r) => setSaved(r.ok ? "Saved" : "Saved locally")).catch(() => setSaved("Saved locally"));
    }, 800);
  }, [bid]);

  useEffect(() => () => clearTimeout(saveTimer.current), []);

  const st = item.status || "todo";
  const mm = pad(Math.floor(timer.left / 60)), ss = pad(timer.left % 60);

  return (
    <>
      <Link className="mute small" to={found ? `/track/${found.track.id}` : "/"}>← {found ? found.track.name : "Hub"}</Link>
      <h1 style={{ marginTop: 6 }}>{title}</h1>
      {found?.group && <p className="mute small">{found.group}</p>}

      <div className="card board-bar">
        <div className="row" style={{ flexWrap: "wrap" }}>
          <div className="timer mono">{mm}:{ss}</div>
          <div className="seg">
            {[20, 40, 60].map((m) => <button key={m} className={timer.minutes === m ? "on" : ""} onClick={() => timer.pick(m)}>{m} min</button>)}
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn" onClick={timer.toggle}>{timer.running ? "Pause" : "Start"}</button>
            <button className="btn ghost" onClick={timer.reset}>Reset</button>
          </div>
          {timer.left === 0 && <span className="chip">Time's up</span>}
          <div className="seg">
            {[["todo", "To do"], ["doing", "In progress"], ["done", "Done"]].map(([k, l]) => (
              <button key={k} className={st === k ? "on" : ""} onClick={() => setItem(itemId, { status: k })}>{l}</button>
            ))}
          </div>
        </div>
      </div>

      <div className={"board-wrap" + (full ? " full" : "")}>
        <div className="board-tools">
          <span className="small mute">{saved}</span>
          <button className="link" onClick={() => setFull(!full)}>{full ? "Exit full screen" : "Full screen"}</button>
        </div>
        {scene === undefined ? <p className="mute" style={{ padding: 16 }}>Loading whiteboard…</p> : (
          <Suspense fallback={<p className="mute" style={{ padding: 16 }}>Loading Excalidraw…</p>}>
            <Canvas initial={scene ? { elements: scene.elements, appState: scene.appState, scrollToContent: true } : null} onChange={onChange} theme={dark ? "dark" : "light"} />
          </Suspense>
        )}
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3 style={{ marginBottom: 6 }}>Notes</h3>
        <textarea placeholder="Requirements, estimates, trade-offs, what you would improve…" value={item.note || ""} onChange={(e) => setItem(itemId, { note: e.target.value })} />
      </div>
    </>
  );
}
