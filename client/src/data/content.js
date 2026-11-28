// Shared markdown-content loader used by the Interview and English libraries.
export function hash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function parseSection(raw, fallbackId, groupOrder, prefix) {
  const text = raw.replace(/\r\n/g, "\n");
  const fm = text.match(/^---\n([\s\S]*?)\n---\n?/);
  const meta = {};
  if (fm) fm[1].split("\n").forEach((l) => { const i = l.indexOf(":"); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
  const body = fm ? text.slice(fm[0].length) : text;

  const questions = [];
  let cur = null, fence = false;
  body.split("\n").forEach((line) => {
    if (/^```/.test(line)) fence = !fence;
    const h = !fence && line.match(/^##\s+(.*)$/);
    if (h) {
      let q = h[1].trim(), level = "senior";
      const lv = q.match(/\{(\w+)\}\s*$/);
      if (lv) { level = lv[1].toLowerCase(); q = q.replace(/\s*\{[^}]*\}\s*$/, ""); }
      cur = { q, level, lines: [] };
      questions.push(cur);
    } else if (cur) cur.lines.push(line);
  });

  const id = meta.id || fallbackId;
  return {
    id,
    title: meta.title || id,
    group: groupOrder.includes(meta.group) ? meta.group : groupOrder[groupOrder.length - 1],
    icon: meta.icon || "",
    summary: meta.summary || "",
    questions: questions.map((x, i) => ({
      id: `${prefix}:${id}:${hash(x.q)}`,
      n: i + 1,
      q: x.q,
      level: x.level,
      a: x.lines.join("\n").trim(),
    })),
  };
}

export function buildLibrary(files, groupOrder, prefix) {
  const sections = Object.entries(files)
    .map(([path, raw]) => parseSection(raw, path.split("/").pop().replace(/\.md$/, ""), groupOrder, prefix))
    .filter((s) => s.questions.length)
    .sort((a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group) || a.title.localeCompare(b.title));
  return {
    sections,
    map: Object.fromEntries(sections.map((s) => [s.id, s])),
    all: sections.flatMap((s) => s.questions.map((q) => ({ ...q, section: s }))),
  };
}
