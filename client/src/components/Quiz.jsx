import { useState } from "react";

// Parses a ```quiz block:  Q: ... / A) .. / B) .. / C) .. / D) .. / ANS: B / WHY: ...
export function parseQuiz(text) {
  return text.trim().split(/\n\s*\n/).map((blk) => {
    const lines = blk.split("\n").map((l) => l.trim()).filter(Boolean);
    const q = { text: "", options: [], ans: "", why: "" };
    lines.forEach((l) => {
      let m;
      if ((m = l.match(/^Q:\s*(.*)$/i))) q.text = m[1];
      else if ((m = l.match(/^([A-D])[).]\s*(.*)$/))) q.options.push({ key: m[1], text: m[2] });
      else if ((m = l.match(/^ANS:\s*([A-D])/i))) q.ans = m[1].toUpperCase();
      else if ((m = l.match(/^WHY:\s*(.*)$/i))) q.why = m[1];
      else if (!q.options.length) q.text += " " + l;
    });
    return q;
  }).filter((q) => q.text && q.options.length && q.ans);
}

export default function Quiz({ text }) {
  const qs = parseQuiz(text);
  const [picked, setPicked] = useState({});
  if (!qs.length) return null;
  const answered = Object.keys(picked).length;
  const score = qs.filter((q, i) => picked[i] === q.ans).length;

  return (
    <div className="quiz">
      <div className="row small mono mute" style={{ marginBottom: 8 }}>
        <span>QUIZ</span>
        <span>{answered === qs.length ? `Score ${score}/${qs.length}` : `${answered}/${qs.length} answered`}</span>
      </div>
      {qs.map((q, i) => {
        const p = picked[i];
        return (
          <div key={i} className="qz">
            <p className="qz-q"><span className="mono mute">{i + 1}.</span> {q.text}</p>
            {q.options.map((o) => {
              const state = !p ? "" : o.key === q.ans ? "right" : o.key === p ? "wrong" : "dim";
              return (
                <button key={o.key} disabled={!!p} className={"opt " + state} onClick={() => setPicked({ ...picked, [i]: o.key })}>
                  <span className="mono">{o.key}</span><span>{o.text}</span>
                </button>
              );
            })}
            {p && <p className="qz-why small">{p === q.ans ? "Correct. " : `Answer: ${q.ans}. `}{q.why}</p>}
          </div>
        );
      })}
      {answered > 0 && <button className="link" onClick={() => setPicked({})}>Reset quiz</button>}
    </div>
  );
}
