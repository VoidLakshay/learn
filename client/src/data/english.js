import { buildLibrary } from "./content.js";

export const ENGLISH_GROUPS = ["Grammar", "Speaking", "Vocabulary", "Workplace", "Writing"];

const files = import.meta.glob("./english/*.md", { query: "?raw", import: "default", eager: true });
const lib = buildLibrary(files, ENGLISH_GROUPS, "en");

export const ENGLISH = {
  key: "english",
  base: "/english",
  title: "English",
  blurb: "Grammar, pronunciation, vocabulary and professional communication. Read a lesson, say the examples out loud, then take the quiz.",
  qotd: "Practice of the day",
  noun: "Lessons",
  groupOrder: ENGLISH_GROUPS,
  sections: lib.sections,
  map: lib.map,
  all: lib.all,
};
