import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useStore } from "../store.jsx";
import { TRACKER_DEFS } from "../data/notion/index.js";

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

function Field({ f, value, onChange }) {
  const v = value ?? "";
  if (f.type === "select")
    return (
      <select className="input" value={v} onChange={(e) => onChange(e.target.value)}>
        <option value="">{f.name}…</option>
        {f.options.map((o) => <option key={o}>{o}</option>)}
      </select>
    );
  const type = f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "url" ? "url" : "text";
  return <input className="input" type={type} placeholder={f.name} title={f.name} value={v} onChange={(e) => onChange(e.target.value)} />;
}

export default function TableTracker() {
  const { key } = useParams();
  const def = TRACKER_DEFS[key];
  const { state, update } = useStore();
  const [form, setForm] = useState({});
  const [edit, setEdit] = useState(null);
  const [filter, setFilter] = useState("All");

  if (!def) return <p>Tracker not found. <Link to="/settings">Back</Link></p>;
  const rows = state.trackers?.[key] || [];
  const titleF = def.schema.find((f) => f.type === "title");
  const selects = def.schema.filter((f) => f.type === "select");
  const main = selects[0];
  const setRows = (fn) => update((s) => { s.trackers = s.trackers || {}; s.trackers[key] = fn(s.trackers[key] || []); return s; });

  const add = (e) => {
    e.preventDefault();
    if (!String(form[titleF.name] || "").trim()) return;
    setRows((r) => [{ id: uid(), ...form }, ...r]);
    setForm({});
  };
  const patch = (id, p) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const del = (id) => setRows((r) => r.filter((x) => x.id !== id));
  const shown = rows.filter((r) => !main || filter === "All" || r[main.name] === filter);

  return (
    <>
      <Link className="mute small" to="/settings">← More</Link>
      <h1 style={{ marginTop: 6 }}>{def.title}</h1>
      <p className="mute">{def.blurb}</p>

      {main && (
        <div className="grid">
          {main.options.map((o) => (
            <div key={o} className="card stat"><div className="n">{rows.filter((r) => r[main.name] === o).length}</div><div className="l">{o}</div></div>
          ))}
        </div>
      )}

      <form className="card form" onSubmit={add}>
        <h3>Add</h3>
        <div className="fgrid">
          {def.schema.map((f) => (
            <Field key={f.name} f={f} value={form[f.name]} onChange={(v) => setForm({ ...form, [f.name]: v })} />
          ))}
        </div>
        <button className="btn" type="submit">Add</button>
      </form>

      {main && (
        <div className="seg" style={{ marginBottom: 12 }}>
          {["All", ...main.options].map((o) => <button key={o} className={filter === o ? "on" : ""} onClick={() => setFilter(o)}>{o}</button>)}
        </div>
      )}

      {shown.length === 0 && <p className="mute">Nothing here yet.</p>}
      {shown.map((r) => (
        <div key={r.id} className="card app">
          <div className="row">
            <b>{r[titleF.name]}</b>
            <div className="row" style={{ gap: 8 }}>
              {main && (
                <select className="input sm" value={r[main.name] || ""} onChange={(e) => patch(r.id, { [main.name]: e.target.value })}>
                  <option value="">{main.name}</option>
                  {main.options.map((o) => <option key={o}>{o}</option>)}
                </select>
              )}
              <button className="link" onClick={() => setEdit(edit === r.id ? null : r.id)}>{edit === r.id ? "close" : "edit"}</button>
              <button className="link" onClick={() => del(r.id)} aria-label="Delete">✕</button>
            </div>
          </div>
          {edit !== r.id && (
            <p className="mute small" style={{ margin: "6px 0 0" }}>
              {def.schema.filter((f) => f !== titleF && f !== main && r[f.name] !== undefined && r[f.name] !== "").map((f) => `${f.name}: ${r[f.name]}`).join(" · ")}
            </p>
          )}
          {edit === r.id && (
            <div className="fgrid" style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", marginTop: 10 }}>
              {def.schema.map((f) => (
                <Field key={f.name} f={f} value={r[f.name]} onChange={(v) => patch(r.id, { [f.name]: v })} />
              ))}
            </div>
          )}
        </div>
      ))}
    </>
  );
}
