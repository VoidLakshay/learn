import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import gsap from "gsap";
import { Route, Routes, Link, Navigate, useLocation } from "react-router-dom";
import { useStore, currentDay } from "./store.jsx";
import Hub from "./pages/Hub.jsx";
import Track from "./pages/Track.jsx";
import Roadmap from "./pages/Roadmap.jsx";
import Day from "./pages/Day.jsx";
import TableTracker from "./pages/TableTracker.jsx";
import Board from "./pages/Board.jsx";
import { HangingSpider } from "./components/Spider.jsx";
import Reviews from "./pages/Reviews.jsx";
import Settings from "./pages/Settings.jsx";
import Interview from "./pages/Interview.jsx";
import InterviewSection from "./pages/InterviewSection.jsx";
import { INTERVIEW } from "./data/interview.js";
import { ENGLISH } from "./data/english.js";

function toggleTheme() {
  const cur = document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const nx = cur === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = nx;
  try { localStorage.setItem("lh.theme", nx); } catch {}
}

const starts = (...p) => (path) => p.some((x) => path === x || path.startsWith(x + "/"));
const NAV = [
  { label: "Home", to: () => "/", match: (p) => p === "/" || p.startsWith("/track"),
    icon: <><path d="M3 11l9-8 9 8" /><path d="M5 10v10h14V10" /></> },
  { label: "Today", to: (t) => `/day/${t}`, match: starts("/day"),
    icon: <><circle cx="12" cy="12" r="9" /><path d="M8 12l3 3 5-6" /></> },
  { label: "Roadmap", to: () => "/roadmap", match: starts("/roadmap"),
    icon: <><path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 13l9 5 9-5" /></> },
  { label: "Interview", to: () => "/interview", match: starts("/interview"),
    icon: <path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14" /> },
  { label: "English", to: () => "/english", match: starts("/english"),
    icon: <><path d="M4 5h16M12 5v14M9 19h6" /></> },
  { label: "More", to: () => "/settings", match: starts("/settings", "/t", "/reviews"),
    icon: <><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></> },
];

export default function App() {
  const { state, ready, online } = useStore();
  const { pathname } = useLocation();

  // smooth scrolling (Lenis) driven by GSAP's ticker; nested scrollers (canvas, textareas) keep native scroll
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({ lerp: 0.09, allowNestedScroll: true, prevent: (n) => !!n.closest?.(".board-wrap, .excalidraw") });
    window.__lenis = lenis;
    const raf = (t) => lenis.raf(t * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);
    return () => { gsap.ticker.remove(raf); lenis.destroy(); delete window.__lenis; };
  }, []);
  useEffect(() => { if (window.__lenis) window.__lenis.scrollTo(0, { immediate: true }); else window.scrollTo(0, 0); }, [pathname]);
  const today = currentDay(state);
  return (
    <>
      <HangingSpider />
      <header className="topbar">
        <Link className="brand" to="/">Learning Hub</Link>
        <div className="row" style={{ gap: 10 }}>
          <span className={"sync " + (online ? "on" : "off")} title={online ? "Saved to server" : "Server offline: saving in this browser only"}>
            {online ? "● synced" : "○ local"}
          </span>
          <button className="icon-btn" onClick={toggleTheme} aria-label="Toggle theme">◐</button>
        </div>
      </header>
      <main>
        {!ready ? <p className="mute">Loading…</p> : (
          <Routes>
            <Route path="/" element={<Hub />} />
            <Route path="/track/:id" element={<Track />} />
            <Route path="/roadmap" element={<Roadmap />} />
            <Route path="/day/:n" element={<Day />} />
            <Route path="/interview" element={<Interview lib={INTERVIEW} />} />
            <Route path="/interview/:id" element={<InterviewSection lib={INTERVIEW} />} />
            <Route path="/english" element={<Interview lib={ENGLISH} />} />
            <Route path="/english/:id" element={<InterviewSection lib={ENGLISH} />} />
            <Route path="/board/:id" element={<Board />} />
            <Route path="/t/:key" element={<TableTracker />} />
            <Route path="/applications" element={<Navigate to="/t/companies" />} />
            <Route path="/reviews" element={<Reviews />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        )}
      </main>
      <nav className="dock" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.label} to={n.to(today)} className={n.match(pathname) ? "active" : ""} title={n.label} aria-label={n.label}>
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{n.icon}</svg>
            <span>{n.label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
