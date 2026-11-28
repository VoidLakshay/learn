import { useEffect, useId, useMemo, useRef, useState } from "react";
import gsap from "gsap";

/* ---------- helpers ---------- */
function rng(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f1 = (n) => Math.round(n * 10) / 10;

/* ---------- spider geometry (garden spider, head points down) ---------- */
// Each leg: 4 points (body -> knee -> knee -> foot). Right side is the mirror (x -> 80 - x).
const LEGS = [
  [[49, 52], [60, 40], [70, 30], [73, 42]],
  [[50, 55], [66, 51], [76, 49], [78, 61]],
  [[49, 60], [64, 65], [72, 75], [70, 89]],
  [[46, 64], [56, 76], [59, 90], [54, 99]],
];
const WIDTHS = [4.8, 4, 3.1]; // tapered segments
const flip = (l) => l.map(([x, y]) => [80 - x, y]);
const ALL_LEGS = [...LEGS.map((l, i) => ({ l, i, r: false })), ...LEGS.map((l, i) => ({ l: flip(l), i, r: true }))];

// tiny hairs along legs and around the body, generated once
const HAIR = (() => {
  const rand = rng(7);
  let dark = "", light = "";
  const push = (x, y, ang, len, isLight) => {
    const s = `M${f1(x)} ${f1(y)}l${f1(Math.cos(ang) * len)} ${f1(Math.sin(ang) * len)}`;
    if (isLight) light += s; else dark += s;
  };
  ALL_LEGS.forEach(({ l }) => {
    for (let s = 0; s < 3; s++) {
      const [x0, y0] = l[s], [x1, y1] = l[s + 1];
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), base = Math.atan2(dy, dx);
      for (let d = 1.2; d < L; d += 1.6) {
        const x = x0 + (dx / L) * d, y = y0 + (dy / L) * d;
        [-1, 1].forEach((side) => push(x, y, base + side * (1.1 + rand() * 0.7), 2 + rand() * 2, rand() > 0.55));
      }
    }
  });
  const fuzz = (cx, cy, rx, ry, step, len, lightRatio) => {
    for (let t = 0; t < Math.PI * 2; t += step) {
      const ex = cx + Math.cos(t) * rx, ey = cy + Math.sin(t) * ry;
      const ang = Math.atan2(Math.sin(t) / ry, Math.cos(t) / rx);
      push(ex, ey, ang + (rand() - 0.5) * 0.5, len + rand() * 1.6, rand() < lightRatio);
    }
  };
  fuzz(40, 30, 16.4, 21.4, 0.07, 1.6, 0.7);
  fuzz(40, 58, 10.7, 9.7, 0.1, 1.5, 0.35);
  return { dark, light };
})();

const segPath = (a, b) => `M${a[0]} ${a[1]} L${b[0]} ${b[1]}`;

/* ---------- optional real photo: drop a transparent, head-down PNG at client/public/spider.png ---------- */
let probeP;
const probeImage = () => (probeP ||= new Promise((res) => {
  const i = new Image();
  i.onload = () => res(i.naturalWidth > 0 ? "/spider.png" : null);
  i.onerror = () => res(null);
  i.src = "/spider.png";
}));

/* ---------- the spider ---------- */
export default function Spider({ size = 80, className = "", up = false }) {
  const uid = useId().replace(/:/g, "");
  const svg = useRef(null);
  const pupils = useRef([]);
  const face = useRef(null);
  const [img, setImg] = useState(null);
  useEffect(() => { let on = true; probeImage().then((src) => on && setImg(src)); return () => { on = false; }; }, []);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const move = (e) => {
      const el = svg.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height * 0.55;
      const vx = e.clientX - cx, vy = e.clientY - cy;
      const dist = Math.hypot(vx, vy) || 1;
      const k = Math.min(1, dist / 280);
      const nx = (vx / dist) * k, ny = (vy / dist) * k;
      el.style.transform = `perspective(300px) rotateX(${(-ny * 14).toFixed(1)}deg) rotateY(${(nx * 18).toFixed(1)}deg)`;
      const s = up ? -1 : 1;
      pupils.current.forEach((p) => p && p.setAttribute("transform", `translate(${(nx * 1.5 * s).toFixed(2)} ${(ny * 1.4 * s).toFixed(2)})`));
      if (face.current) face.current.setAttribute("transform", `translate(${(nx * 1.1 * s).toFixed(2)} ${(ny * 0.9 * s).toFixed(2)})`);
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, [up]);

  if (img) {
    return <img ref={svg} src={img} alt="" draggable={false} className={"spider spider-img " + className} style={{ width: size, height: "auto" }} />;
  }
  return (
    <svg ref={svg} className={"spider " + className} viewBox="0 0 80 100" style={{ width: size, height: "auto" }} aria-hidden="true">
      <defs>
        <radialGradient id={`ab${uid}`} cx="40%" cy="30%" r="78%">
          <stop offset="0" stopColor="#f6e6c2" /><stop offset=".5" stopColor="#d6b07a" /><stop offset="1" stopColor="#6a4527" />
        </radialGradient>
        <radialGradient id={`ce${uid}`} cx="45%" cy="28%" r="82%">
          <stop offset="0" stopColor="#94673c" /><stop offset="1" stopColor="#24140a" />
        </radialGradient>
        <radialGradient id={`rim${uid}`} cx="40%" cy="30%" r="75%">
          <stop offset=".55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#1a0c03" stopOpacity=".6" />
        </radialGradient>
        <radialGradient id={`ey${uid}`} cx="36%" cy="28%" r="85%">
          <stop offset="0" stopColor="#d99a55" /><stop offset=".5" stopColor="#6e3d18" /><stop offset="1" stopColor="#1f0e04" />
        </radialGradient>
        <radialGradient id={`pa${uid}`} cx="40%" cy="30%" r="80%">
          <stop offset="0" stopColor="#f6cb78" /><stop offset="1" stopColor="#a8661f" />
        </radialGradient>
        <filter id={`gr${uid}`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency=".95" numOctaves="2" seed="4" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 .15  0 0 0 0 .08  0 0 0 0 .03  0 0 0 1.6 -.55" result="g" />
          <feComposite in="g" in2="SourceGraphic" operator="in" />
        </filter>
      </defs>

      <g transform={up ? "rotate(180 40 50)" : undefined}>
        {/* legs: tapered banded tubes with knee joints */}
        {ALL_LEGS.map(({ l, i, r }) => (
          <g key={(r ? "r" : "l") + i} className={"leg" + (r ? " r" : "")} style={{ animationDelay: i * 0.18 + (r ? 0.09 : 0) + "s" }} fill="none" strokeLinecap="round">
            {WIDTHS.map((w, s) => (
              <g key={s}>
                <path d={segPath(l[s], l[s + 1])} stroke="#150a04" strokeOpacity=".6" strokeWidth={w + 1.3} />
                <path d={segPath(l[s], l[s + 1])} stroke="#dfbf8e" strokeWidth={w} />
                <path d={segPath(l[s], l[s + 1])} stroke="#2a170b" strokeWidth={w} strokeLinecap="butt" strokeDasharray="4.6 3.6" strokeDashoffset={(i * 2 + s) % 8} />
                <path d={segPath(l[s], l[s + 1])} stroke="#fff" strokeOpacity=".28" strokeWidth=".8" transform="translate(-.5 -.7)" />
              </g>
            ))}
            {[1, 2].map((k) => (
              <g key={k}><circle cx={l[k][0]} cy={l[k][1]} r={k === 1 ? 3.3 : 2.6} fill="#35200f" stroke="#150a04" strokeWidth=".5" />
                <circle cx={l[k][0] - 0.8} cy={l[k][1] - 0.9} r="0.8" fill="#fff" opacity=".4" /></g>
            ))}
          </g>
        ))}

        {/* abdomen: gradient, foliate pattern, grain, rim shading, gloss */}
        <ellipse cx="40" cy="30" rx="16.5" ry="21.5" fill={`url(#ab${uid})`} />
        <path d="M40 11 C36 15 35 20 38 24 C33 24 29.5 27.5 30.5 33 C34 31.5 37 32 40 37.5 C43 32 46 31.5 49.5 33 C50.5 27.5 47 24 42 24 C45 20 44 15 40 11 Z" fill="#33200f" opacity=".9" />
        <ellipse cx="29" cy="20" rx="2.6" ry="4.4" fill="#46290f" opacity=".85" transform="rotate(25 29 20)" />
        <ellipse cx="51" cy="20" rx="2.6" ry="4.4" fill="#46290f" opacity=".85" transform="rotate(-25 51 20)" />
        <ellipse cx="26.5" cy="36" rx="2.4" ry="4" fill="#46290f" opacity=".8" transform="rotate(20 26.5 36)" />
        <ellipse cx="53.5" cy="36" rx="2.4" ry="4" fill="#46290f" opacity=".8" transform="rotate(-20 53.5 36)" />
        <g fill="#f8ebcf" opacity=".92"><circle cx="40" cy="17" r="1.3" /><circle cx="40" cy="27" r="1.5" /><circle cx="36.5" cy="30" r="1" /><circle cx="43.5" cy="30" r="1" /></g>
        <ellipse cx="40" cy="30" rx="16.5" ry="21.5" fill="#000" filter={`url(#gr${uid})`} opacity=".5" />
        <ellipse cx="40" cy="30" rx="16.5" ry="21.5" fill={`url(#rim${uid})`} />
        <ellipse cx="33" cy="19" rx="4.2" ry="7.5" fill="#fff" opacity=".3" transform="rotate(-18 33 19)" />

        {/* cephalothorax */}
        <ellipse cx="40" cy="58" rx="10.8" ry="9.8" fill={`url(#ce${uid})`} />
        <path d="M40 49 L37 55 M40 49 L43 55 M34 54 L37.5 58 M46 54 L42.5 58" stroke="#e5c692" strokeWidth="1.2" strokeLinecap="round" opacity=".8" fill="none" />
        <ellipse cx="40" cy="58" rx="10.8" ry="9.8" fill={`url(#rim${uid})`} />
        <ellipse cx="36" cy="53" rx="3.2" ry="1.8" fill="#fff" opacity=".22" transform="rotate(-20 36 53)" />

        {/* body fuzz + leg hairs */}
        <path d={HAIR.light} stroke="#ecd7a6" strokeOpacity=".75" strokeWidth=".5" strokeLinecap="round" fill="none" />
        <path d={HAIR.dark} stroke="#24130a" strokeOpacity=".7" strokeWidth=".5" strokeLinecap="round" fill="none" />

        {/* face (parallax) */}
        <g ref={face}>
          <ellipse cx="35.4" cy="70.5" rx="3.5" ry="4.6" fill={`url(#pa${uid})`} stroke="#5c3510" strokeWidth=".6" />
          <ellipse cx="44.6" cy="70.5" rx="3.5" ry="4.6" fill={`url(#pa${uid})`} stroke="#5c3510" strokeWidth=".6" />
          <ellipse cx="34.6" cy="68.5" rx="1" ry="1.5" fill="#fff" opacity=".45" /><ellipse cx="43.8" cy="68.5" rx="1" ry="1.5" fill="#fff" opacity=".45" />
          <g fill="#120803">
            <circle cx="34" cy="58.2" r="1.4" /><circle cx="37.4" cy="57" r="1.25" /><circle cx="42.6" cy="57" r="1.25" /><circle cx="46" cy="58.2" r="1.4" />
          </g>
          {[36.2, 43.8].map((x, i) => (
            <g key={x}>
              <circle cx={x} cy="63.4" r="4.6" fill={`url(#ey${uid})`} stroke="#120803" strokeWidth=".9" />
              <g ref={(el) => (pupils.current[i] = el)}>
                <circle cx={x} cy="63.4" r="2.2" fill="#060301" />
                <circle cx={x - 1.2} cy="62.2" r="1" fill="#fff" />
                <circle cx={x + 1.1} cy="64.7" r=".45" fill="#fff" opacity=".7" />
              </g>
            </g>
          ))}
        </g>
      </g>
    </svg>
  );
}

/* ---------- orb web (corner), drawn procedurally ---------- */
function Web() {
  const { spokes, spiral, drops } = useMemo(() => {
    const rand = rng(21);
    const cx = 350, cy = 74, N = 17;
    const ang = Array.from({ length: N }, (_, i) => (i / N) * Math.PI * 2 + (rand() - 0.5) * 0.16);
    const len = ang.map(() => 330 + rand() * 120);
    const spokes = ang.map((a, i) => `M${cx} ${cy}L${f1(cx + Math.cos(a) * len[i])} ${f1(cy + Math.sin(a) * len[i])}`).join("");
    const pts = [];
    let r = 16, i = 0;
    while (r < 400) {
      const a = ang[i % N];
      const rr = r + (rand() - 0.5) * 1.6;
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
      r += 3.3; i++;
    }
    let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
    for (let k = 1; k < pts.length; k++) {
      const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2; // sag toward the hub, like real silk
      d += `Q${f1(mx + (cx - mx) * 0.1)} ${f1(my + (cy - my) * 0.1)} ${f1(x1)} ${f1(y1)}`;
    }
    const drops = pts.filter((_, k) => k > 8 && rand() < 0.2).map(([x, y]) => [f1(x), f1(y), f1(1 + rand() * 1.2)]);
    return { spokes, spiral: d, drops };
  }, []);

  return (
    <svg className="web" viewBox="0 0 460 460" aria-hidden="true">
      <g fill="none" stroke="var(--web)" strokeLinecap="round">
        <path d={spokes} strokeWidth="1" />
        <path d={spiral} strokeWidth=".7" />
        <circle cx="350" cy="74" r="5" strokeWidth="1.2" />
      </g>
      <g>
        {drops.map(([x, y, r], k) => (
          <g key={k}>
            <circle cx={x} cy={y} r={r} fill="var(--web-drop)" stroke="var(--web)" strokeWidth=".4" />
            <circle cx={x - r * 0.3} cy={y - r * 0.3} r={r * 0.35} fill="#fff" />
          </g>
        ))}
      </g>
    </svg>
  );
}

/* ---------- spring physics (underdamped => stretchy, bouncy "elastic" feel) ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function step(s, key, target, k, c, dt) {
  const vk = key + "v";
  s[vk] += ((target - s[key]) * k - s[vk] * c) * dt;
  s[key] += s[vk] * dt;
}
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- silk thread: wavy line, glassy dew beads, curved hook at the spider end ---------- */
// dew beads scattered along up to ~1200px of thread (only the ones above the current length are shown)
const BEADS = (() => {
  const r = rng(5), out = [];
  let y = 30;
  while (y < 1200) { out.push([f1(y), f1(10.8 + r() * 2.4)]); y += 22 + r() * 34; }
  return out;
})();
function Thread({ apiRef, init, className = "" }) {
  const svg = useRef(null);
  const line = useRef(null);
  const glow = useRef(null);
  const beads = useRef([]);
  useEffect(() => {
    apiRef.current = (len) => {
      const h = f1(len);
      // wavy line that ends in a small curved hook into the spider's back
      const d = `M12 0 C11.2 ${f1(h * 0.25)} 12.8 ${f1(h * 0.5)} 12 ${f1(h - 40)} C11.4 ${f1(h - 24)} 9.2 ${f1(h - 13)} 12 ${h}`;
      line.current.setAttribute("d", d);
      glow.current.setAttribute("d", d);
      svg.current.setAttribute("height", h);
      svg.current.style.height = h + "px";
      beads.current.forEach((b, i) => {
        if (!b) return;
        const vis = BEADS[i][0] < h - 34;
        if (b.__v !== vis) { b.__v = vis; b.style.display = vis ? "" : "none"; }
      });
    };
    apiRef.current(init);
  }, [apiRef, init]);
  return (
    <svg ref={svg} className={"silk " + className} width="24" height={init} style={{ overflow: "visible" }} aria-hidden="true">
      <path ref={glow} fill="none" stroke="var(--silk-glow)" strokeWidth="3.4" strokeLinecap="round" />
      <path ref={line} fill="none" stroke="var(--thread)" strokeWidth="1.1" strokeLinecap="round" />
      {BEADS.map(([y, x], i) => (
        <g key={i} ref={(el) => (beads.current[i] = el)}>
          <circle cx={x} cy={y} r={i % 3 === 0 ? 2.6 : 1.8} fill="var(--silk-bead)" stroke="var(--thread)" strokeWidth=".6" />
          <circle cx={x - 0.7} cy={y - 0.8} r=".7" fill="#fff" />
        </g>
      ))}
    </svg>
  );
}

/* ---------- web + spider hanging from its hub on an elastic thread ---------- */
export function HangingSpider() {
  const tapi = useRef(null);
  const swing = useRef(null);

  useEffect(() => {
    if (reduced()) { if (swing.current) swing.current.style.opacity = 1; return; }
    const s = { h: 8, hv: 0, r: 0, rv: 0, entry: 0 };
    const spiderEl = swing.current.querySelector(".spider");
    let lastY = window.scrollY, start = null, crawling = false;
    // entrance: it crawls in slowly from the top edge along its thread and stops at its place
    const intro = gsap.to(s, { entry: 1, duration: 3.4, delay: 0.35, ease: "power2.out" });
    const tick = (_t, deltaMs) => {
      const dt = clamp(deltaMs / 1000, 0.001, 0.033);
      if (start === null) start = _t;
      const e = _t - start;
      const y = window.scrollY;
      const vel = (y - lastY) / dt; // px / s
      lastY = y;
      // as you scroll down the page the spider crawls down the right edge (and back up when you scroll up)
      const doc = document.documentElement;
      const prog = clamp(y / Math.max(1, doc.scrollHeight - window.innerHeight), 0, 1);
      const maxH = Math.max(140, window.innerHeight - 74 - 170);
      const base = 64 + prog * (maxH - 64);
      const target = 8 + s.entry * (base - 8);
      step(s, "h", target, 50, 8.5, dt);                        // gentle give, only a small overshoot
      step(s, "r", clamp(-vel * 0.0025, -10, 10), 42, 3.4, dt); // sways with scroll speed
      if (tapi.current) tapi.current(Math.max(20, s.h));
      if (swing.current) {
        swing.current.style.transform = `rotate(${s.r.toFixed(2)}deg)`;
        swing.current.style.opacity = clamp((e - 0.25) / 0.5, 0, 1);
      }
      const moving = Math.abs(s.hv) > 14;                       // legs scuttle while it travels
      if (moving !== crawling && spiderEl) { crawling = moving; spiderEl.classList.toggle("crawling", moving); }
    };
    gsap.ticker.add(tick);
    return () => { intro.kill(); gsap.ticker.remove(tick); };
  }, []);

  return (
    <>
      <div className="web-corner" aria-hidden="true"><Web /></div>
      <div className="hang" aria-hidden="true">
        <div className="hang-swing" ref={swing} style={{ opacity: 0 }}>
          <div className="hang-idle">
            <Thread apiRef={tapi} init={90} className="hang-silk" />
            <Spider size={100} />
          </div>
        </div>
      </div>
    </>
  );
}

const DROP = 480; // px above its resting place where the greeting spider starts (off-screen)

/* ---------- a spider dangling from a thread inline (used in the greeting) ---------- */
export function Dangler({ size = "1.5em", thread = 80 }) {
  const root = useRef(null);
  const swing = useRef(null);
  const tapi = useRef(null);

  useEffect(() => {
    if (reduced()) { if (swing.current) swing.current.style.transform = "none"; return; }
    const s = { h: thread, hv: 0, r: 0, rv: 0, y: -DROP, kick: 0 };
    const spiderEl = swing.current.querySelector(".spider");
    let lastY = window.scrollY, lastPos = -DROP, crawling = false;
    // entrance: it crawls down slowly from above the screen on its thread, decelerating to a stop
    const intro = gsap.to(s, { y: 0, duration: 3.6, delay: 0.3, ease: "power2.out" });
    const tick = (_t, deltaMs) => {
      const dt = clamp(deltaMs / 1000, 0.001, 0.033);
      const sy = window.scrollY, vel = (sy - lastY) / dt; lastY = sy;
      step(s, "h", thread + clamp(vel * 0.006, -30, 30), 55, 7, dt);     // small rubber-band bob with scroll
      step(s, "r", clamp(-vel * 0.003, -10, 10) + s.kick + Math.sin(_t * 1.1) * 2.4, 38, 2.6, dt);
      s.kick *= 0.97;
      if (tapi.current) tapi.current(Math.max(20, s.h));
      if (swing.current) swing.current.style.transform = `translateY(${s.y.toFixed(1)}px) rotate(${s.r.toFixed(2)}deg)`;
      const speed = Math.abs(s.y - lastPos) / dt; lastPos = s.y;
      const moving = speed > 14;                                          // legs scuttle while it crawls down
      if (moving !== crawling && spiderEl) { crawling = moving; spiderEl.classList.toggle("crawling", moving); }
    };
    gsap.ticker.add(tick);
    root.current.__kick = (v) => { s.kick = v; };
    return () => { intro.kill(); gsap.ticker.remove(tick); };
  }, [thread]);

  return (
    <span className="dangler" ref={root} onPointerEnter={(e) => e.currentTarget.__kick && e.currentTarget.__kick(14)} aria-hidden="true">
      <span className="dangler-swing" ref={swing} style={{ transformOrigin: `50% -${thread}px`, transform: `translateY(-${DROP}px)` }}>
        <Thread apiRef={tapi} init={thread} className="dangler-silk" />
        <Spider size={size} className="inline" />
      </span>
    </span>
  );
}
