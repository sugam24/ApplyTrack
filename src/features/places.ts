/* Which time zone a city, state or country is in, and whether it is a good
   time there to send an email. Everything is worked out on this computer. */
import { Temporal } from "@js-temporal/polyfill";
import type { Academic } from "./Academics";
import type { Job } from "./jobs";
import { canonical, zone as myZone } from "./schedule";
import { universityOf } from "./status";

/** Lower case, without accents or full stops: "São Paulo" and "sao paulo" are the same. */
export const plain = (s: string) =>
  s
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f.]/g, "")
    .replace(/ø/gi, "o")
    .replace(/ł/gi, "l")
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const table = (text: string) => {
  const out = new Map<string, string>();
  for (const line of text.trim().split("\n")) {
    const [zone, names] = line.split(":");
    for (const n of names.split(",")) out.set(n.trim(), zone.trim());
  }
  return out;
};

/* Countries with one zone, or one where nearly everyone lives. */
const countries = table(`
Europe/Berlin: germany, deutschland
Europe/London: united kingdom, uk, great britain, england, scotland, wales, northern ireland
Europe/Amsterdam: netherlands, the netherlands, holland
Europe/Zurich: switzerland
Europe/Stockholm: sweden
Europe/Paris: france
Asia/Tokyo: japan
Asia/Seoul: south korea, korea, republic of korea
Asia/Singapore: singapore
Asia/Kathmandu: nepal
Asia/Kolkata: india
Asia/Kabul: afghanistan
Europe/Tirane: albania
Africa/Algiers: algeria
Europe/Andorra: andorra
Africa/Luanda: angola
America/Argentina/Buenos_Aires: argentina
Asia/Yerevan: armenia
Europe/Vienna: austria
Asia/Baku: azerbaijan
Asia/Bahrain: bahrain
Asia/Dhaka: bangladesh
Europe/Minsk: belarus
Europe/Brussels: belgium
Asia/Thimphu: bhutan
America/La_Paz: bolivia
Europe/Sarajevo: bosnia and herzegovina
Africa/Gaborone: botswana
Asia/Brunei: brunei
Europe/Sofia: bulgaria
Asia/Phnom_Penh: cambodia
Africa/Douala: cameroon
America/Santiago: chile
Asia/Shanghai: china
America/Bogota: colombia
America/Costa_Rica: costa rica
Europe/Zagreb: croatia
Asia/Nicosia: cyprus
Europe/Prague: czechia, czech republic
Europe/Copenhagen: denmark
America/Santo_Domingo: dominican republic
America/Guayaquil: ecuador
Africa/Cairo: egypt
Europe/Tallinn: estonia
Africa/Addis_Ababa: ethiopia
Europe/Helsinki: finland
Asia/Tbilisi: georgia
Africa/Accra: ghana
Europe/Athens: greece
America/Guatemala: guatemala
Asia/Hong_Kong: hong kong
Europe/Budapest: hungary
Atlantic/Reykjavik: iceland
Asia/Tehran: iran
Asia/Baghdad: iraq
Europe/Dublin: ireland
Asia/Jerusalem: israel
Europe/Rome: italy
America/Jamaica: jamaica
Asia/Amman: jordan
Asia/Almaty: kazakhstan
Africa/Nairobi: kenya
Asia/Kuwait: kuwait
Asia/Bishkek: kyrgyzstan
Asia/Vientiane: laos
Europe/Riga: latvia
Asia/Beirut: lebanon
Europe/Vaduz: liechtenstein
Europe/Vilnius: lithuania
Europe/Luxembourg: luxembourg
Asia/Macau: macau
Asia/Kuala_Lumpur: malaysia
Indian/Maldives: maldives
Europe/Malta: malta
Europe/Chisinau: moldova
Europe/Monaco: monaco
Asia/Ulaanbaatar: mongolia
Europe/Podgorica: montenegro
Africa/Casablanca: morocco
Asia/Yangon: myanmar
Africa/Windhoek: namibia
Pacific/Auckland: new zealand
Africa/Lagos: nigeria
Europe/Skopje: north macedonia
Europe/Oslo: norway
Asia/Muscat: oman
Asia/Karachi: pakistan
America/Panama: panama
America/Lima: peru
Asia/Manila: philippines
Europe/Warsaw: poland
Europe/Lisbon: portugal
Asia/Qatar: qatar
Europe/Bucharest: romania
Africa/Kigali: rwanda
Asia/Riyadh: saudi arabia
Europe/Belgrade: serbia
Europe/Bratislava: slovakia
Europe/Ljubljana: slovenia
Africa/Johannesburg: south africa
Europe/Madrid: spain
Asia/Colombo: sri lanka
Asia/Taipei: taiwan
Africa/Dar_es_Salaam: tanzania
Asia/Bangkok: thailand
Africa/Tunis: tunisia
Europe/Istanbul: turkey, turkiye
Africa/Kampala: uganda
Europe/Kyiv: ukraine
Asia/Dubai: united arab emirates, uae
America/Montevideo: uruguay
Asia/Tashkent: uzbekistan
Asia/Ho_Chi_Minh: vietnam
Africa/Lusaka: zambia
Africa/Harare: zimbabwe
America/Sao_Paulo: brazil
America/Mexico_City: mexico
Asia/Jakarta: indonesia
`);

const aliases: Record<string, string> = {
  us: "united states",
  usa: "united states",
  "united states of america": "united states",
  america: "united states",
};

/** Countries where the country alone does not say what time it is. */
type Regions = { name: string; states: Map<string, string>; cities: Map<string, string>; example: string };
const regions: Record<string, Regions> = {
  "united states": {
    name: "The United States",
    example: "Austin, TX",
    states: table(`
America/New_York: ct, connecticut, de, delaware, dc, district of columbia, fl, florida, ga, georgia, in, indiana, ky, kentucky, me, maine, md, maryland, ma, massachusetts, mi, michigan, nh, new hampshire, nj, new jersey, ny, new york, nc, north carolina, oh, ohio, pa, pennsylvania, ri, rhode island, sc, south carolina, vt, vermont, va, virginia, wv, west virginia
America/Chicago: al, alabama, ar, arkansas, il, illinois, ia, iowa, ks, kansas, la, louisiana, mn, minnesota, ms, mississippi, mo, missouri, ne, nebraska, nd, north dakota, ok, oklahoma, sd, south dakota, tn, tennessee, tx, texas, wi, wisconsin
America/Denver: co, colorado, id, idaho, mt, montana, nm, new mexico, ut, utah, wy, wyoming
America/Phoenix: az, arizona
America/Los_Angeles: ca, california, nv, nevada, or, oregon, wa, washington
America/Anchorage: ak, alaska
Pacific/Honolulu: hi, hawaii
`),
    cities: table(`
America/New_York: new york, new york city, nyc, brooklyn, bronx, queens, ithaca, syracuse, buffalo, albany, stony brook, troy, binghamton, west point, boston, cambridge, amherst, worcester, medford, waltham, lowell, new haven, storrs, hartford, providence, hanover, durham, orono, princeton, new brunswick, newark, hoboken, camden, philadelphia, pittsburgh, state college, university park, bethlehem, harrisburg, baltimore, college park, bethesda, gaithersburg, washington dc, washington d c, george washington, georgetown, charlottesville, blacksburg, fairfax, williamsburg, norfolk, richmond, raleigh, chapel hill, charlotte, winston-salem, greensboro, clemson, charleston, atlanta, athens, augusta, savannah, gainesville, tallahassee, miami, coral gables, orlando, tampa, jacksonville, boca raton, fort lauderdale, daytona beach, melbourne, columbus, cleveland, cincinnati, dayton, akron, toledo, ann arbor, detroit, east lansing, lansing, kalamazoo, grand rapids, houghton, west lafayette, indianapolis, notre dame, south bend, muncie, lexington, louisville, knoxville, chattanooga, johnson city, morgantown, virginia tech, georgia tech
America/Chicago: chicago, evanston, urbana, champaign, urbana-champaign, urbana champaign, carbondale, peoria, madison, milwaukee, minneapolis, st paul, saint paul, twin cities, duluth, iowa city, ames, des moines, st louis, saint louis, rolla, kansas city, lawrence, wichita, lincoln, omaha, norman, stillwater, tulsa, oklahoma city, austin, dallas, houston, san antonio, college station, fort worth, lubbock, waco, denton, richardson, plano, corpus christi, galveston, edinburg, new orleans, baton rouge, shreveport, little rock, tuscaloosa, birmingham, auburn, huntsville, mobile, montgomery, starkville, hattiesburg, nashville, memphis, murfreesboro, cookeville, bowling green, evansville, gary, fargo, grand forks, brookings, vermillion, sioux falls, pensacola
America/Denver: denver, boulder, fort collins, golden, colorado springs, salt lake city, provo, logan, ogden, albuquerque, santa fe, los alamos, las cruces, socorro, laramie, cheyenne, bozeman, missoula, butte, billings, boise, pocatello, el paso, rapid city
America/Phoenix: tempe, tucson, phoenix, flagstaff, scottsdale, mesa
America/Los_Angeles: los angeles, san francisco, san diego, san jose, berkeley, stanford, palo alto, mountain view, menlo park, sunnyvale, santa clara, cupertino, davis, irvine, santa barbara, santa cruz, riverside, merced, pasadena, claremont, sacramento, fresno, long beach, fullerton, san luis obispo, la jolla, oakland, malibu, seattle, bellevue, redmond, tacoma, spokane, pullman, bellingham, corvallis, eugene, beaverton, hillsboro, las vegas, reno, moscow, caltech
America/Anchorage: anchorage, fairbanks, juneau
Pacific/Honolulu: honolulu, manoa, hilo
`),
  },
  canada: {
    name: "Canada",
    example: "Edmonton, Alberta",
    states: table(`
America/Toronto: on, ontario, qc, quebec
America/Vancouver: bc, british columbia
America/Edmonton: ab, alberta
America/Winnipeg: mb, manitoba
America/Regina: sk, saskatchewan
America/Halifax: ns, nova scotia, nb, new brunswick, pe, prince edward island
America/St_Johns: nl, newfoundland, newfoundland and labrador
`),
    cities: table(`
America/Toronto: toronto, ottawa, waterloo, hamilton, london, kingston, guelph, windsor, mississauga, sudbury, montreal, quebec city, sherbrooke, laval, mcgill
America/Vancouver: vancouver, victoria, burnaby, kelowna, prince george
America/Edmonton: edmonton, calgary, lethbridge
America/Winnipeg: winnipeg
America/Regina: saskatoon, regina
America/Halifax: halifax, fredericton, moncton, charlottetown
America/St_Johns: st john's, st johns
`),
  },
  australia: {
    name: "Australia",
    example: "Perth, WA",
    states: table(`
Australia/Sydney: nsw, new south wales, act, australian capital territory
Australia/Melbourne: vic, victoria
Australia/Brisbane: qld, queensland
Australia/Adelaide: sa, south australia
Australia/Perth: wa, western australia
Australia/Hobart: tas, tasmania
Australia/Darwin: nt, northern territory
`),
    cities: table(`
Australia/Sydney: sydney, canberra, newcastle, wollongong, armidale
Australia/Melbourne: melbourne, geelong, clayton, monash, la trobe
Australia/Brisbane: brisbane, gold coast, townsville, cairns, st lucia
Australia/Adelaide: adelaide
Australia/Perth: perth, crawley
Australia/Hobart: hobart
Australia/Darwin: darwin
`),
  },
  russia: {
    name: "Russia",
    example: "Novosibirsk",
    states: new Map(),
    cities: table(`
Europe/Moscow: moscow, st petersburg, saint petersburg, kazan, nizhny novgorod, dolgoprudny, sochi
Asia/Yekaterinburg: yekaterinburg, ekaterinburg, chelyabinsk
Asia/Novosibirsk: novosibirsk
Asia/Tomsk: tomsk
Asia/Vladivostok: vladivostok
`),
  },
};

/** Cities away from the usual zone of their country, by country. */
const exceptions: Record<string, Map<string, string>> = {
  brazil: table(`America/Manaus: manaus, boa vista, porto velho, cuiaba, campo grande\nAmerica/Rio_Branco: rio branco`),
  mexico: table(`America/Tijuana: tijuana, mexicali, ensenada\nAmerica/Hermosillo: hermosillo, ciudad obregon\nAmerica/Cancun: cancun\nAmerica/Mazatlan: la paz, culiacan, mazatlan`),
  indonesia: table(`Asia/Makassar: denpasar, bali, makassar, manado, mataram, balikpapan, samarinda\nAsia/Jayapura: jayapura, ambon, manokwari`),
  spain: table(`Atlantic/Canary: las palmas, la laguna, tenerife, santa cruz de tenerife, las palmas de gran canaria`),
  portugal: table(`Atlantic/Azores: ponta delgada, azores`),
  chile: table(`America/Punta_Arenas: punta arenas`),
};

/** Well-known cities, for places written without a country. */
const world = table(`
Europe/Berlin: berlin, munich, munchen, hamburg, cologne, koln, frankfurt, stuttgart, dresden, leipzig, aachen, bonn, heidelberg, karlsruhe, darmstadt, freiburg, gottingen, tubingen, saarbrucken, potsdam
Europe/London: london, oxford, edinburgh, glasgow, manchester, bristol
Europe/Paris: paris, lyon, grenoble, toulouse
Europe/Zurich: zurich, lausanne, geneva, basel, bern
Europe/Amsterdam: amsterdam, delft, eindhoven, utrecht, leiden, groningen
Europe/Stockholm: stockholm, uppsala, lund, gothenburg
Europe/Copenhagen: copenhagen, aarhus
Europe/Oslo: oslo, trondheim, bergen
Europe/Helsinki: helsinki, espoo
Europe/Vienna: vienna, graz
Europe/Rome: rome, milan, turin, bologna
Europe/Madrid: madrid, barcelona, valencia
Europe/Dublin: dublin
Europe/Brussels: brussels, leuven, ghent
Asia/Tokyo: tokyo, kyoto, osaka
Asia/Seoul: seoul, daejeon
Asia/Shanghai: beijing, shanghai, shenzhen, hangzhou
Asia/Kathmandu: kathmandu, lalitpur, pokhara, bhaktapur
Asia/Kolkata: bangalore, bengaluru, delhi, new delhi, mumbai, hyderabad, chennai, pune, kolkata
Asia/Dubai: dubai, abu dhabi
`);

export type Place = {
  zone: string;
  /** What to call it: "Austin", "Germany", "New York time". */
  where: string;
  /** How it is known; "name" is a guess from the university's name. */
  how: "set" | "place" | "name";
  country: string;
};
/** Known country with several zones, but no city or state to tell them apart. */
export type Unsure = { ask: string };

export const shortZone = (z: string) => z.split("/").at(-1)!.replace(/_/g, " ");

/** The parts of "Austin, TX" or "Cambridge (MA)", plain, the most exact first. */
const pieces = (s: string) => s.split(/[,;/()|·]|\s[-–]\s/).map((x) => x.trim()).filter((x) => x && !/^(remote|hybrid|on-?site)$/i.test(x));

function countryKey(value: string) {
  const v = plain(value);
  const key = aliases[v] ?? v;
  return key in regions || countries.has(key) ? key : "";
}

/** The time zone of a city and country as they are written on a record. */
export function placeOf(city: string, country: string, name = ""): Place | Unsure | null {
  const parts = pieces(city);
  let key = countryKey(country);
  // "Munich, Germany" in the city field names its country itself. Georgia is a state, too.
  const own = parts.length > 1 ? countryKey(parts.at(-1)!) : "";
  if (!key && own && plain(parts.at(-1)!) !== "georgia") key = own;
  const where = parts[0] ?? "";
  const known = (zone: string, label: string, how: Place["how"] = "place"): Place => ({ zone, where: label, how, country: key });
  const region = regions[key];
  if (region) {
    const at = parts.map(plain);
    // A state settles it, except for the few towns on the other side of its line.
    const state = at.slice(at.length > 1 ? 1 : 0).map((p) => region.states.get(p.replace(/\s\d{4,5}(-\d{4})?$/, ""))).find(Boolean);
    const town = region.cities.get(at[0] ?? "");
    const split = ["el paso", "rapid city", "pensacola", "evansville", "gary", "bowling green", "knoxville", "chattanooga", "johnson city", "moscow"];
    if (town && (!state || split.includes(at[0]))) return known(town, where);
    if (state) return known(state, where);
    for (const p of at.slice(1)) if (region.cities.has(p)) return known(region.cities.get(p)!, where);
    const guess = fromName(name, region);
    if (guess) return known(guess, shortZone(guess) + " time", "name");
    return { ask: `${region.name} has several time zones. Add the city and state to the ${name ? "university" : "record"}, such as “${region.example}”, to see the local time.` };
  }
  if (key) {
    const special = parts.map((p) => exceptions[key]?.get(plain(p))).find(Boolean);
    return known(special ?? countries.get(key)!, where || country.trim() || parts.at(-1)!);
  }
  if (country.trim()) return null;
  // No country: only a city that needs no explaining, or one with its state after it.
  if (where) {
    const us = regions["united states"];
    const code = parts[1] && (/^[A-Z]{2}$/.test(parts[1]) ? !["DE", "IN", "CA", "CO", "GA", "AR", "IL", "MA", "PA"].includes(parts[1]) : parts[1].length > 2);
    const state = code ? us.states.get(plain(parts[1])) : undefined;
    if (state) return { ...known(us.cities.get(plain(where)) ?? state, where), country: "united states" };
    const city = world.get(plain(where));
    if (city && parts.length === 1) return known(city, where);
  }
  return null;
}

/** A state or city in a university's name, when everything in it points to one zone. */
function fromName(name: string, region: Regions) {
  const text = " " + plain(name).replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ") + " ";
  const find = (m: Map<string, string>) =>
    [...m].filter(([n]) => n.length > 3 && text.includes(" " + n.replace(/-/g, " ") + " ")).map(([, z]) => z);
  // A city says more than a state: Washington University in St. Louis is not on the west coast.
  for (const zones of [find(region.cities), find(region.states)]) {
    const unique = new Set(zones);
    if (unique.size === 1) return zones[0];
    if (unique.size > 1) return "";
  }
  return "";
}

/** Where a professor, program, scholarship or university is. */
export function placeOfRecord(a: Academic, byId: Map<string, Academic>): Place | Unsure | null {
  const uni = a.kind === "University" ? a : universityOf(a, byId);
  const f = uni?.body.fields ?? {};
  const country = f.Country || a.body.fields.Country || "";
  const set = a.body.fields["Time zone"] || f["Time zone"];
  if (set) {
    const own = a.body.fields["Time zone"] && uni !== a;
    return { zone: set, where: own ? shortZone(set) + " time" : pieces(f.City ?? "")[0] ?? shortZone(set) + " time", how: "set", country: plain(country) };
  }
  if (!uni && !country)
    return a.kind === "Professor" ? { ask: "Link the professor's university, with its city and country, to see the local time there." } : null;
  const place = placeOf(f.City ?? "", country, uni?.name ?? "");
  if (!place && a.kind === "Professor" && !country) return { ask: `Add the country and city of ${uni!.name} to see the local time there.` };
  return place;
}

/** Where a job is; remote jobs have no place of their own. */
export function placeOfJob(j: Job): Place | Unsure | null {
  return placeOf(j.details.location ?? "", j.details.country ?? "");
}

/* ---------- the clock ---------- */

/** Days off by country, 6 is Saturday and 7 Sunday. Everywhere else both. */
const weekends: Record<string, number[]> = Object.fromEntries([
  ...["saudi arabia", "egypt", "jordan", "kuwait", "qatar", "bahrain", "oman", "iraq", "algeria", "bangladesh", "israel", "maldives"].map((c) => [c, [5, 6]]),
  ["iran", [4, 5]],
  ["afghanistan", [4, 5]],
  ["nepal", [6]],
]);
const OPEN = 9;
const CLOSE = 17;

export type Clock = {
  time: string;
  day: string;
  /** "same time as you", "3 h 45 min behind you". */
  offset: string;
  /** good: office hours. fair: a workday, a little early or late. bad: night or a day off. */
  mood: "good" | "fair" | "bad";
  /** "Good time to email", "Early morning there"… */
  note: string;
  /** The start of the next office hours, unless they are now. */
  next?: { date: string; time: string; local: string; there: string };
  /** While office hours last: when they end, on the person's own clock. */
  until?: string;
};

const hm = (z: Temporal.ZonedDateTime) => z.toPlainTime().toLocaleString("en-US", { hour: "numeric", minute: "2-digit" });
const weekday = (z: Temporal.ZonedDateTime) => z.toPlainDate().toLocaleString("en-GB", { weekday: "short" });

/** The time in a zone and whether it is a good moment for an email there, or null for an unknown zone. */
export function clockAt(place: Pick<Place, "zone" | "country">, now = new Date(), mine = myZone()): Clock | null {
  let there: Temporal.ZonedDateTime;
  try {
    there = Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(canonical(place.zone));
  } catch {
    return null;
  }
  const here = there.withTimeZone(mine);
  const minutes = Math.round((there.offsetNanoseconds - here.offsetNanoseconds) / 6e10);
  const h = Math.floor(Math.abs(minutes) / 60);
  const m = Math.abs(minutes) % 60;
  const offset = minutes
    ? [h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ") + (minutes > 0 ? " ahead of you" : " behind you")
    : "same time as you";
  const off = weekends[place.country] ?? [6, 7];
  const works = (z: Temporal.ZonedDateTime) => !off.includes(z.dayOfWeek);
  const base = { time: hm(there), day: weekday(there), offset };
  const at = (hour: number) => there.toPlainDate().toZonedDateTime({ timeZone: there.timeZoneId, plainTime: Temporal.PlainTime.from({ hour }) });
  if (works(there) && there.hour >= OPEN && there.hour < CLOSE)
    return { ...base, mood: "good", note: "Good time to email", until: hm(at(CLOSE).withTimeZone(mine)) };
  let open = at(OPEN);
  while (!works(open) || Temporal.ZonedDateTime.compare(open, there) <= 0) open = open.add({ days: 1 });
  const local = open.withTimeZone(mine);
  const next = {
    date: local.toPlainDate().toString(),
    time: local.toPlainTime().toString().slice(0, 5),
    local: `${weekday(local)} ${hm(local)}`,
    there: `${weekday(open)} ${hm(open)}`,
  };
  const h24 = there.hour;
  const fair = works(there) && ((h24 >= 7 && h24 < OPEN) || (h24 >= CLOSE && h24 < 20));
  const note = !works(there)
    ? h24 >= 7 && h24 < 22
      ? "Weekend there"
      : "Weekend night there"
    : h24 < 5 || h24 >= 22
      ? "Night there"
      : h24 < OPEN
        ? "Early morning there"
        : "Evening there";
  return { ...base, mood: fair ? "fair" : "bad", note, next };
}
