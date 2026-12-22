import { describe, expect, it } from "vitest";
import { asText, headline, summary, weekKey } from "./weekly";
import { letterStatus, limitState, words, type Letter } from "./letters";
import type { Job } from "./jobs";
import type { Academic } from "./Academics";
import type { Event } from "./schedule";

const job = (over: Partial<Job>): Job => ({ id: "j1", company: "Example Corp", title: "Data Engineer", status: "Applied", date: "", details: {}, deleted: false, history: [], serial: 1, ...over });
const prof = (over: Partial<Academic>): Academic =>
  ({ id: "a1", name: "Dr. Ada Example", kind: "Professor", status: "Contacted", archived: false, links: [], serial: 3, body: { fields: {}, checklist: [], contacts: [], recommenders: [], resources: [] }, ...over }) as Academic;
const event = (over: Partial<Event>): Event => ({ id: "e", kind: "Deadline", title: "Deadline · MSc", due: "", zone: "", target: "", date: "", state: "Upcoming", timestamp: 0, effective: "", receipt: "" , ...over }) as Event;

describe("weekly summary", () => {
  const at = "2026-12-21";
  it("puts sent, replies, due and follow-ups in their weeks", () => {
    const s = summary(
      at,
      {
        jobs: [
          job({ date: "2026-12-16", history: ["2026-12-18 09:00:00 UTC · Interview", "2026-12-16 09:00:00 UTC · Added · Applied"] }),
          job({ id: "j2", serial: 2, company: "Quiet Co", date: "2026-11-20", history: ["2026-11-20 09:00:00 UTC · Added · Applied"] }),
          job({ id: "j3", serial: 3, company: "Old Co", date: "2026-12-01" }),
        ],
        academics: [prof({ body: { fields: {}, checklist: [], contacts: [{ date: "2026-12-19", direction: "Reply", notes: "Happy to talk" }], recommenders: [], resources: [] } as Academic["body"] })],
        drops: [],
        emails: [{ id: "m", target: "a1", sent: "2026-12-15", recipient: "", template: "", subject: "PhD question", body: "" }],
        letters: [{ id: "l", record: "a1", kind: "Research proposal", status: "final", word_limit: 0, added: "", versions: [{ id: "v", file: "", text: "x", added: "2026-12-10 10:00:00", submitted: "2026-12-20", note: "" }] }],
        events: [
          event({ target: "a1", date: "2026-12-24", title: "Contact by · Dr. Ada Example" }),
          event({ target: "a1", date: "2026-12-29", title: "Too late" }),
          event({ kind: "Follow-up", target: "j3", date: "2026-12-20", title: "Follow up · Old Co" }),
        ],
      },
      14,
    );
    expect(s.sent.map((x) => x.what)).toEqual(["Email: PhD question", "Applied", "Research proposal submitted"]);
    expect(s.replies.map((x) => x.what)).toEqual(["Now Interview", "Replied: Happy to talk"]);
    expect(s.due.map((x) => x.what)).toEqual(["Contact by"]);
    expect(s.follow.map((x) => x.label + ": " + x.what)).toEqual(["Quiet Co · Data Engineer: No reply for 31 days", "Old Co · Data Engineer: Follow-up overdue"]);
    expect(headline(s)).toContain("3 things sent");
    expect(asText(s, (d) => d)).toContain("- 2026-12-24  A3 Dr. Ada Example · Contact by\n");
  });
  it("tells when the weekly notification is due", () => {
    const w = { notify: true, day: 0, time: "18:00", quiet: 14 };
    expect(weekKey(w, new Date(2026, 11, 20, 17, 0))).toBe("");
    expect(weekKey(w, new Date(2026, 11, 20, 18, 5))).toBe("2026-12-20");
    expect(weekKey(w, new Date(2026, 11, 22, 9, 0))).toBe("2026-12-20");
    expect(weekKey(w, new Date(2026, 11, 25, 9, 0))).toBe("");
  });
});

describe("letters", () => {
  it("counts words and warns near the limit", () => {
    expect(words("  one two\nthree  ")).toBe(3);
    expect(words("")).toBe(0);
    expect(limitState(899, 1000)).toBe("ok");
    expect(limitState(950, 1000)).toBe("near");
    expect(limitState(1001, 1000)).toBe("over");
    expect(limitState(5000, 0)).toBe("ok");
  });
  it("shows the submitted day and later edits", () => {
    const v = (id: string, submitted = "") => ({ id, file: "", text: "", added: "", submitted, note: "" });
    const l: Letter = { id: "l", record: "a", kind: "SOP", status: "final", word_limit: 0, added: "", versions: [v("2"), v("1", "2026-12-20")] };
    expect(letterStatus(l)).toEqual({ key: "submitted", label: "Submitted 20 Dec 2026 · edited since" });
    expect(letterStatus({ ...l, versions: [v("1")] }).key).toBe("final");
  });
});

it("names a calendar item without a record once", () => {
  const s = { from: "2026-12-16", at: "2026-12-22", to: "2026-12-29", sent: [], replies: [], follow: [], due: [{ target: "", date: "2026-12-23", what: "", label: "Buy stamps", tag: "", track: "professional" as const }] };
  expect(asText(s as unknown as Parameters<typeof asText>[0], (d) => d)).toContain("- 2026-12-23  Buy stamps\n");
});
