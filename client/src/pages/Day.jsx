import { Link, useNavigate, useParams } from "react-router-dom";
import { useStore, tasksFor, dayRow, dayProgress, phaseOf, dayType, isoToday, TOTAL_DAYS } from "../store.jsx";

export default function Day() {
  const params = useParams();
  const nav = useNavigate();
  const n = Math.max(1, Math.min(TOTAL_DAYS, parseInt(params.n, 10) || 1));
  const { state, toggleTask, setDay } = useStore();
  const r = dayRow(n);
  const d = state.days[n] || { tasks: {}, note: "", done: false };
  const tasks = tasksFor(n);
  const p = dayProgress(state, n);

  const toggleDone = () => {
    const next = !d.done;
    setDay(n, { done: next, doneOn: next ? isoToday() : null });
    if (next && n < TOTAL_DAYS) nav(`/day/${n + 1}`);
  };

  return (
    <>
      <div className="row">
        <Link className="btn ghost" style={{ visibility: n === 1 ? "hidden" : "visible" }} to={`/day/${n - 1}`}>← Day {n - 1}</Link>
        <Link className="btn ghost" style={{ visibility: n === TOTAL_DAYS ? "hidden" : "visible" }} to={`/day/${n + 1}`}>Day {n + 1} →</Link>
      </div>
      <h1 style={{ marginTop: 14 }}>Day {n}</h1>
      <p>
        <span className="chip">Phase {phaseOf(n)}</span>
        <span className="chip">Week {r[1]}</span>
        <span className="chip">{dayType(n)}</span>
      </p>
      {r[3] && <p>Milestone: <b>{r[3]}</b></p>}

      <div className="card">
        <div className="bar" style={{ marginBottom: 6 }}><i style={{ width: (p.done / p.total) * 100 + "%" }} /></div>
        <div className="mute small mono" style={{ marginBottom: 6 }}>{p.done} / {p.total} tasks</div>
        {tasks.map((t) => (
          <label key={t.id} className={"task " + (d.tasks?.[t.id] ? "on" : "")}>
            <input type="checkbox" checked={!!d.tasks?.[t.id]} onChange={() => toggleTask(n, t.id)} />
            <span className="t">
              <span className="tag">{t.tag}</span>
              {t.text}
              {t.outcome && <span className="outcome">Done when: {t.outcome}</span>}
            </span>
          </label>
        ))}
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 8 }}>Notes</h3>
        <textarea placeholder="3 priorities, takeaways, gaps…" value={d.note || ""} onChange={(e) => setDay(n, { note: e.target.value })} />
      </div>

      <button className={"btn " + (d.done ? "ghost" : "ok")} onClick={toggleDone}>
        {d.done ? "Mark as not done" : `Mark Day ${n} done ✓`}
      </button>
    </>
  );
}
