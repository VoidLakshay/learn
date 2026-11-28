import { useState } from "react";
import { PLAN } from "../data/roadmap.js";
import { WEEKLY_ROWS, REVIEW_QUESTIONS } from "../data/notion/index.js";
import { useStore, currentDay, dayRow } from "../store.jsx";

const weeks = WEEKLY_ROWS.length
  ? WEEKLY_ROWS.map((r) => ({ n: r["Week No"], label: r.Week, days: r.Days }))
  : [...new Set(PLAN.days.map((r) => r[1]))].map((n) => ({ n, label: `Week ${n}`, days: "" }));

export default function Reviews() {
  const { state, update } = useStore();
  const curWeek = dayRow(currentDay(state))[1];
  const [wk, setWk] = useState(curWeek);
  const rev = state.reviews?.[wk] || {};
  const set = (k, v) => update((s) => { s.reviews = { ...(s.reviews || {}), [wk]: { ...(s.reviews?.[wk] || {}), [k]: v } }; return s; });
  const info = weeks.find((w) => w.n === wk);

  return (
    <>
      <h1>Weekly Reviews</h1>
      <p className="mute">Fill the review on the recovery day at the end of each week.</p>
      <div className="seg wrap" style={{ marginBottom: 14 }}>
        {weeks.map((w) => {
          const filled = state.reviews?.[w.n] && Object.values(state.reviews[w.n]).some(Boolean);
          return <button key={w.n} className={(wk === w.n ? "on " : "") + (filled ? "filled" : "")} onClick={() => setWk(w.n)}>W{w.n}</button>;
        })}
      </div>
      <div className="card">
        <h3 style={{ marginBottom: 2 }}>{info?.label || `Week ${wk}`}</h3>
        {info?.days && <p className="mute small" style={{ marginTop: 0 }}>{info.days}</p>}
        {REVIEW_QUESTIONS.map((label, i) => (
          <div key={label} style={{ marginBottom: 12 }}>
            <label className="small mute">{label}</label>
            <textarea value={rev[i] || ""} onChange={(e) => set(i, e.target.value)} />
          </div>
        ))}
      </div>
    </>
  );
}
