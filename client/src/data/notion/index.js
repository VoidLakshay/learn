// Content imported from the Notion workspace (read-only snapshot).
import d1 from "./days-001-025.json";
import d2 from "./days-026-050.json";
import d3 from "./days-051-075.json";
import d4 from "./days-076-100.json";
import t1 from "./trackers-1.json";
import t2 from "./trackers-2.json";

export const NOTION_DAYS = { ...d1, ...d2, ...d3, ...d4 };

export const NEETCODE_ROWS = [...t1.neetcode.rows].sort((a, b) => a.Order - b.Order);
export const DDIA_ROWS = t1.ddia.rows;
export const STARTUP_ROWS = [...t2.startupResearch.rows].sort((a, b) => (a["Plan Day"] || 0) - (b["Plan Day"] || 0));
export const WEEKLY_ROWS = [...t1.weeklyReviews.rows].sort((a, b) => a["Week No"] - b["Week No"]);

// "## What did I complete?" headings from the weekly review template
export const REVIEW_QUESTIONS = (WEEKLY_ROWS[0]?.body || "")
  .split("\n")
  .map((l) => l.match(/^##\s+(.*)$/)?.[1])
  .filter(Boolean);

// Row-based trackers (empty in Notion, so the app starts them empty with the same columns)
export const TRACKER_DEFS = {
  companies: { path: "companies", ...t2.companies, title: "Companies & Applications", blurb: "Companies you target, application stages, referrals and interview feedback." },
  networking: { path: "networking", ...t2.networking, title: "Networking & Referrals", blurb: "People you reach out to, channel, status and follow-ups." },
  product: { path: "product", ...t2.productDiscovery, title: "Product Discovery", blurb: "Product ideas scored on pain, frequency, willingness to pay and feasibility." },
  content: { path: "content", ...t2.content, title: "Content Tracker", blurb: "Posts and videos from idea to published." },
};
