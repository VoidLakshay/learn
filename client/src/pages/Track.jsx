import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useStore, TRACKS, trackStats } from "../store.jsx";
import { hash } from "../data/content.js";

const hasBoard = (id) => { try { return !!localStorage.getItem("lh.board." + hash(id)); } catch { return false; } };
const STATUS = [["todo", "To do"], ["doing", "In progress"], ["done", "Done"]];

export default function Track() {
  const { id } = useParams();
  const track = TRACKS.find((t) => t.id === id);
  const { state, setItem } = useStore();
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);

  const groups = useMemo(() => {
    if (!track) return [];
    const map = new Map();
    track.items.forEach((it) => {
      const g = it.group || "";
      if (!map.has(g)) map.set(g, []);
      map.get(g).push(it);
    });
    return [...map.entries()];
  }, [track]);

  if (!track) return <p>Track not found. <Link to="/">Back</Link></p>;
  const s = trackStats(state, track);
  const statusOf = (it) => state.items[it.id]?.status || "todo";
  const match = (it) => (filter === "all" || statusOf(it) === filter) && it.title.toLowerCase().includes(q.toLowerCase());

  return (
    <>
      <Link className="mute small" to="/">← Hub</Link>
      <h1 style={{ marginTop: 6 }}>{track.name}</h1>
      <p className="mute">{track.desc}</p>
      <div className="card">
        <div className="bar" style={{ marginBottom: 6 }}><i style={{ width: (s.total ? (s.done / s.total) * 100 : 0) + "%" }} /></div>
        <div className="row small mono mute"><span>{s.done}/{s.total} done</span><span>{s.doing} in progress</span></div>
      </div>

      <div className="toolbar">
        <input className="input" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {[["all", "All"], ...STATUS].map(([k, l]) => (
            <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
      </div>

      {groups.map(([g, items]) => {
        const visible = items.filter(match);
        if (!visible.length) return null;
        const gd = items.filter((i) => statusOf(i) === "done").length;
        return (
          <section key={g || "all"}>
            {g && <div className="week">{g} <span>· {gd}/{items.length}</span></div>}
            {visible.map((it) => {
              const st = statusOf(it);
              const note = state.items[it.id]?.note || "";
              return (
                <div key={it.id} className={"item " + st}>
                  <div className="row" style={{ gap: 10 }}>
                    <button
                      className={"check " + st}
                      title="Click to cycle status"
                      onClick={() => setItem(it.id, { status: st === "todo" ? "doing" : st === "doing" ? "done" : "todo" })}
                    >{st === "done" ? "✓" : st === "doing" ? "…" : ""}</button>
                    <span className="grow">{it.title}{it.day && <span className="mono small mute"> · Day {it.day}</span>}{it.sub && <span className="sub">{it.sub}</span>}</span>
                    <Link className="link" to={`/board/${encodeURIComponent(it.id)}`}>{hasBoard(it.id) ? "board ●" : "board"}</Link>
                    <button className="link" onClick={() => setOpen(open === it.id ? null : it.id)}>{note ? "note ●" : "note"}</button>
                  </div>
                  {open === it.id && (
                    <textarea
                      autoFocus placeholder={track.notes ? "Approach, pattern, complexity, mistakes…" : "Notes, takeaways, links…"}
                      value={note} onChange={(e) => setItem(it.id, { note: e.target.value })}
                    />
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
    </>
  );
}
