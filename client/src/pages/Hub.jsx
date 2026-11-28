import { useState } from "react";
import { Link } from "react-router-dom";
import { PLAN } from "../data/roadmap.js";
import { ALL_QUESTIONS } from "../data/interview.js";
import { ENGLISH } from "../data/english.js";
import { Dangler } from "../components/Spider.jsx";
import { useStore, TRACKS, trackStats, daysDone, currentDay, calcXp, calcStreak, dayProgress, dayRow, phaseOf, isRecovery, isoToday, TOTAL_DAYS } from "../store.jsx";

const XP_PER_LEVEL = 500;
const LEVELS = ["Beginner", "Curious Coder", "Builder", "Problem Solver", "Systems Thinker", "Full-Stack Engineer", "Architect", "Senior Engineer", "Staff Mindset", "Legend"];

function useName() {
  const [name, setName] = useState(() => { try { return localStorage.getItem("lh.name") || "Lakshay"; } catch { return "Lakshay"; } });
  const save = (v) => { const n = v.trim() || "Lakshay"; setName(n); try { localStorage.setItem("lh.name", n); } catch {} };
  return [name, save];
}

export default function Hub() {
  const { state } = useStore();
  const [name, setName] = useName();
  const [editing, setEditing] = useState(false);

  const n = currentDay(state);
  const r = dayRow(n);
  const pr = dayProgress(state, n);
  const dd = daysDone(state);
  const xp = calcXp(state);
  const streak = calcStreak(state);
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const intoLevel = xp % XP_PER_LEVEL;
  const finishedToday = Object.values(state.days).filter((d) => d.done && d.doneOn === isoToday()).length;
  const allItems = TRACKS.reduce((a, t) => a + t.items.length, 0);
  const allDone = TRACKS.reduce((a, t) => a + trackStats(state, t).done, 0);
  const enDone = ENGLISH.all.filter((q) => state.items[q.id]?.rating === "strong").length;
  const ivDone = ALL_QUESTIONS.filter((q) => state.items[q.id]?.rating === "strong").length;
  const msDone = PLAN.days.filter((x) => x[3] && state.days[x[0]]?.done).length;

  const badges = [
    ["First day", dd >= 1], ["One week", dd >= 7], ["Halfway", dd >= TOTAL_DAYS / 2], ["Roadmap complete", dd >= TOTAL_DAYS],
    ["3-day streak", streak >= 3], ["7-day streak", streak >= 7], ["30-day streak", streak >= 30],
    ["25 topics", allDone >= 25], ["100 topics", allDone >= 100], ["5 milestones", msDone >= 5],
  ];

  return (
    <>
      <section className="hello">
        <h1>
          Hey, <Dangler size="1.5em" thread={90} />{" "}
          {editing ? (
            <input
              className="name-input" autoFocus defaultValue={name}
              onBlur={(e) => { setName(e.target.value); setEditing(false); }}
              onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); if (e.key === "Escape") setEditing(false); }}
            />
          ) : (
            <button className="name" onClick={() => setEditing(true)} title="Click to change your name">{name}</button>
          )}
        </h1>
        <p className="hello-sub">What are we learning today?</p>
        <p className="hello-tags">AI · DSA · System Design · Full-stack · Interview · English</p>
      </section>

      <div className="grid">
        <Stat n={streak} l="day streak, all tracks" />
        <Stat n={xp.toLocaleString()} l={`total XP · Lv ${level}`} />
        <Stat n={finishedToday} l="finished today" />
        <Stat n={`${allItems ? Math.round((allDone / allItems) * 100) : 0}%`} l={`${allDone}/${allItems} topics`} />
      </div>

      <div className="card level">
        <div className="row small">
          <span><b>Lv {level}</b> · {LEVELS[Math.min(level - 1, LEVELS.length - 1)]}</span>
          <span className="mute">{XP_PER_LEVEL - intoLevel} XP to Lv {level + 1}</span>
        </div>
        <div className="bar thick"><i style={{ width: (intoLevel / XP_PER_LEVEL) * 100 + "%" }} /></div>
      </div>

      <div className="card">
        <div className="row">
          <div><span className="chip">Phase {phaseOf(n)}</span><span className="chip">Week {r[1]}{isRecovery(n) ? " · Recovery" : ""}</span></div>
          <span className="mute mono small">{pr.done}/{pr.total} tasks · {dd}/{TOTAL_DAYS} sessions</span>
        </div>
        <h2 style={{ marginTop: 10 }}>Day {n} · up next</h2>
        <p className="mute small">{r[2]}</p>
        {r[3] && <p>Milestone: <b>{r[3]}</b></p>}
        <Link className="btn" to={`/day/${n}`}>Open Day {n}</Link>
      </div>

      <h2>Tracks</h2>
      <div className="tracks">
        {TRACKS.map((t) => {
          const s = trackStats(state, t);
          const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
          const next = t.items.find((it) => state.items[it.id]?.status !== "done");
          return (
            <Link key={t.id} to={`/track/${t.id}`} className="card track">
              <div className="row"><h3>{t.name}</h3><span className="pill">{pct}%</span></div>
              <p className="mute small">{t.desc}</p>
              <div className="bar"><i style={{ width: pct + "%" }} /></div>
              <p className="small next">{next ? <>Next: <b>{next.title}</b></> : "All done"}</p>
              <div className="small mute">{s.done}/{s.total} {s.doing > 0 && `· ${s.doing} in progress`}</div>
            </Link>
          );
        })}
        <Link to="/interview" className="card track">
          <div className="row"><h3>Interview Prep</h3><span className="pill">{Math.round((ivDone / (ALL_QUESTIONS.length || 1)) * 100)}%</span></div>
          <p className="mute small">Senior-level deep dives across your whole stack.</p>
          <div className="bar"><i style={{ width: (ivDone / (ALL_QUESTIONS.length || 1)) * 100 + "%" }} /></div>
          <p className="small next" style={{ marginBottom: 0 }}>{ivDone}/{ALL_QUESTIONS.length} confident</p>
        </Link>
        <Link to="/english" className="card track">
          <div className="row"><h3>English</h3><span className="pill">{Math.round((enDone / (ENGLISH.all.length || 1)) * 100)}%</span></div>
          <p className="mute small">Grammar, speaking, vocabulary and workplace communication.</p>
          <div className="bar"><i style={{ width: (enDone / (ENGLISH.all.length || 1)) * 100 + "%" }} /></div>
          <p className="small next" style={{ marginBottom: 0 }}>{enDone}/{ENGLISH.all.length} confident</p>
        </Link>
      </div>

      <div className="card">
        <h3>Roadmap map</h3>
        <div className="heat">
          {PLAN.days.map((x) => {
            const d = state.days[x[0]];
            const p = dayProgress(state, x[0]);
            const cls = d?.done ? "done" : p.done ? "part" : "";
            return <Link key={x[0]} to={`/day/${x[0]}`} className={cls + (x[0] === n ? " cur" : "")} title={`Day ${x[0]}`} />;
          })}
        </div>
        <p className="mute small" style={{ marginBottom: 0 }}>Filled = done · outlined = in progress</p>
      </div>

      <div className="card">
        <h3>Milestones</h3>
        {PLAN.days.filter((x) => x[3]).map((x) => (
          <Link key={x[0]} to={`/day/${x[0]}`} className={"ms " + (state.days[x[0]]?.done ? "done" : "")}>
            <span className="d">Day {x[0]}</span><span>{x[3]}</span>
          </Link>
        ))}
      </div>

      <div className="card">
        <h3>Badges</h3>
        {badges.map(([b, on]) => <span key={b} className={"badge " + (on ? "on" : "")}>{b}</span>)}
      </div>
    </>
  );
}

const Stat = ({ n, l }) => (
  <div className="card stat"><div className="n">{n}</div><div className="l">{l}</div></div>
);
