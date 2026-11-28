import { Link, useNavigate } from "react-router-dom";
import { TRACKER_DEFS } from "../data/notion/index.js";
import { useStore, isoToday, TOTAL_DAYS } from "../store.jsx";

export default function Settings() {
  const { state, replaceAll, online } = useStore();
  const nav = useNavigate();

  const exp = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: "application/json" }));
    a.download = `learning-hub-backup-${isoToday()}.json`;
    a.click();
  };
  const imp = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try { const o = JSON.parse(rd.result); if (!o.days || !o.items) throw 0; replaceAll(o); nav("/"); }
      catch { alert("Invalid backup file"); }
    };
    rd.readAsText(f);
  };

  return (
    <>
      <h1>More</h1>
      <div className="tracks" style={{ marginBottom: 14 }}>
        {Object.entries(TRACKER_DEFS).map(([k, d]) => (
          <Link key={k} to={`/t/${k}`} className="card track" style={{ margin: 0 }}><h3>{d.title}</h3><p className="mute small">{d.blurb}</p></Link>
        ))}
        <Link to="/board/scratch" className="card track" style={{ margin: 0 }}><h3>Scratch whiteboard</h3><p className="mute small">A free Excalidraw canvas for quick diagrams.</p></Link>
        <Link to="/reviews" className="card track" style={{ margin: 0 }}><h3>Weekly Reviews</h3><p className="mute small">Wins, misses and next week's plan.</p></Link>
      </div>
      <div className="card">
        <h3>Storage</h3>
        <p className="mute small">{online ? "Connected to the Node server. Progress is saved in server/data/state.json and mirrored in this browser." : "Server is offline. Progress is saved in this browser only and will sync when the server is back."}</p>
      </div>
      <div className="card">
        <h3>Backup</h3>
        <p className="mute small">Export a JSON backup or restore one.</p>
        <button className="btn" onClick={exp}>Export backup</button>{" "}
        <label className="btn ghost">Import<input type="file" accept=".json" hidden onChange={imp} /></label>
      </div>
      <div className="card">
        <h3>Jump to day</h3>
        <input className="input" style={{ maxWidth: 140 }} type="number" min="1" max={TOTAL_DAYS} placeholder={`1–${TOTAL_DAYS}`}
          onKeyDown={(e) => { if (e.key === "Enter") { const v = +e.target.value; if (v >= 1 && v <= TOTAL_DAYS) nav(`/day/${v}`); } }} />
      </div>
      <div className="card">
        <h3>Reset</h3>
        <p className="mute small">Erases all progress, notes, applications and reviews.</p>
        <button className="btn ghost" onClick={() => { if (confirm("Erase everything?")) { replaceAll({ days: {}, items: {}, apps: [], reviews: {} }); nav("/"); } }}>Reset everything</button>
      </div>
    </>
  );
}
