import { buildLibrary, hash } from "./content.js";

export { hash };
export const GROUP_ORDER = ["Frontend", "Backend", "Data & Infra", "CS Fundamentals", "Languages", "Design & Practice", "AI", "Career"];

const files = import.meta.glob("./interview/*.md", { query: "?raw", import: "default", eager: true });
const lib = buildLibrary(files, GROUP_ORDER, "iv");

export const SECTIONS = lib.sections;
export const SECTION_MAP = lib.map;
export const ALL_QUESTIONS = lib.all;

export const INTERVIEW = {
  key: "interview",
  base: "/interview",
  title: "Interview Prep",
  blurb: "Senior-level questions with deep answers across your whole stack. Read the answer, say it out loud, then rate yourself honestly.",
  qotd: "Question of the day",
  noun: "Questions",
  groupOrder: GROUP_ORDER,
  sections: SECTIONS,
  map: SECTION_MAP,
  all: ALL_QUESTIONS,
};
