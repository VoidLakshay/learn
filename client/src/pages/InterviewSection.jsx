import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useStore } from "../store.jsx";
import Md from "../components/Md.jsx";
import { RATINGS } from "./Interview.jsx";

export default function LibrarySection({ lib }) {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const sec = lib.map[id];
  const { state, setItem } = useStore();
  const [open, setOpen] = useState(() => (sp.get("q") ? Number(sp.get("q")) : null));
  const [level, setLevel] = useState("all");
  const [rate, setRate] = useState("all");
  const refs = useRef({});

  useEffect(() => {
    const n = Number(sp.get("q"));
    if (n) { setOpen(n); setTimeout(() => refs.current[n]?.scrollIntoView({ block: "start" }), 60); }
  }, [sp, id]);

  if (!sec) return <p>Section not found. <Link to={lib.base}>Back</Link></p>;
  const rating = (q) => state.items[q.id]?.rating;
  const levels = [...new Set(sec.questions.map((q) => q.level))];
  const shown = sec.questions.filter((q) => (level === "all" || q.level === level) && (rate === "all" || (rate === "unrated" ? !rating(q) : rating(q) === rate)));
  const strong = sec.questions.filter((q) => rating(q) === "strong").length;

  return (
    <>
      <Link className="mute small" to={lib.base}>← {lib.title}</Link>
      <h1 style={{ marginTop: 6 }}>{sec.title}</h1>
      <p className="mute">{sec.summary}</p>
      <div className="card">
        <div className="bar" style={{ marginBottom: 6 }}><i style={{ width: (strong / sec.questions.length) * 100 + "%" }} /></div>
        <div className="row small mono mute"><span>{strong}/{sec.questions.length} confident</span><span>{sec.group}</span></div>
      </div>

      <div className="toolbar">
        {levels.length > 1 && (
          <div className="seg">
            {[["all", "All levels"], ...levels.map((l) => [l, l[0].toUpperCase() + l.slice(1)])].map(([k, l]) => (
              <button key={k} className={level === k ? "on" : ""} onClick={() => setLevel(k)}>{l}</button>
            ))}
          </div>
        )}
        <div className="seg">
          {[["all", "Any"], ["unrated", "Unrated"], ...RATINGS].map(([k, l]) => (
            <button key={k} className={rate === k ? "on" : ""} onClick={() => setRate(k)}>{l}</button>
          ))}
        </div>
      </div>

      {shown.length === 0 && <p className="mute">Nothing matches these filters.</p>}
      {shown.map((q) => {
        const isOpen = open === q.n;
        const r = rating(q);
        return (
          <div key={q.id} ref={(el) => (refs.current[q.n] = el)} className={"qa " + (isOpen ? "open " : "") + (r || "")}>
            <button className="qh" onClick={() => setOpen(isOpen ? null : q.n)}>
              <span className="qn mono">{String(q.n).padStart(2, "0")}</span>
              <span className="qt">{q.q}</span>
              <span className={"lvl " + q.level}>{q.level}</span>
              {r && <span className={"dot " + r} title={RATINGS.find((x) => x[0] === r)[1]} />}
            </button>
            {isOpen && (
              <div className="qb">
                <Md text={q.a} />
                <div className="rate">
                  <span className="small mute">How well do you know this?</span>
                  <div className="seg">
                    {RATINGS.map(([k, l]) => (
                      <button key={k} className={"r-" + k + (r === k ? " on" : "")} onClick={() => setItem(q.id, { rating: r === k ? null : k })}>{l}</button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
