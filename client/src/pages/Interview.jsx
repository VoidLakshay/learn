import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useStore, isoToday } from "../store.jsx";
import { hash } from "../data/content.js";

export const RATINGS = [["weak", "Needs work"], ["ok", "Okay"], ["strong", "Confident"]];

// Generic library hub (used for Interview Prep and English). `lib` comes from data/interview.js or data/english.js.
export default function Library({ lib }) {
  const { state } = useStore();
  const rating = (id) => state.items[id]?.rating;
  const [q, setQ] = useState("");
  const [rand, setRand] = useState(null);

  const all = lib.all;
  const total = all.length;
  const strong = all.filter((x) => rating(x.id) === "strong").length;
  const weak = all.filter((x) => rating(x.id) === "weak").length;

  const pool = () => { const p = all.filter((x) => rating(x.id) !== "strong"); return p.length ? p : all; };
  const qotd = useMemo(() => {
    const list = pool();
    return list.length ? list[parseInt(hash(isoToday() + lib.key), 36) % list.length] : null;
    // eslint-disable-next-line
  }, [state.items, lib.key]);

  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    return all.filter((x) => x.q.toLowerCase().includes(t) || x.a.toLowerCase().includes(t)).slice(0, 40);
  }, [q, all]);

  if (!total) return (<><h1>{lib.title}</h1><p className="mute">No content found yet.</p></>);

  return (
    <>
      <h1>{lib.title}</h1>
      <p className="mute">{lib.blurb}</p>

      <div className="grid">
        <div className="card stat"><div className="n">{total}</div><div className="l">{lib.noun}</div></div>
        <div className="card stat"><div className="n">{strong}</div><div className="l">Confident</div></div>
        <div className="card stat"><div className="n">{weak}</div><div className="l">Needs work</div></div>
        <div className="card stat"><div className="n">{lib.sections.length}</div><div className="l">Sections</div></div>
      </div>

      {qotd && (
        <div className="card qotd">
          <div className="row"><span className="chip">{lib.qotd}</span><span className="mute small">{qotd.section.title}</span></div>
          <h3 style={{ margin: "10px 0 12px" }}>{qotd.q}</h3>
          <Link className="btn" to={`${lib.base}/${qotd.section.id}?q=${qotd.n}`}>Open</Link>{" "}
          <button className="btn ghost" onClick={() => { const l = pool(); setRand(l[Math.floor(Math.random() * l.length)]); }}>Random</button>
          {rand && (
            <p style={{ marginBottom: 0 }}>
              <Link to={`${lib.base}/${rand.section.id}?q=${rand.n}`}><b>{rand.q}</b></Link> <span className="mute small">· {rand.section.title}</span>
            </p>
          )}
        </div>
      )}

      <input className="input" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
      {q.trim().length >= 2 && (
        <div style={{ marginTop: 10 }}>
          {hits.length === 0 && <p className="mute">No match.</p>}
          {hits.map((x) => (
            <Link key={x.id} className="dayrow" to={`${lib.base}/${x.section.id}?q=${x.n}`}>
              <span className="f" style={{ color: "var(--ink)" }}>{x.q}</span>
              <span className="mono small mute">{x.section.title}</span>
            </Link>
          ))}
        </div>
      )}

      {lib.groupOrder.map((g) => {
        const secs = lib.sections.filter((s) => s.group === g);
        if (!secs.length) return null;
        return (
          <section key={g}>
            <h2>{g}</h2>
            <div className="tracks">
              {secs.map((s) => {
                const done = s.questions.filter((x) => rating(x.id) === "strong").length;
                const seen = s.questions.filter((x) => rating(x.id)).length;
                return (
                  <Link key={s.id} to={`${lib.base}/${s.id}`} className="card track">
                    <h3>{s.title}</h3>
                    <p className="mute small">{s.summary}</p>
                    <div className="bar"><i style={{ width: (done / s.questions.length) * 100 + "%" }} /></div>
                    <div className="row small mono mute" style={{ marginTop: 6 }}>
                      <span>{done}/{s.questions.length} confident</span><span>{seen} rated</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
