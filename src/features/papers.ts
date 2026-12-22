/* Paper reviews: papers read by hand and linked to professors. */
export type Paper = {
  id: string;
  title: string;
  authors: string;
  year: string;
  venue: string;
  link: string;
  file: string;
  status: "to_read" | "reading" | "done";
  rating: number;
  summary: string;
  ideas: string;
  strengths: string;
  weaknesses: string;
  relevance: string;
  questions: string;
  notes: string;
  added: string;
  updated: string;
  records: string[];
};
export const blankPaper = (records: string[] = []): Paper => ({
  id: "",
  title: "",
  authors: "",
  year: "",
  venue: "",
  link: "",
  file: "",
  status: "to_read",
  rating: 0,
  summary: "",
  ideas: "",
  strengths: "",
  weaknesses: "",
  relevance: "",
  questions: "",
  notes: "",
  added: "",
  updated: "",
  records,
});
export const statusNames: Record<Paper["status"], string> = { to_read: "To read", reading: "Reading", done: "Done" };
/** The review notes, in the order the form shows them. */
export const reviewFields: { key: keyof Paper; label: string; hint: string }[] = [
  { key: "summary", label: "Summary", hint: "What the paper does, in your own words" },
  { key: "ideas", label: "Key ideas", hint: "Methods, results and the main contribution" },
  { key: "strengths", label: "Strengths", hint: "" },
  { key: "weaknesses", label: "Weaknesses and open questions", hint: "" },
  { key: "relevance", label: "Relevance to my research", hint: "How it connects to what you want to do" },
  { key: "questions", label: "Questions to ask the professor", hint: "For an email or a meeting" },
  { key: "notes", label: "Free notes", hint: "" },
];
/** One line for lists: "A. Example, B. Sample · NeurIPS 2025". */
export function citeLine(p: Paper) {
  return [p.authors, [p.venue, p.year].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
}
/** Words to search a paper by. */
export function paperText(p: Paper, names: (id: string) => string) {
  return [p.title, p.authors, p.venue, p.year, ...reviewFields.map((f) => String(p[f.key])), ...p.records.map(names)].join(" ");
}
/** A pasted DOI ("10.1000/xyz", "doi:10.1000/xyz") or bare address as a link that opens. */
export function paperLink(value: string) {
  const v = value.trim();
  const doi = /^(?:doi:\s*)?(10\.\d{4,9}\/\S+)$/i.exec(v);
  if (doi) return "https://doi.org/" + doi[1];
  return /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/?#]\S*)?$/i.test(v) ? "https://" + v : v;
}
