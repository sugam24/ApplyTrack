import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { Temporal } from "@js-temporal/polyfill";
import { clockAt, placeOf, placeOfJob, placeOfRecord, type Place } from "./places";
import { countries } from "./status";
import type { Academic } from "./Academics";
import type { Job } from "./jobs";

const zoneOf = (city: string, country: string, name = "") => {
  const p = placeOf(city, country, name);
  return p && "zone" in p ? p.zone : p ? "ask" : "";
};

describe("where a place is", () => {
  it("knows every country in the country list, with zones this system has", () => {
    for (const c of countries) {
      const z = zoneOf("", c);
      if (["United States", "Canada", "Australia"].includes(c)) expect(z, c).toBe("ask");
      else {
        expect(z, c).toMatch(/\//);
        expect(existsSync("/usr/share/zoneinfo/" + z), z).toBe(true);
        expect(() => Temporal.Now.zonedDateTimeISO(z), z).not.toThrow();
      }
    }
  });
  it.each([
    ["Austin, TX", "United States", "America/Chicago"],
    ["Austin", "United States", "America/Chicago"],
    ["El Paso, Texas", "United States", "America/Denver"],
    ["West Lafayette, IN", "United States", "America/New_York"],
    ["Tempe, Arizona 85281", "USA", "America/Phoenix"],
    ["Cambridge (MA)", "United States", "America/New_York"],
    ["Portland, OR", "United States", "America/Los_Angeles"],
    ["Portland, ME", "United States", "America/New_York"],
    ["Portland", "United States", "ask"],
    ["CA", "United States", "America/Los_Angeles"],
    ["Honolulu", "United States", "Pacific/Honolulu"],
    ["Knoxville, TN", "United States", "America/New_York"],
    ["Nashville, TN", "United States", "America/Chicago"],
    ["London, Ontario", "Canada", "America/Toronto"],
    ["Perth", "Australia", "Australia/Perth"],
    ["Aachen", "Germany", "Europe/Berlin"],
    ["Denpasar", "Indonesia", "Asia/Makassar"],
    ["", "Germany", "Europe/Berlin"],
    ["Berlin, Germany", "", "Europe/Berlin"],
    ["Austin, Texas", "", "America/Chicago"],
    ["Seattle, WA", "", "America/Los_Angeles"],
    ["München", "", "Europe/Berlin"],
    ["Remote", "", ""],
    ["Atlanta, Georgia", "", "America/New_York"],
    ["", "", ""],
    ["Somewhere", "Atlantis", ""],
  ])("%s / %s → %s", (city, country, zone) => expect(zoneOf(city, country)).toBe(zone));

  it("guesses from a university's name only when it points one way", () => {
    const us = (n: string) => zoneOf("", "United States", n);
    expect(us("Arizona State University")).toBe("America/Phoenix");
    expect(us("University of Washington")).toBe("America/Los_Angeles");
    expect(us("Washington University in St. Louis")).toBe("America/Chicago");
    expect(us("George Washington University")).toBe("America/New_York");
    expect(us("University of Texas at El Paso")).toBe("America/Denver");
    expect(us("Purdue University")).toBe("ask");
    const p = placeOf("", "United States", "Arizona State University") as Place;
    expect(p.how).toBe("name");
  });

  const rec = (kind: Academic["kind"], id: string, fields: Record<string, string>, links: string[] = []): Academic => ({
    id, kind, name: id, status: "Researching", archived: false, links, body: { fields, checklist: [], contacts: [], recommenders: [] },
  });
  it("uses the linked university, a chosen zone first, and asks when it cannot know", () => {
    const uni = rec("University", "Example State", { Country: "United States", City: "Madison, WI" });
    const byId = new Map([[uni.id, uni]]);
    const at = (a: Academic, m = byId) => placeOfRecord(a, m) as Place;
    expect(at(rec("Professor", "Ada", {}, [uni.id]))).toMatchObject({ zone: "America/Chicago", where: "Madison" });
    expect(at(rec("Professor", "Ada", { "Time zone": "Europe/Paris" }, [uni.id]))).toMatchObject({ zone: "Europe/Paris", where: "Paris time" });
    expect(at(rec("Scholarship", "Award", { Country: "Germany" }))).toMatchObject({ zone: "Europe/Berlin", where: "Germany" });
    expect(placeOfRecord(rec("Professor", "Ada", {}), byId)).toHaveProperty("ask");
    const bare = rec("University", "Bare", {});
    expect(placeOfRecord(rec("Professor", "Ada", {}, ["Bare"]), new Map([["Bare", bare]]))).toHaveProperty("ask");
    const job = (location: string, country: string) => ({ details: { location, country } }) as unknown as Job;
    expect(placeOfJob(job("Berlin, Germany", ""))).toMatchObject({ zone: "Europe/Berlin", where: "Berlin" });
    expect(placeOfJob(job("Remote", ""))).toBeNull();
  });
});

describe("the clock there", () => {
  const at = (iso: string, zone: string, country = "") => clockAt({ zone, country }, new Date(iso), "Asia/Kathmandu")!;
  it("says when office hours are on, and until when on your clock", () => {
    // Tuesday 22 December 2026, 15:00 in Berlin.
    expect(at("2026-12-22T14:00:00Z", "Europe/Berlin")).toMatchObject({
      time: "3:00 PM", day: "Tue", mood: "good", offset: "4 h 45 min behind you", until: "9:45 PM",
    });
  });
  it("gives the next office hours in both times", () => {
    const night = at("2026-12-22T04:00:00Z", "America/New_York");
    expect(night).toMatchObject({ time: "11:00 PM", day: "Mon", mood: "bad", note: "Night there", offset: "10 h 45 min behind you" });
    expect(night.next).toEqual({ date: "2026-12-22", time: "19:45", local: "Tue 7:45 PM", there: "Tue 9:00 AM" });
    const early = at("2026-12-22T12:30:00Z", "America/New_York");
    expect(early).toMatchObject({ time: "7:30 AM", mood: "fair", note: "Early morning there" });
    expect(early.next!.there).toBe("Tue 9:00 AM");
    expect(at("2026-12-25T23:00:00Z", "America/New_York").next!.there).toBe("Mon 9:00 AM");
  });
  it("knows summer time, weekends and other weeks", () => {
    expect(at("2026-07-01T14:00:00Z", "America/New_York").time).toBe("10:00 AM");
    // Over the night the clocks change, 9 AM is still 9 AM.
    expect(at("2026-03-07T20:00:00Z", "America/New_York").next).toMatchObject({ date: "2026-03-09", time: "18:45", there: "Mon 9:00 AM" });
    expect(at("2026-12-20T10:00:00Z", "Europe/Berlin")).toMatchObject({ mood: "bad", note: "Weekend there" });
    expect(at("2026-12-20T10:00:00Z", "Asia/Riyadh", "saudi arabia").mood).toBe("good");
    expect(at("2026-12-25T10:00:00Z", "Asia/Riyadh", "saudi arabia").mood).toBe("bad");
    expect(at("2026-12-22T05:00:00Z", "Asia/Kathmandu").offset).toBe("same time as you");
  });
  it("changes exactly at 9 AM and 5 PM", () => {
    const b = (t: string) => at(`2026-12-22T${t}Z`, "Europe/Berlin").mood;
    expect([b("07:59:59"), b("08:00:00"), b("15:59:59"), b("16:00:00")]).toEqual(["fair", "good", "good", "fair"]);
  });
  it("leaves out a zone it does not know", () => expect(clockAt({ zone: "Mars/Olympus", country: "" })).toBeNull());
});
