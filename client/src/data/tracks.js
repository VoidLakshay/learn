import { PLAN } from "./roadmap.js";
import { NEETCODE_ROWS, DDIA_ROWS, STARTUP_ROWS } from "./notion/index.js";

// ---------- curated lists ----------
const NEETCODE = {
  "Arrays & Hashing": "Contains Duplicate|Valid Anagram|Two Sum|Group Anagrams|Top K Frequent Elements|Encode and Decode Strings|Product of Array Except Self|Valid Sudoku|Longest Consecutive Sequence",
  "Two Pointers": "Valid Palindrome|Two Sum II|3Sum|Container With Most Water|Trapping Rain Water",
  "Sliding Window": "Best Time to Buy and Sell Stock|Longest Substring Without Repeating Characters|Longest Repeating Character Replacement|Permutation in String|Minimum Window Substring|Sliding Window Maximum",
  "Stack": "Valid Parentheses|Min Stack|Evaluate Reverse Polish Notation|Generate Parentheses|Daily Temperatures|Car Fleet|Largest Rectangle in Histogram",
  "Binary Search": "Binary Search|Search a 2D Matrix|Koko Eating Bananas|Find Minimum in Rotated Sorted Array|Search in Rotated Sorted Array|Time Based Key-Value Store|Median of Two Sorted Arrays",
  "Linked List": "Reverse Linked List|Merge Two Sorted Lists|Reorder List|Remove Nth Node From End of List|Copy List with Random Pointer|Add Two Numbers|Linked List Cycle|Find the Duplicate Number|LRU Cache|Merge k Sorted Lists|Reverse Nodes in k-Group",
  "Trees": "Invert Binary Tree|Maximum Depth of Binary Tree|Diameter of Binary Tree|Balanced Binary Tree|Same Tree|Subtree of Another Tree|Lowest Common Ancestor of a BST|Binary Tree Level Order Traversal|Binary Tree Right Side View|Count Good Nodes in Binary Tree|Validate Binary Search Tree|Kth Smallest Element in a BST|Construct Binary Tree from Preorder and Inorder Traversal|Binary Tree Maximum Path Sum|Serialize and Deserialize Binary Tree",
  "Heap / Priority Queue": "Kth Largest Element in a Stream|Last Stone Weight|K Closest Points to Origin|Kth Largest Element in an Array|Task Scheduler|Design Twitter|Find Median from Data Stream",
  "Backtracking": "Subsets|Combination Sum|Permutations|Subsets II|Combination Sum II|Word Search|Palindrome Partitioning|Letter Combinations of a Phone Number|N-Queens",
  "Tries": "Implement Trie (Prefix Tree)|Design Add and Search Words Data Structure|Word Search II",
  "Graphs": "Number of Islands|Clone Graph|Max Area of Island|Pacific Atlantic Water Flow|Surrounded Regions|Rotting Oranges|Walls and Gates|Course Schedule|Course Schedule II|Redundant Connection|Number of Connected Components in an Undirected Graph|Graph Valid Tree|Word Ladder",
  "Advanced Graphs": "Reconstruct Itinerary|Min Cost to Connect All Points|Network Delay Time|Swim in Rising Water|Alien Dictionary|Cheapest Flights Within K Stops",
  "1-D DP": "Climbing Stairs|Min Cost Climbing Stairs|House Robber|House Robber II|Longest Palindromic Substring|Palindromic Substrings|Decode Ways|Coin Change|Maximum Product Subarray|Word Break|Longest Increasing Subsequence|Partition Equal Subset Sum",
  "2-D DP": "Unique Paths|Longest Common Subsequence|Best Time to Buy and Sell Stock with Cooldown|Coin Change II|Target Sum|Interleaving String|Longest Increasing Path in a Matrix|Distinct Subsequences|Edit Distance|Burst Balloons|Regular Expression Matching",
  "Greedy": "Maximum Subarray|Jump Game|Jump Game II|Gas Station|Hand of Straights|Merge Triplets to Form Target Triplet|Partition Labels|Valid Parenthesis String",
  "Intervals": "Insert Interval|Merge Intervals|Non-overlapping Intervals|Meeting Rooms|Meeting Rooms II|Minimum Interval to Include Each Query",
  "Math & Geometry": "Rotate Image|Spiral Matrix|Set Matrix Zeroes|Happy Number|Plus One|Pow(x, n)|Multiply Strings|Detect Squares",
  "Bit Manipulation": "Single Number|Number of 1 Bits|Counting Bits|Reverse Bits|Missing Number|Sum of Two Integers|Reverse Integer",
};

const DDIA_1E = "Reliable, Scalable, and Maintainable Applications|Data Models and Query Languages|Storage and Retrieval|Encoding and Evolution|Replication|Partitioning|Transactions|The Trouble with Distributed Systems|Consistency and Consensus|Batch Processing|Stream Processing|The Future of Data Systems".split("|");
const DDIA_2E = "Trade-offs in Data Systems Architecture|Defining Nonfunctional Requirements|Data Models and Query Languages|Storage and Retrieval|Encoding and Evolution|Replication|Sharding|Transactions|The Trouble with Distributed Systems|Consistency and Consensus|Batch Processing|Stream Processing|A Philosophy of Streaming Systems|Doing the Right Thing".split("|");

const GO = "Install Go, modules, hello world|Variables, constants and types|Control flow: if, for, switch|Functions and multiple returns|Arrays and slices|Maps|Strings, runes and bytes|Structs|Methods and receivers|Pointers|Interfaces|Embedding and composition|Errors and error wrapping|defer, panic, recover|Packages and project layout|Generics|Goroutines|Channels|select statement|sync: WaitGroup and Mutex|sync/atomic and Once|context package|Worker pools|Pipelines, fan-in / fan-out|Testing basics|Table-driven tests and benchmarks|io.Reader / io.Writer|File I/O|encoding/json|net/http client|net/http server|Routing and middleware|REST API: CRUD|database/sql with Postgres|Migrations and repository pattern|Config and env vars|Structured logging (slog)|Auth with JWT|Graceful shutdown|Rate limiting|Redis client|Message queues|gRPC|Docker for Go services|Profiling with pprof|Memory model and escape analysis|Race detector|CLI tools (flag / cobra)|Project: URL shortener|Capstone and review".split("|");

const RUST_EARLY = "Install, cargo, hello world|Variables and types|Ownership|Borrowing and references|Structs and enums|Pattern matching|Error handling: Result / Option|Collections and strings".split("|");
const RUST = "Ownership revisited|Slices and strings|Structs and impl blocks|Enums and Option|match and if let|Modules and crates|Vec and HashMap|Error handling with ?|Generics|Traits|Trait objects and dyn|Lifetimes|Closures|Iterators|Box and smart pointers|Rc and RefCell|Arc and Mutex|Threads|Channels|Send and Sync|async / await|Tokio basics|Tokio tasks and select|Testing|Cargo features and workspaces|serde|HTTP client (reqwest)|axum server|axum extractors and state|Middleware with tower|sqlx with Postgres|Migrations|Auth with JWT|Error types (thiserror / anyhow)|Tracing and logging|Config|Redis|Unsafe and FFI|Macros|Performance and profiling|CLI with clap|WebAssembly intro|Concurrency patterns|Memory layout|Pin and Future internals|Project design|Project build I|Project build II|Project polish and docs|Final checkpoint: Go vs Rust".split("|");

const FRONTEND_SD = [
  ["Fundamentals", "How to approach a frontend system design interview (RADIO framework)|Component architecture and composition|State management at scale (local, global, server state)|Rendering strategies: CSR, SSR, SSG, ISR, streaming|Hydration and partial / island architectures|Routing and code splitting|Design systems and component libraries|Monorepos and shared packages"],
  ["Performance", "Core Web Vitals (LCP, INP, CLS) and performance budgets|Bundling, tree shaking and lazy loading|Image, font and media optimization|Virtualization and windowing for long lists|Caching: HTTP cache, CDN, service workers|Offline-first and PWAs|Web Workers and offloading heavy work"],
  ["Data and networking", "REST vs GraphQL vs tRPC from the client side|Pagination: offset, cursor, infinite scroll|Optimistic updates and rollback|Real-time updates: polling, SSE, WebSockets|Request deduplication, retries and cancellation|Backend-for-frontend (BFF) pattern|Handling large forms and file uploads (chunked, resumable)"],
  ["Reliability and quality", "Error boundaries and graceful degradation|Observability: logging, tracing, RUM, error tracking|Authentication on the client: cookies, tokens, refresh flow|Security: XSS, CSRF, CSP, CORS|Accessibility (a11y) architecture|Internationalization (i18n) and localization|Feature flags, A/B tests and safe rollouts|Micro-frontends: when and how|Testing strategy: unit, integration, e2e, visual"],
  ["Case studies", "Design a news feed (Facebook / Twitter timeline UI)|Design autocomplete / typeahead|Design a chat / messaging UI|Design an image carousel / gallery|Design a collaborative editor (Google Docs)|Design a whiteboard (Excalidraw / Figma)|Design a video player (YouTube / Netflix UI)|Design a real-time dashboard with charts|Design an e-commerce product listing and cart|Design a Kanban board with drag and drop|Design a notification center|Design a data table with sort, filter and virtualization|Design a rich text editor|Design a comments / threaded discussion system"],
];

const PRODUCT = [
  "Problem discovery: list 10 real problems people face repeatedly",
  "Talk to 5 target users and record what they say",
  "Score and shortlist ideas (pain, frequency, willingness to pay)",
  "Select one product idea",
  "Define the MVP: smallest thing that solves the problem",
  "Build and ship v1",
  "Put the product live on a public URL",
  "Onboard the first real users",
  "Collect feedback and fix the top 3 issues",
  "Publish a case study / demo video",
  "Write the next-30-days list",
];

const JOB = [
  "Resume: one page, impact-first, ATS friendly",
  "LinkedIn profile polished",
  "GitHub: pinned projects with strong READMEs",
  "Portfolio / case studies page",
  "Target company list (20+)",
  "Outreach: 10 referral messages per week",
  "Applications sent (track them in the Applications tab)",
  "Mock interviews with a friend or peer",
  "Salary research and negotiation notes",
  "Follow up on every open application",
];

// ---------- builders ----------
const segs = (r) => r[2].split(" · ");
const uniq = (arr) => [...new Set(arr)];

function fromRoadmap(prefix) {
  const out = [];
  PLAN.days.forEach((r) =>
    segs(r).forEach((s) => {
      if (s.startsWith(prefix + ": ")) out.push({ title: s.slice(prefix.length + 2), day: r[0] });
    })
  );
  const seen = new Set();
  return out.filter((x) => (seen.has(x.title) ? false : (seen.add(x.title), true)));
}

const mk = (track, group, title, extra = {}) => ({ id: `${track}:${group || ""}:${title}`, title, group, ...extra });

function buildDsa() {
  if (NEETCODE_ROWS.length) {
    return NEETCODE_ROWS.map((r) =>
      mk("dsa", r.Category, r.Problem, { day: r["Round 1 Day"], sub: r["Round 2 Day"] ? `Round 2: Day ${r["Round 2 Day"]}` : "" })
    );
  }
  const items = [];
  Object.entries(NEETCODE).forEach(([cat, list]) => list.split("|").forEach((t) => items.push(mk("dsa", cat, t))));
  return items;
}
function buildDdia() {
  if (DDIA_ROWS.length) {
    const num = (r) => Number((r["Chapter (1st Ed)"].match(/Ch (\d+)/) || [])[1]) || 0;
    const ed = (e) => DDIA_ROWS.filter((r) => r.Edition.startsWith(e)).sort((a, b) => num(a) - num(b));
    const toItem = (r) => mk("ddia", r.Edition, r["Chapter (1st Ed)"], {
      sub: [r["Plan Days"], r["2nd Ed Chapter(s)"] && "2nd ed: " + r["2nd Ed Chapter(s)"], r["Pairs With"] && "Pairs with: " + r["Pairs With"]].filter(Boolean).join(" · "),
    });
    return [
      ...ed("1st").map(toItem),
      ...ed("2nd").map(toItem),
      mk("ddia", "Wrap-up", "Compare 1st vs 2nd edition: what changed"),
      mk("ddia", "Wrap-up", "Final review: update trackers, list 5 open questions"),
    ];
  }
  return [
    ...DDIA_1E.map((t, i) => mk("ddia", "1st edition", `Ch ${i + 1}: ${t}`)),
    ...DDIA_2E.map((t, i) => mk("ddia", "2nd edition", `Ch ${i + 1}: ${t}`)),
    mk("ddia", "Wrap-up", "Compare 1st vs 2nd edition: what changed"),
    mk("ddia", "Wrap-up", "Final review: update trackers, list 5 open questions"),
  ];
}
function buildSd() {
  const be = fromRoadmap("SD").map((x) => mk("sd", "Backend / General", x.title, { day: x.day }));
  const fe = [];
  FRONTEND_SD.forEach(([g, list]) => list.split("|").forEach((t) => fe.push(mk("sd", "Frontend: " + g, t))));
  return [...be, ...fe];
}

export const TRACKS = [
  {
    id: "ai", name: "AI / Machine Learning", icon: "🤖", color: "#7c5cff",
    desc: "Data tools, stats, LLM apps, RAG, agents, evals and deployment.",
    items: fromRoadmap("AI").map((x) => mk("ai", "", x.title, { day: x.day })),
  },
  {
    id: "ml", name: "ML Theory", icon: "📐", color: "#a855f7",
    desc: "The maths and theory behind models, one concept at a time.",
    items: fromRoadmap("ML theory").map((x) => mk("ml", "", x.title, { day: x.day })),
  },
  {
    id: "dsa", name: "DSA (NeetCode 150)", icon: "🧩", color: "#e07a1f",
    desc: "150 problems by pattern. Solve and understand first, then redo without solutions.",
    items: buildDsa(), notes: true,
  },
  {
    id: "sd", name: "System Design", icon: "🏗️", color: "#0ea5a4",
    desc: "Backend and general topics plus a full frontend system design section.",
    items: buildSd(),
  },
  {
    id: "ddia", name: "DDIA", icon: "📚", color: "#3b6fd4",
    desc: "Designing Data-Intensive Applications: 1st edition, 2nd edition and a comparison.",
    items: buildDdia(),
  },
  {
    id: "tech", name: "Technical Interview Prep", icon: "🎯", color: "#ef4444",
    desc: "JavaScript, React, Next.js, Node, databases, CS fundamentals and mock interviews.",
    items: fromRoadmap("Tech Prep").map((x) => mk("tech", "", x.title, { day: x.day })),
  },
  {
    id: "go", name: "Go", icon: "🐹", color: "#06b6d4",
    desc: "50 sessions from hello world to production services.",
    items: GO.map((t, i) => mk("go", "", `Go ${i + 1}/50 · ${t}`)),
  },
  {
    id: "rust", name: "Rust", icon: "🦀", color: "#b45309",
    desc: "A short early pass and then 50 deeper sessions.",
    items: [...RUST_EARLY.map((t, i) => mk("rust", "Early pass", `Rust early ${i + 1}/8 · ${t}`)), ...RUST.map((t, i) => mk("rust", "Core", `Rust ${i + 1}/50 · ${t}`))],
  },
  {
    id: "startups", name: "Startup Research", icon: "🚀", color: "#16a34a",
    desc: "Study real products: what problem, who for, why now, how they make money.",
    items: STARTUP_ROWS.length
      ? STARTUP_ROWS.map((r) => mk("startups", r.Region, r.Startup, { day: r["Plan Day"], sub: r["Why study this"] }))
      : fromRoadmap("Startup").map((x) => mk("startups", "", x.title, { day: x.day })),
  },
  {
    id: "product", name: "Build a Product", icon: "🛠️", color: "#db2777",
    desc: "From problem discovery to a live product with real users.",
    items: PRODUCT.map((t) => mk("product", "", t)),
  },
  {
    id: "job", name: "Job Hunt", icon: "💼", color: "#475569",
    desc: "Resume, outreach, applications and negotiation.",
    items: JOB.map((t) => mk("job", "", t)),
  },
];

export const TRACK_MAP = Object.fromEntries(TRACKS.map((t) => [t.id, t]));
