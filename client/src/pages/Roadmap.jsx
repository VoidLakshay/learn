import { Link } from "react-router-dom";
import { PLAN } from "../data/roadmap.js";
import { useStore, dayProgress, TOTAL_DAYS, phaseOf } from "../store.jsx";

export default function Roadmap() {
  const { state } = useStore();
  let wk = 0;
  return (
    <>
      <h1>Roadmap</h1>
      <p className="mute">{TOTAL_DAYS} sessions across {PLAN.phases.length} phases. Open the first unfinished day and work through it.</p>
      {PLAN.phases.map((ph) => {
        const total = ph.range[1] - ph.range[0] + 1;
        let c = 0;
        for (let n = ph.range[0]; n <= ph.range[1]; n++) if (state.days[n]?.done) c++;
        return (
          <div key={ph.n} className="card" style={{ marginBottom: 8 }}>
            <div className="row small"><b>{ph.name}</b><span className="mono mute">Day {ph.range[0]}–{ph.range[1]} · {c}/{total}</span></div>
            <div className="bar" style={{ marginTop: 6 }}><i style={{ width: (c / total) * 100 + "%" }} /></div>
          </div>
        );
      })}
      {PLAN.days.map((r) => {
        const head = r[1] !== wk ? (wk = r[1], <div className="week">Week {wk} · Phase {phaseOf(r[0])}</div>) : null;
        const p = dayProgress(state, r[0]);
        return (
          <div key={r[0]}>
            {head}
            <Link className={"dayrow " + (state.days[r[0]]?.done ? "done" : "")} to={`/day/${r[0]}`}>
              <span className="no">Day {r[0]}</span>
              <span className="f">{r[3] ? "Milestone: " + r[3] : r[2]}</span>
              <span className="mono small mute">{p.done}/{p.total}</span>
            </Link>
          </div>
        );
      })}
    </>
  );
}
