//! "Add by pasting a link": downloads one public page or job board API answer
//! and reads the details from it. Only https, no cookies or logins, nothing
//! about the person is sent, a time limit and a size cap, no local or private
//! addresses, and the page's own scripts never run. Everything found is shown
//! to the person to check before anything is saved.
use crate::storage::Result;
use regex::Regex;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::net::{IpAddr, SocketAddr, ToSocketAddrs};
use std::sync::OnceLock;
use std::time::Duration;

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Field {
    pub value: String,
    /// Where it came from, for example "Greenhouse job board" or "Page text".
    pub source: String,
    /// False when the value was guessed from loose text and needs a look.
    pub sure: bool,
}

#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Fetched {
    /// "job" or "program".
    pub kind: String,
    pub url: String,
    /// How the page was read, for the review form.
    pub via: String,
    pub fields: BTreeMap<String, Field>,
    /// The advert as plain text, kept with the record as an offline copy.
    pub text: String,
}

const UA: &str = "ApplyTrack/1.10 (reads one public page on request)";
const LIMIT: usize = 3_000_000;
const BOARD_LIMIT: usize = 25_000_000;

/// Sites that need a login or refuse automatic reading.
const WALLED: [(&str, &str); 5] = [
    ("linkedin.com", "LinkedIn"),
    ("indeed.", "Indeed"),
    ("glassdoor.", "Glassdoor"),
    ("joinhandshake.com", "Handshake"),
    ("xing.com", "XING"),
];

pub fn walled(host: &str) -> Option<&'static str> {
    let host = host.trim_start_matches("www.");
    WALLED.iter().find(|(h, _)| {
        if h.ends_with('.') {
            host.starts_with(h) || host.contains(&format!(".{h}"))
        } else {
            host == *h || host.ends_with(&format!(".{h}"))
        }
    })
    .map(|(_, name)| *name)
}

pub(crate) fn re(cell: &'static OnceLock<Regex>, pattern: &str) -> &'static Regex {
    cell.get_or_init(|| Regex::new(pattern).expect("valid pattern"))
}

/* ---------- network ---------- */

/// Addresses ApplyTrack never connects to: this computer, the local network
/// and other special ranges.
pub fn private(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            let o = v.octets();
            v.is_loopback()
                || v.is_private()
                || v.is_link_local()
                || v.is_unspecified()
                || v.is_broadcast()
                || v.is_multicast()
                || v.is_documentation()
                || o[0] == 0
                || (o[0] == 100 && (64..128).contains(&o[1]))
                || (o[0] == 192 && o[1] == 0 && o[2] == 0)
                || (o[0] == 198 && (18..20).contains(&o[1]))
                || o[0] >= 240
        }
        IpAddr::V6(v) => {
            if let Some(v4) = v.to_ipv4_mapped() {
                return private(IpAddr::V4(v4));
            }
            let s = v.segments();
            v.is_loopback()
                || v.is_unspecified()
                || v.is_multicast()
                || (s[0] & 0xfe00) == 0xfc00
                || (s[0] & 0xffc0) == 0xfe80
                || (s[0] == 0x2001 && s[1] == 0x0db8)
                || (s[0] == 0x64 && s[1] == 0xff9b)
        }
    }
}

/// Checks an address before any connection: https on the normal port, a real
/// host name that resolves only to public addresses, no user name or password.
fn allowed(url: &tauri::Url) -> Result<Vec<SocketAddr>> {
    if url.scheme() != "https" {
        return Err("Only https:// links can be read.".into());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("Links with a user name or password are not read.".into());
    }
    if url.port().is_some_and(|p| p != 443) {
        return Err("Only links on the normal https port can be read.".into());
    }
    let host = url.host_str().ok_or("This link has no web address.")?;
    if host.parse::<IpAddr>().is_ok() || host.starts_with('[') || host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local") || !host.contains('.') {
        return Err("Links to this computer or the local network are not read.".into());
    }
    let addrs: Vec<SocketAddr> = (host, 443)
        .to_socket_addrs()
        .map_err(|_| "That web address could not be found. Check the link and your connection.")?
        .collect();
    if addrs.is_empty() || addrs.iter().any(|a| private(a.ip())) {
        return Err("Links to this computer or the local network are not read.".into());
    }
    Ok(addrs)
}

pub enum Want {
    Page,
    Json,
    /// A Workday search request (POST) is never needed: job pages answer GET.
    BigJson,
}

/// Downloads one address, following at most five redirects, each checked
/// again. The connection goes to the addresses that were checked.
pub fn get(raw: &str, want: Want) -> Result<String> {
    let mut url = tauri::Url::parse(raw.trim()).map_err(|_| "That is not a web address.")?;
    let cap = if matches!(want, Want::BigJson) { BOARD_LIMIT } else { LIMIT };
    for _ in 0..6 {
        let addrs = allowed(&url)?;
        let host = url.host_str().unwrap_or_default().to_owned();
        let client = reqwest::blocking::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(20))
            .connect_timeout(Duration::from_secs(10))
            .user_agent(UA)
            .resolve_to_addrs(&host, &addrs)
            .https_only(true)
            .build()?;
        let accept = match want {
            Want::Page => "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
            Want::Json => "application/json",
            Want::BigJson => "application/json, application/xml;q=0.9",
        };
        let response = client
            .get(url.clone())
            .header("Accept", accept)
            .header("Accept-Language", "en")
            .send()
            .map_err(|e| {
                if e.is_timeout() {
                    "The site took too long to answer. Try again later, or paste the text instead."
                } else {
                    "The page could not be downloaded. Check the link and your connection."
                }
            })?;
        let status = response.status();
        if status.is_redirection() {
            let next = response
                .headers()
                .get("location")
                .and_then(|l| l.to_str().ok())
                .ok_or("The site sent an empty redirect.")?;
            url = url.join(next)?;
            continue;
        }
        if status.as_u16() == 401 || status.as_u16() == 403 {
            return Err("This page needs a login or refuses automatic reading. Paste the advert text instead.".into());
        }
        if status.as_u16() == 404 || status.as_u16() == 410 {
            return Err("The page was not found. The posting may have closed.".into());
        }
        if !status.is_success() {
            return Err(format!("The site answered with an error ({}). Try again later, or paste the text instead.", status.as_u16()).into());
        }
        let mut body = Vec::new();
        use std::io::Read;
        response.take(cap as u64 + 1).read_to_end(&mut body)?;
        if body.len() > cap {
            return Err("The page is too large to read.".into());
        }
        return Ok(String::from_utf8_lossy(&body).into_owned());
    }
    Err("The link redirects too many times.".into())
}

/* ---------- text helpers ---------- */

pub fn decode(s: &str) -> String {
    static ENT: OnceLock<Regex> = OnceLock::new();
    re(&ENT, r"&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z]{2,8});")
        .replace_all(s, |c: &regex::Captures| {
            let e = &c[1];
            let ch = if let Some(hex) = e.strip_prefix("#x").or_else(|| e.strip_prefix("#X")) {
                u32::from_str_radix(hex, 16).ok().and_then(char::from_u32)
            } else if let Some(dec) = e.strip_prefix('#') {
                dec.parse().ok().and_then(char::from_u32)
            } else {
                match e {
                    "amp" => Some('&'),
                    "lt" => Some('<'),
                    "gt" => Some('>'),
                    "quot" => Some('"'),
                    "apos" => Some('\''),
                    "nbsp" => Some(' '),
                    "ndash" => Some('–'),
                    "mdash" => Some('—'),
                    "euro" => Some('€'),
                    "pound" => Some('£'),
                    "rsquo" | "lsquo" => Some('’'),
                    "rdquo" | "ldquo" => Some('"'),
                    "hellip" => Some('…'),
                    "bull" => Some('•'),
                    "uuml" => Some('ü'),
                    "ouml" => Some('ö'),
                    "auml" => Some('ä'),
                    "szlig" => Some('ß'),
                    _ => None,
                }
            };
            ch.map(String::from).unwrap_or_else(|| c[0].to_owned())
        })
        .into_owned()
}

/// Turns HTML into readable text with line breaks between blocks.
pub fn text_of(html: &str) -> String {
    static DROP: OnceLock<Regex> = OnceLock::new();
    static BREAK: OnceLock<Regex> = OnceLock::new();
    static TAG: OnceLock<Regex> = OnceLock::new();
    static SPACE: OnceLock<Regex> = OnceLock::new();
    static LINES: OnceLock<Regex> = OnceLock::new();
    let s = re(&DROP, r"(?is)<(script|style|noscript|svg|template|head)\b.*?</(script|style|noscript|svg|template|head)\s*>|<!--.*?-->").replace_all(html, " ");
    let s = re(&BREAK, r"(?i)<br\s*/?>|</(p|div|li|h[1-6]|tr|dt|dd|section|article|ul|ol|table|header|footer)\s*>|<li[^>]*>").replace_all(&s, "\n");
    let s = re(&TAG, r"(?s)<[^>]*>").replace_all(&s, " ");
    let s = decode(&s);
    let s = re(&SPACE, r"[ \t\u{a0}\r]+").replace_all(&s, " ");
    let s = re(&LINES, r"\s*\n\s*(\n\s*)+").replace_all(&s, "\n\n");
    s.lines().map(str::trim).collect::<Vec<_>>().join("\n").trim().to_owned()
}

pub(crate) fn clip(s: &str, n: usize) -> String {
    let t = s.trim();
    if t.chars().count() <= n {
        t.to_owned()
    } else {
        t.chars().take(n).collect::<String>() + "…"
    }
}

/* ---------- dates and money in loose text ---------- */

const MONTHS: [&str; 12] = [
    "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
];

fn month(word: &str) -> Option<u32> {
    let w = word.to_lowercase();
    let w = w.trim_end_matches('.');
    if w.len() < 3 {
        return None;
    }
    let german = [("mär", 3), ("mai", 5), ("okt", 10), ("dez", 12), ("januar", 1), ("februar", 2), ("juni", 6), ("juli", 7)];
    if let Some((_, m)) = german.iter().find(|(g, _)| w.starts_with(g)) {
        return Some(*m);
    }
    MONTHS.iter().position(|m| w.starts_with(m)).map(|i| i as u32 + 1)
}

/// The first date in a piece of text, as YYYY-MM-DD. A date without a year is
/// placed on its next occurrence after `today` and marked unsure.
pub fn find_date(text: &str, today: chrono::NaiveDate) -> Option<(String, bool)> {
    use chrono::{Datelike, NaiveDate};
    static ISO: OnceLock<Regex> = OnceLock::new();
    static DMY_DOTS: OnceLock<Regex> = OnceLock::new();
    static DMY: OnceLock<Regex> = OnceLock::new();
    static MDY: OnceLock<Regex> = OnceLock::new();
    static DM_DOTS: OnceLock<Regex> = OnceLock::new();
    // Every date found: where it starts and ends, the day, and whether the year was written.
    let mut all: Vec<(usize, usize, NaiveDate, bool)> = Vec::new();
    let mut offer = |at: (usize, usize), d: Option<NaiveDate>, sure: bool| {
        if let Some(d) = d {
            if !all.iter().any(|x| x.0 <= at.0 && at.0 < x.1) {
                all.push((at.0, at.1, d, sure));
            }
        }
    };
    let span = |m: regex::Match| (m.start(), m.end());
    for c in re(&ISO, r"\b(20[2-4][0-9])-([01]?[0-9])-([0-3]?[0-9])\b").captures_iter(text) {
        offer(span(c.get(0)?), NaiveDate::from_ymd_opt(c[1].parse().ok()?, c[2].parse().ok()?, c[3].parse().ok()?), true);
    }
    for c in re(&DMY_DOTS, r"\b([0-3]?[0-9])\.([01]?[0-9])\.(20[2-4][0-9])\b").captures_iter(text) {
        offer(span(c.get(0)?), NaiveDate::from_ymd_opt(c[3].parse().ok()?, c[2].parse().ok()?, c[1].parse().ok()?), true);
    }
    let next = |m: u32, d: u32| -> Option<NaiveDate> {
        let this = NaiveDate::from_ymd_opt(today.year(), m, d)?;
        if this >= today { Some(this) } else { NaiveDate::from_ymd_opt(today.year() + 1, m, d) }
    };
    // "31.05." with no year, as German pages write periods ("01.02. – 31.05.").
    for c in re(&DM_DOTS, r"\b([0-3]?[0-9])\.([01]?[0-9])\.").captures_iter(text) {
        let m0 = c.get(0)?;
        if text[m0.end()..].starts_with(|ch: char| ch.is_ascii_digit()) {
            continue;
        }
        offer(span(m0), next(c[2].parse().ok()?, c[1].parse().ok()?), false);
    }
    for c in re(&DMY, r"(?i)\b([0-3]?[0-9])(?:st|nd|rd|th)?\.?\s+(?:of\s+)?([a-zäöü]{3,9})\.?,?(?:\s+(20[2-4][0-9]))?\b").captures_iter(text) {
        let Some(m) = month(&c[2]) else { continue };
        let d: u32 = c[1].parse().ok()?;
        let at = span(c.get(0)?);
        match c.get(3) {
            Some(y) => offer(at, NaiveDate::from_ymd_opt(y.as_str().parse().ok()?, m, d), true),
            None => offer(at, next(m, d), false),
        }
    }
    for c in re(&MDY, r"(?i)\b([a-z]{3,9})\.?\s+([0-3]?[0-9])(?:st|nd|rd|th)?,?(?:\s+(20[2-4][0-9]))?\b").captures_iter(text) {
        let Some(m) = month(&c[1]) else { continue };
        let d: u32 = c[2].parse().ok()?;
        let at = span(c.get(0)?);
        match c.get(3) {
            Some(y) => offer(at, NaiveDate::from_ymd_opt(y.as_str().parse().ok()?, m, d), true),
            None => offer(at, next(m, d), false),
        }
    }
    all.sort_by_key(|x| x.0);
    let first = all.first()?;
    // A period ("1 February – 31 May", "Nov 1 to Dec 15") ends on its last day.
    let pick = match all.get(1) {
        Some(second) if second.0 >= first.1 && {
            let gap = text[first.1..second.0].trim().to_lowercase();
            gap.len() <= 8 && ["–", "-", "—", "to", "until", "bis"].iter().any(|w| gap == *w || gap.trim_end_matches(':') == *w)
        } => second,
        _ => first,
    };
    Some((pick.2.to_string(), pick.3))
}

/// The date that follows one of the words in a line ("opens 1 Sept, deadline
/// 15 Dec" gives 15 Dec for "deadline"), else the line's first date.
fn date_near(line: &str, words: &[&str], today: chrono::NaiveDate) -> Option<(String, bool)> {
    let low = line.to_ascii_lowercase();
    words
        .iter()
        .filter_map(|w| low.find(w))
        .min()
        .and_then(|at| find_date(&line[at..], today))
        .or_else(|| find_date(line, today))
}

/// A deadline line: one with a keyword and a date, or a heading with a
/// keyword whose date is on one of the next two lines.
fn deadline_line(text: &str, words: &[&str], today: chrono::NaiveDate) -> Option<(String, Option<(String, bool)>)> {
    let lines: Vec<&str> = text.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    for (i, l) in lines.iter().enumerate() {
        let low = l.to_ascii_lowercase();
        if l.len() <= 3 || !words.iter().any(|w| low.contains(w)) {
            continue;
        }
        if let Some(d) = date_near(l, words, today) {
            return Some((clip(l, 300), Some(d)));
        }
        if l.chars().count() < 90 {
            let joined = lines[i..lines.len().min(i + 3)].join(" / ");
            if let Some(d) = find_date(&joined, today) {
                return Some((clip(&joined, 300), Some(d)));
            }
        }
    }
    None
}

/// The first line that mentions one of the words and passes `ok`, shortened.
/// Headings such as "Application deadlines" alone are skipped this way.
fn line_where(text: &str, words: &[&str], ok: &dyn Fn(&str) -> bool) -> Option<String> {
    text.lines()
        .map(str::trim)
        .find(|l| {
            let low = l.to_lowercase();
            l.len() > 3 && words.iter().any(|w| low.contains(w)) && ok(l)
        })
        .map(|l| clip(l, 300))
}

/// Says whether a line gives an amount or says there is none.
fn has_amount(l: &str) -> bool {
    let low = l.to_lowercase();
    l.chars().any(|c| c.is_ascii_digit()) && (l.contains(['€', '$', '£']) || ["eur", "usd", "gbp", "fee", "contribution", "tuition"].iter().any(|w| low.contains(w)))
        || ["no tuition", "free of charge", "tuition-free", "keine studiengebühren", "none"].iter().any(|w| low.contains(w))
}

/// The choices the job form offers, from the many ways boards write them.
fn normal(key: &str, v: &str) -> String {
    let low = v.to_lowercase().replace(['_', ' '], "-");
    let pick = |pairs: &[(&str, &str)]| pairs.iter().find(|(w, _)| low.contains(w)).map(|(_, n)| (*n).to_owned());
    match key {
        "arrangement" => pick(&[("remote", "Remote"), ("telecommute", "Remote"), ("hybrid", "Hybrid"), ("flex", "Hybrid"), ("onsite", "On-site"), ("on-site", "On-site"), ("office", "On-site"), ("in-person", "On-site")]),
        "employment" => pick(&[("intern", "Internship"), ("werkstudent", "Part-time"), ("working-student", "Part-time"), ("part", "Part-time"), ("full", "Full-time"), ("permanent", "Full-time"), ("contract", "Contract"), ("freelance", "Freelance"), ("temp", "Temporary"), ("befristet", "Temporary"), ("fixed-term", "Temporary")]),
        _ => None,
    }
    .unwrap_or_else(|| v.to_owned())
}

/// A line of text that mentions one of the words, shortened.
fn line_with(text: &str, words: &[&str]) -> Option<String> {
    text.lines()
        .map(str::trim)
        .find(|l| {
            let low = l.to_lowercase();
            l.len() > 3 && words.iter().any(|w| low.contains(w))
        })
        .map(|l| clip(l, 300))
}

/// The line after a heading line that matches, for pages that put a label
/// and its value on separate lines.
fn after_label(text: &str, labels: &[&str]) -> Option<String> {
    let lines: Vec<&str> = text.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    for (i, l) in lines.iter().enumerate() {
        let low = l.to_lowercase();
        if labels.iter().any(|w| low == *w || low == format!("{w}:")) {
            if let Some(next) = lines.get(i + 1) {
                return Some(clip(next, 300));
            }
        }
        for w in labels {
            // Cut at the colon of the line itself: lowercasing can change its length.
            if let Some((_, rest)) = l.split_once(':').filter(|(label, _)| label.to_lowercase() == **w) {
                if !rest.trim().is_empty() {
                    return Some(clip(rest, 300));
                }
            }
        }
    }
    None
}

/* ---------- results ---------- */

struct Out {
    found: Fetched,
}
impl Out {
    fn new(kind: &str, url: &str, via: &str) -> Self {
        Out {
            found: Fetched {
                kind: kind.into(),
                url: url.into(),
                via: via.into(),
                ..Default::default()
            },
        }
    }
    /// Keeps the first value found for a field: sources are tried best first.
    fn put(&mut self, key: &str, value: impl AsRef<str>, source: &str, sure: bool) {
        let v = value.as_ref().trim();
        if v.is_empty() || self.found.fields.contains_key(key) {
            return;
        }
        let v = &normal(key, v);
        if key == "deadline" && !is_day(v) {
            return;
        }
        self.found.fields.insert(
            key.into(),
            Field {
                value: clip(&decode(v), 2000),
                source: source.into(),
                sure,
            },
        );
    }
    fn text(&mut self, t: String) {
        if self.found.text.is_empty() {
            self.found.text = clip(&t, 200_000);
        }
    }
}

fn is_day(v: &str) -> bool {
    chrono::NaiveDate::parse_from_str(v, "%Y-%m-%d").is_ok()
}

pub(crate) fn s(v: &Value) -> String {
    match v {
        Value::String(x) => x.clone(),
        Value::Number(n) => n.to_string(),
        Value::Array(a) => a.iter().map(s).filter(|x| !x.is_empty()).collect::<Vec<_>>().join(", "),
        Value::Object(o) => o.get("name").or_else(|| o.get("value")).map(s).unwrap_or_default(),
        _ => String::new(),
    }
}

/// Country names for the two-letter codes job boards use.
pub fn country_name(code: &str) -> String {
    let c = code.trim();
    let names = [
        ("US", "United States"), ("USA", "United States"), ("DE", "Germany"), ("DEU", "Germany"), ("GB", "United Kingdom"),
        ("UK", "United Kingdom"), ("CA", "Canada"), ("IN", "India"), ("NP", "Nepal"), ("FR", "France"), ("NL", "Netherlands"),
        ("CH", "Switzerland"), ("AT", "Austria"), ("IE", "Ireland"), ("SE", "Sweden"), ("DK", "Denmark"), ("FI", "Finland"),
        ("NO", "Norway"), ("ES", "Spain"), ("IT", "Italy"), ("PL", "Poland"), ("AU", "Australia"), ("NZ", "New Zealand"),
        ("SG", "Singapore"), ("JP", "Japan"), ("KR", "South Korea"), ("CN", "China"), ("AE", "United Arab Emirates"),
        ("BE", "Belgium"), ("PT", "Portugal"), ("CZ", "Czechia"), ("HK", "Hong Kong"), ("IL", "Israel"), ("BR", "Brazil"),
        ("TR", "Türkiye"), ("MX", "Mexico"), ("AR", "Argentina"), ("CL", "Chile"), ("CO", "Colombia"), ("ZA", "South Africa"),
        ("EG", "Egypt"), ("NG", "Nigeria"), ("KE", "Kenya"), ("PK", "Pakistan"), ("BD", "Bangladesh"), ("LK", "Sri Lanka"),
        ("PH", "Philippines"), ("MY", "Malaysia"), ("TH", "Thailand"), ("VN", "Vietnam"), ("ID", "Indonesia"), ("TW", "Taiwan"),
        ("SA", "Saudi Arabia"), ("QA", "Qatar"), ("RO", "Romania"), ("HU", "Hungary"), ("GR", "Greece"), ("LU", "Luxembourg"),
        ("EE", "Estonia"), ("LT", "Lithuania"), ("LV", "Latvia"), ("SK", "Slovakia"), ("SI", "Slovenia"), ("HR", "Croatia"),
        ("BG", "Bulgaria"), ("UA", "Ukraine"), ("RS", "Serbia"), ("CY", "Cyprus"), ("MT", "Malta"), ("IS", "Iceland"),
    ];
    names
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(c))
        .map(|(_, n)| (*n).to_owned())
        .unwrap_or_else(|| c.to_owned())
}

/* ---------- job boards ---------- */

pub fn greenhouse(json: &str, url: &str) -> Result<Fetched> {
    let v: Value = serde_json::from_str(json)?;
    let mut o = Out::new("job", url, "Greenhouse job board");
    let src = "Greenhouse job board";
    o.put("title", s(&v["title"]), src, true);
    o.put("company", s(&v["company_name"]), src, true);
    o.put("location", s(&v["location"]["name"]), src, true);
    o.put("jobId", s(&v["requisition_id"]), src, true);
    if let Some(d) = v["application_deadline"].as_str() {
        o.put("deadline", d.get(..10).unwrap_or(d), src, true);
    }
    if let Some(pay) = v["pay_input_ranges"].as_array().and_then(|a| a.first()) {
        let (min, max) = (pay["min_cents"].as_i64().unwrap_or(0) / 100, pay["max_cents"].as_i64().unwrap_or(0) / 100);
        if max > 0 {
            o.put("salary", format!("{}–{}", group(min), group(max)), src, true);
            o.put("currency", s(&pay["currency_type"]), src, true);
        }
    }
    for m in v["metadata"].as_array().into_iter().flatten() {
        let name = s(&m["name"]).to_lowercase();
        if name.contains("location type") || name.contains("remote") || name.contains("workplace") {
            o.put("arrangement", s(&m["value"]), src, false);
        }
        if name.contains("employment") {
            o.put("employment", s(&m["value"]), src, false);
        }
    }
    if let Some(office) = v["offices"].as_array().and_then(|a| a.first()) {
        if let Some(code) = office["location"].as_str().filter(|c| c.len() == 2) {
            o.put("country", country_name(code), src, true);
        }
    }
    let html = decode(v["content"].as_str().unwrap_or_default());
    o.text(text_of(&html));
    Ok(o.found)
}

fn group(n: i64) -> String {
    let digits = n.to_string();
    let mut out = String::new();
    for (i, c) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    out
}

pub fn lever(json: &str, url: &str, company: &str) -> Result<Fetched> {
    let v: Value = serde_json::from_str(json)?;
    let src = "Lever job board";
    let mut o = Out::new("job", url, src);
    o.put("title", s(&v["text"]), src, true);
    o.put("company", title_case(company), src, false);
    o.put("location", s(&v["categories"]["location"]), src, true);
    o.put("employment", s(&v["categories"]["commitment"]), src, true);
    o.put("arrangement", title_case(&s(&v["workplaceType"])), src, true);
    o.put("country", country_name(&s(&v["country"])), src, true);
    if let Some(r) = v["salaryRange"].as_object() {
        let (min, max) = (r.get("min").and_then(Value::as_i64).unwrap_or(0), r.get("max").and_then(Value::as_i64).unwrap_or(0));
        if max > 0 {
            o.put("salary", format!("{}–{}", group(min), group(max)), src, true);
            o.put("currency", r.get("currency").map(s).unwrap_or_default(), src, true);
        }
    }
    let mut text = s(&v["descriptionPlain"]);
    for list in v["lists"].as_array().into_iter().flatten() {
        text.push_str(&format!("\n\n{}\n{}", s(&list["text"]), text_of(list["content"].as_str().unwrap_or_default())));
    }
    text.push_str(&format!("\n\n{}", s(&v["additionalPlain"])));
    o.text(text.trim().to_owned());
    Ok(o.found)
}

pub(crate) fn title_case(s: &str) -> String {
    s.split(['-', '_', ' '])
        .filter(|w| !w.is_empty())
        .map(|w| {
            let mut c = w.chars();
            c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
        })
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn ashby(json: &str, url: &str, board: &str, id: &str) -> Result<Fetched> {
    let v: Value = serde_json::from_str(json)?;
    let src = "Ashby job board";
    let job = v["jobs"]
        .as_array()
        .and_then(|jobs| jobs.iter().find(|j| j["id"].as_str() == Some(id) || j["jobUrl"].as_str().is_some_and(|u| u.contains(id))))
        .ok_or("This job is no longer on the company's Ashby board.")?;
    let mut o = Out::new("job", url, src);
    o.put("title", s(&job["title"]), src, true);
    o.put("company", title_case(board), src, false);
    o.put("location", s(&job["location"]), src, true);
    o.put("employment", s(&job["employmentType"]), src, true);
    o.put("arrangement", s(&job["workplaceType"]), src, true);
    if job["isRemote"].as_bool() == Some(true) {
        o.put("arrangement", "Remote", src, true);
    }
    o.put("country", s(&job["address"]["postalAddress"]["addressCountry"]), src, true);
    o.put("salary", s(&job["compensation"]["compensationTierSummary"]), src, true);
    let text = job["descriptionPlain"].as_str().map(str::to_owned).unwrap_or_else(|| text_of(job["descriptionHtml"].as_str().unwrap_or_default()));
    o.text(text);
    Ok(o.found)
}

pub fn smartrecruiters(json: &str, url: &str) -> Result<Fetched> {
    let v: Value = serde_json::from_str(json)?;
    let src = "SmartRecruiters";
    let mut o = Out::new("job", url, src);
    o.put("title", s(&v["name"]), src, true);
    o.put("company", s(&v["company"]["name"]), src, true);
    let full = s(&v["location"]["fullLocation"]);
    o.put("location", full.split(',').map(str::trim).filter(|p| !p.is_empty()).collect::<Vec<_>>().join(", "), src, true);
    o.put("country", country_name(&s(&v["location"]["country"])), src, true);
    o.put("jobId", s(&v["refNumber"]), src, true);
    o.put("employment", s(&v["typeOfEmployment"]["label"]), src, true);
    if v["location"]["remote"].as_bool() == Some(true) {
        o.put("arrangement", "Remote", src, true);
    } else if v["location"]["hybrid"].as_bool() == Some(true) {
        o.put("arrangement", "Hybrid", src, true);
    }
    let sections = &v["jobAd"]["sections"];
    let mut text = String::new();
    for key in ["companyDescription", "jobDescription", "qualifications", "additionalInformation"] {
        let sec = &sections[key];
        if let Some(t) = sec["text"].as_str() {
            text.push_str(&format!("{}\n{}\n\n", s(&sec["title"]), text_of(t)));
        }
    }
    o.text(text.trim().to_owned());
    Ok(o.found)
}

pub fn workday(json: &str, url: &str) -> Result<Fetched> {
    let v: Value = serde_json::from_str(json)?;
    let info = &v["jobPostingInfo"];
    let src = "Workday";
    let mut o = Out::new("job", url, src);
    o.put("title", s(&info["title"]), src, true);
    // Workday names the hiring entity, often after an internal code ("IN01 NVIDIA …").
    let org = s(&v["hiringOrganization"]["name"]);
    let org = match org.split_once(' ') {
        Some((code, rest)) if code.chars().any(|c| c.is_ascii_digit()) && code.len() <= 6 && !rest.is_empty() => rest.to_owned(),
        _ => org,
    };
    o.put("company", org, src, false);
    o.put("arrangement", s(&info["remoteType"]), src, false);
    o.put("location", s(&info["location"]), src, true);
    o.put("country", s(&info["country"]["descriptor"]), src, true);
    o.put("jobId", s(&info["jobReqId"]), src, true);
    o.put("employment", s(&info["timeType"]), src, true);
    if let Some(end) = info["endDate"].as_str() {
        o.put("deadline", end.get(..10).unwrap_or(end), src, true);
    }
    o.text(text_of(info["jobDescription"].as_str().unwrap_or_default()));
    Ok(o.found)
}

pub fn workable(json: &str, url: &str, account: &str, get: &dyn Fn(&str, Want) -> Result<String>) -> Result<Fetched> {
    let v: Value = serde_json::from_str(json)?;
    let src = "Workable job board";
    let mut o = Out::new("job", url, src);
    o.put("title", s(&v["title"]), src, true);
    // The company's own name sits in the account record; the web address is the fallback.
    let name = get(&format!("https://apply.workable.com/api/v1/accounts/{account}"), Want::Json)
        .ok()
        .and_then(|a| serde_json::from_str::<Value>(&a).ok())
        .map(|a| (s(&a["name"]), s(&a["url"])))
        .unwrap_or_default();
    o.put("company", &name.0, src, true);
    o.put("website", &name.1, src, true);
    o.put("company", title_case(account), "Web address", false);
    let loc = &v["location"];
    o.put("location", [s(&loc["city"]), s(&loc["region"])].into_iter().filter(|x| !x.is_empty()).collect::<Vec<_>>().join(", "), src, true);
    o.put("country", s(&loc["country"]), src, true);
    o.put("arrangement", s(&v["workplace"]), src, true);
    if v["remote"].as_bool() == Some(true) {
        o.put("arrangement", "Remote", src, true);
    }
    o.put("employment", s(&v["type"]), src, true);
    o.put("jobId", s(&v["code"]), src, true);
    let mut text = String::new();
    for (key, head) in [("description", ""), ("requirements", "Requirements"), ("benefits", "Benefits")] {
        if let Some(h) = v[key].as_str().filter(|h| !h.trim().is_empty()) {
            text.push_str(&format!("{head}\n{}\n\n", text_of(h)));
        }
    }
    o.text(text.trim().to_owned());
    Ok(o.found)
}

/// Personio publishes every open job of a company in one XML feed.
pub fn personio(xml: &str, url: &str, id: &str) -> Result<Fetched> {
    static POS: OnceLock<Regex> = OnceLock::new();
    static TAG: OnceLock<Regex> = OnceLock::new();
    let src = "Personio job feed";
    let block = re(&POS, r"(?s)<position>(.*?)</position>")
        .captures_iter(xml)
        .map(|c| c[1].to_owned())
        .find(|b| b.contains(&format!("<id>{id}</id>")))
        .ok_or("This job is no longer in the company's Personio feed.")?;
    let tag = |name: &str| -> String {
        let r = re(&TAG, r"(?s)<([a-zA-Z]+)>(.*?)</([a-zA-Z]+)>");
        r.captures_iter(&block)
            .find(|c| &c[1] == name && &c[3] == name)
            .map(|c| decode(c[2].trim().trim_start_matches("<![CDATA[").trim_end_matches("]]>")))
            .unwrap_or_default()
    };
    let mut o = Out::new("job", url, src);
    o.put("title", tag("name").split_whitespace().collect::<Vec<_>>().join(" "), src, true);
    o.put("company", tag("subcompany"), src, true);
    o.put("location", tag("office"), src, true);
    o.put("employment", tag("schedule"), src, true);
    if tag("employmentType").contains("intern") {
        o.put("employment", "Internship", src, true);
    }
    static DESC: OnceLock<Regex> = OnceLock::new();
    let mut text = String::new();
    for c in re(&DESC, r"(?s)<jobDescription>\s*<name>(.*?)</name>\s*<value>(.*?)</value>").captures_iter(&block) {
        let body = c[2].trim().trim_start_matches("<![CDATA[").trim_end_matches("]]>");
        text.push_str(&format!("{}\n{}\n\n", decode(c[1].trim()), text_of(&decode(body))));
    }
    o.text(text.trim().to_owned());
    Ok(o.found)
}

/* ---------- DAAD international programmes ---------- */

pub fn daad(html: &str, url: &str, today: chrono::NaiveDate) -> Result<Fetched> {
    static PAIR: OnceLock<Regex> = OnceLock::new();
    static TITLE: OnceLock<Regex> = OnceLock::new();
    static DESC: OnceLock<Regex> = OnceLock::new();
    let src = "DAAD programme page";
    let mut o = Out::new("program", url, src);
    if let Some(c) = re(&TITLE, r"(?is)<title>\s*(.*?)\s*-\s*International Programmes").captures(html) {
        o.put("name", text_of(&c[1]), src, true);
    }
    if let Some(c) = re(&DESC, r#"(?is)<meta\s+name="description"\s+content="[^"]*?\bat\s+(.*?)\s+in\s+Germany"#).captures(html) {
        o.put("university", decode(&c[1]), src, true);
    }
    o.put("country", "Germany", src, true);
    let mut pairs: Vec<(String, String)> = Vec::new();
    for c in re(&PAIR, r"(?is)<dt[^>]*>(.*?)</dt>\s*<dd[^>]*>(.*?)</dd>").captures_iter(html) {
        pairs.push((text_of(&c[1]).to_lowercase(), text_of(&c[2])));
    }
    let get = |label: &str| pairs.iter().find(|(k, _)| k.starts_with(label)).map(|(_, v)| v.clone());
    if let Some(d) = get("degree") {
        o.put("degreeName", &d, src, true);
        o.put("degree", if d.to_lowercase().contains("phd") || d.to_lowercase().contains("doctor") { "PhD" } else { "Master's" }, src, true);
    }
    o.put("city", get("course location").unwrap_or_default(), src, true);
    o.put("intake", get("beginning").unwrap_or_default(), src, true);
    o.put("duration", get("programme duration").unwrap_or_default(), src, true);
    o.put("teaching", get("teaching language").unwrap_or_default(), src, true);
    if let Some(t) = get("tuition fees") {
        let fee = match t.to_lowercase().as_str() {
            "none" | "no" => "None (no tuition fees)".to_owned(),
            "yes" => "Yes, see the programme website".to_owned(),
            _ => t,
        };
        o.put("fee", fee, src, true);
    }
    o.put("semesterFee", get("semester contribution").unwrap_or_default(), src, true);
    o.put("living", get("costs of living").unwrap_or_default(), src, true);
    o.put("language", get("language requirements").unwrap_or_default(), src, true);
    if let Some(d) = get("application deadline") {
        o.put("deadlineText", &d, src, true);
        if let Some((date, sure)) = find_date(&d, today) {
            o.put("deadline", date, "Read from the deadline text", sure);
        }
    }
    let submit = get("submit application to").unwrap_or_default();
    let all = pairs.iter().map(|(_, v)| v.as_str()).collect::<Vec<_>>().join("\n");
    if all.to_lowercase().contains("uni-assist") {
        o.put("uniAssist", "Yes", src, false);
    }
    if !submit.is_empty() {
        o.put("apply", submit, src, true);
    }
    o.text(text_of(html));
    Ok(o.found)
}

/* ---------- any other page ---------- */

fn ld_blocks(html: &str) -> Vec<Value> {
    static LD: OnceLock<Regex> = OnceLock::new();
    let mut out = Vec::new();
    for c in re(&LD, r#"(?is)<script[^>]*type\s*=\s*["']application/ld\+json["'][^>]*>(.*?)</script>"#).captures_iter(html) {
        let raw = c[1].trim().trim_start_matches("<![CDATA[").trim_end_matches("]]>");
        let clean: String = raw.chars().map(|ch| if ch.is_control() && ch != '\n' { ' ' } else { ch }).collect();
        if let Ok(v) = serde_json::from_str::<Value>(&clean) {
            flatten(v, &mut out);
        }
    }
    out
}

fn flatten(v: Value, out: &mut Vec<Value>) {
    match v {
        Value::Array(items) => items.into_iter().for_each(|i| flatten(i, out)),
        Value::Object(mut o) => {
            if let Some(graph) = o.remove("@graph") {
                flatten(graph, out);
            }
            out.push(Value::Object(o));
        }
        _ => {}
    }
}

fn is_type(v: &Value, names: &[&str]) -> bool {
    let t = &v["@type"];
    let has = |x: &str| names.iter().any(|n| x.eq_ignore_ascii_case(n));
    match t {
        Value::String(x) => has(x),
        Value::Array(a) => a.iter().any(|x| x.as_str().is_some_and(has)),
        _ => false,
    }
}

pub(crate) fn meta(html: &str, name: &str) -> Option<String> {
    static META: OnceLock<Regex> = OnceLock::new();
    let r = re(&META, r#"(?is)<meta\s+([^>]*?)/?>"#);
    for c in r.captures_iter(html) {
        let attrs = &c[1];
        let key = attr(attrs, "property").or_else(|| attr(attrs, "name"));
        if key.as_deref().is_some_and(|k| k.eq_ignore_ascii_case(name)) {
            return attr(attrs, "content").map(|v| decode(&v)).filter(|v| !v.trim().is_empty());
        }
    }
    None
}

fn attr(attrs: &str, name: &str) -> Option<String> {
    let lower = attrs.to_lowercase();
    let mut from = 0;
    while let Some(at) = lower[from..].find(name) {
        let start = from + at;
        from = start + name.len();
        if start > 0 && !lower.as_bytes()[start - 1].is_ascii_whitespace() {
            continue;
        }
        let rest = attrs[from..].trim_start();
        let Some(rest) = rest.strip_prefix('=') else { continue };
        let rest = rest.trim_start();
        let q = rest.chars().next()?;
        if q == '"' || q == '\'' {
            return rest[1..].split(q).next().map(str::to_owned);
        }
        return rest.split_whitespace().next().map(str::to_owned);
    }
    None
}

fn location(v: &Value) -> (String, String) {
    let places: Vec<&Value> = match v {
        Value::Array(a) => a.iter().collect(),
        Value::Null => vec![],
        other => vec![other],
    };
    let mut names = Vec::new();
    let mut country = String::new();
    for p in places {
        let a = &p["address"];
        let parts: Vec<String> = ["addressLocality", "addressRegion"]
            .iter()
            .map(|k| s(&a[*k]))
            .filter(|x| !x.is_empty())
            .collect();
        if country.is_empty() {
            country = country_name(&s(&a["addressCountry"]));
        }
        if !parts.is_empty() {
            names.push(parts.join(", "));
        }
    }
    (names.join("; "), country)
}

fn salary(v: &Value) -> (String, String) {
    let cur = s(&v["currency"]);
    let val = &v["value"];
    let unit = s(&val["unitText"]).to_lowercase();
    let n = |x: &Value| x.as_f64().or_else(|| x.as_str().and_then(|t| t.replace(',', "").parse().ok()));
    let text = match (n(&val["minValue"]), n(&val["maxValue"]), n(&val["value"]).or_else(|| n(val))) {
        (Some(a), Some(b), _) => format!("{}–{}", group(a as i64), group(b as i64)),
        (_, _, Some(x)) => group(x as i64),
        _ => String::new(),
    };
    let per = match unit.as_str() {
        "year" => " per year",
        "month" => " per month",
        "hour" => " per hour",
        _ => "",
    };
    (if text.is_empty() { text } else { text + per }, cur)
}

pub fn page(html: &str, url: &str, kind: &str, today: chrono::NaiveDate) -> Result<Fetched> {
    let blocks = ld_blocks(html);
    let text = text_of(html);
    let low_head = html.get(..html.len().min(20_000)).unwrap_or(html).to_lowercase();
    if text.len() < 3000 && ["not a bot", "checking your browser", "just a moment...", "verify you are human", "captcha", "anubis"].iter().any(|w| low_head.contains(w)) {
        return Err("This site shows a robot check, so ApplyTrack cannot read it. Open the page in your browser, copy the text and paste it below.".into());
    }
    let mut o = Out::new(kind, url, "Page");
    let host = tauri::Url::parse(url).ok().and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_owned())).unwrap_or_default();
    if kind == "job" {
        if let Some(j) = blocks.iter().find(|b| is_type(b, &["JobPosting"])) {
            let src = "Structured data (JobPosting)";
            o.found.via = src.into();
            o.put("title", s(&j["title"]), src, true);
            o.put("company", s(&j["hiringOrganization"]["name"]), src, true);
            o.put("website", s(&j["hiringOrganization"]["sameAs"]), src, true);
            let (loc, country) = location(&j["jobLocation"]);
            o.put("location", loc, src, true);
            o.put("country", country, src, true);
            if s(&j["jobLocationType"]).to_uppercase().contains("TELECOMMUTE") {
                o.put("arrangement", "Remote", src, true);
            }
            o.put("employment", title_case(&s(&j["employmentType"]).to_lowercase().replace('_', " ")), src, true);
            let (pay, cur) = salary(&j["baseSalary"]);
            o.put("salary", pay, src, true);
            o.put("currency", cur, src, true);
            if let Some(d) = j["validThrough"].as_str() {
                o.put("deadline", d.get(..10).unwrap_or(d), src, true);
            }
            o.put("jobId", s(&j["identifier"]), src, true);
            if let Some(d) = j["description"].as_str() {
                o.text(text_of(&decode(d)));
            }
        }
    } else {
        for p in blocks.iter().filter(|b| is_type(b, &["EducationalOccupationalProgram", "Course"])) {
            let src = "Structured data (program)";
            o.found.via = src.into();
            o.put("name", s(&p["name"]), src, true);
            o.put("university", s(&p["provider"]["name"]), src, true);
            o.put("intake", s(&p["startDate"]), src, true);
            o.put("duration", s(&p["timeToComplete"]), src, true);
            o.put("degreeName", s(&p["educationalCredentialAwarded"]), src, true);
            let offer = match &p["offers"] {
                Value::Array(a) => a.first().cloned().unwrap_or(Value::Null),
                other => other.clone(),
            };
            let price = s(&offer["price"]);
            if !price.is_empty() {
                o.put("fee", format!("{} {}", price, s(&offer["priceCurrency"])).trim(), src, true);
            }
            if let Some(d) = p["applicationDeadline"].as_str() {
                if is_day(d.get(..10).unwrap_or(d)) {
                    o.put("deadline", d.get(..10).unwrap_or(d), src, true);
                } else {
                    o.put("deadlineText", d, src, true);
                    if let Some((day, sure)) = find_date(d, today) {
                        o.put("deadline", day, "Read from the deadline text", sure);
                    }
                }
            }
            let (_, country) = location(&p["provider"]);
            o.put("country", country, src, true);
        }
        if let Some(u) = blocks.iter().find(|b| is_type(b, &["CollegeOrUniversity", "EducationalOrganization"])) {
            let src = "Structured data (university)";
            o.put("university", s(&u["name"]), src, true);
            let (loc, country) = location(u);
            o.put("city", loc, src, true);
            o.put("country", country, src, true);
        }
    }
    let og_title = meta(html, "og:title");
    static TITLE: OnceLock<Regex> = OnceLock::new();
    static H1: OnceLock<Regex> = OnceLock::new();
    let title_tag = re(&TITLE, r"(?is)<title[^>]*>(.*?)</title>").captures(html).map(|c| text_of(&c[1]));
    let h1 = re(&H1, r"(?is)<h1[^>]*>(.*?)</h1>").captures(html).map(|c| text_of(&c[1])).filter(|t| !t.is_empty() && t.len() < 200);
    let site = meta(html, "og:site_name");
    let named = if kind == "job" { "title" } else { "name" };
    if let Some(t) = h1.clone() {
        o.put(named, t, "Page heading", false);
    }
    if let Some(t) = og_title.clone() {
        o.put(named, t, "Page preview (OpenGraph)", false);
    }
    if let Some(t) = title_tag {
        o.put(named, t.split(" | ").next().unwrap_or(&t), "Page title", false);
    }
    let owner = if kind == "job" { "company" } else { "university" };
    if let Some(sname) = site {
        o.put(owner, sname, "Page preview (OpenGraph)", false);
    }
    if o.found.via == "Page" {
        o.found.via = if og_title.is_some() { "Page preview and text".into() } else { "Page text".into() };
    }
    let lowered = text.to_lowercase();
    if kind == "job" {
        if let Some(l) = after_label(&text, &["location", "job location"]) {
            o.put("location", l, "Page text", false);
        }
        if let Some((_, Some((d, _)))) = deadline_line(&text, &["apply by", "application deadline", "closing date", "deadline", "bewerbungsfrist", "bewerbungsschluss"], today) {
            o.put("deadline", d, "Page text", false);
        }
        if lowered.contains("fully remote") || lowered.contains("100% remote") {
            o.put("arrangement", "Remote", "Page text", false);
        } else if lowered.contains("hybrid") {
            o.put("arrangement", "Hybrid", "Page text", false);
        }
        if !host.is_empty() {
            o.put("company", title_case(host.split('.').rev().nth(1).unwrap_or(&host)), "Web address", false);
        }
    } else {
        let words = ["application deadline", "deadline", "apply by", "application period", "bewerbungsfrist", "bewerbungsschluss", "bewerbungszeitraum"];
        if let Some((line, day)) = deadline_line(&text, &words, today) {
            o.put("deadlineText", &line, "Page text", false);
            if let Some((d, _)) = day {
                o.put("deadline", d, "Page text", false);
            }
        }
        if let Some(l) = after_label(&text, &["tuition", "tuition fees", "tuition fee", "studiengebühren"])
            .filter(|l| has_amount(l))
            .or_else(|| line_where(&text, &["tuition"], &has_amount))
        {
            o.put("fee", l, "Page text", false);
        }
        if let Some(l) = line_where(&text, &["application fee"], &|l| l.chars().any(|c| c.is_ascii_digit()) || l.to_lowercase().contains("no application fee")) {
            o.put("appFee", l, "Page text", false);
        }
        if let Some(l) = line_where(&text, &["semester contribution", "semester fee", "semesterbeitrag"], &has_amount) {
            o.put("semesterFee", l, "Page text", false);
        }
        let level = |l: &str| {
            let low = l.to_lowercase();
            l.chars().count() < 400 && (low.contains("ielts") || low.contains("toefl") || [" b2", " c1", " c2", "cefr"].iter().any(|w| low.contains(w)))
        };
        if let Some(l) = line_where(&text, &["ielts", "toefl", "english language requirement", "language requirement", "cefr"], &level) {
            o.put("language", l, "Page text", false);
        }
        if let Some(l) = line_with(&text, &["gre "]) {
            o.put("tests", l, "Page text", false);
        }
        if lowered.contains("uni-assist") {
            o.put("uniAssist", "Yes", "Page text", false);
        }
        let starts = |l: &str| {
            let low = l.to_lowercase();
            l.chars().count() < 200 && !l.ends_with(':') && (low.contains("semester") || ["admission", "entry", "start", "intake", "term", "begin", "apply"].iter().any(|w| low.contains(w)))
        };
        if let Some(l) = line_where(&text, &["winter semester", "summer semester", "fall 20", "autumn 20", "start date"], &starts) {
            o.put("intake", l, "Page text", false);
        }
        if host.ends_with(".de") {
            o.put("country", "Germany", "Web address", false);
        } else if host.ends_with(".edu") {
            o.put("country", "United States", "Web address", false);
        }
    }
    if let Some(d) = meta(html, "og:description").or_else(|| meta(html, "description")) {
        o.put("summary", d, "Page preview", false);
    }
    o.text(text.clone());
    if o.found.fields.len() <= 2 && html.to_lowercase().contains("type=\"password\"") && text.len() < 3000 {
        return Err("This page asks for a login. Paste the advert text instead.".into());
    }
    Ok(o.found)
}

/* ---------- choosing the reader ---------- */

/// Where the details come from for one link: an API address and how to read
/// it, or the page itself.
pub enum Plan {
    Greenhouse(String),
    Lever(String, String),
    Ashby(String, String, String),
    SmartRecruiters(String),
    Workday(String),
    /// A Greenhouse board token guessed from the company's own site.
    GreenhouseGuess(String),
    Workable(String, String),
    /// A Workable short link: the account name is read from the page first.
    WorkableShort(String),
    Personio(String, String),
    Daad,
    Page,
}

pub fn plan(url: &tauri::Url) -> Plan {
    let host = url.host_str().unwrap_or_default().to_lowercase();
    let parts: Vec<&str> = url.path_segments().map(|p| p.filter(|x| !x.is_empty()).collect()).unwrap_or_default();
    let gh_id = url.query_pairs().find(|(k, _)| k == "gh_jid").map(|(_, v)| v.into_owned());
    match host.as_str() {
        "boards.greenhouse.io" | "job-boards.greenhouse.io" | "job-boards.eu.greenhouse.io" | "boards.eu.greenhouse.io" => {
            let (board, id) = match parts.as_slice() {
                [board, "jobs", id, ..] => (board.to_string(), id.to_string()),
                ["embed", "job_app"] => (
                    url.query_pairs().find(|(k, _)| k == "for").map(|(_, v)| v.into_owned()).unwrap_or_default(),
                    url.query_pairs().find(|(k, _)| k == "token").map(|(_, v)| v.into_owned()).unwrap_or_default(),
                ),
                _ => return Plan::Page,
            };
            if board.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) || id.is_empty() {
                return Plan::Page;
            }
            let api = if host.contains(".eu.") { "boards-api.eu.greenhouse.io" } else { "boards-api.greenhouse.io" };
            Plan::Greenhouse(format!("https://{api}/v1/boards/{board}/jobs/{id}?pay_transparency=true"))
        }
        "jobs.lever.co" | "jobs.eu.lever.co" => match parts.as_slice() {
            [company, id, ..] if id.len() >= 30 => {
                let api = if host.contains(".eu.") { "api.eu.lever.co" } else { "api.lever.co" };
                Plan::Lever(format!("https://{api}/v0/postings/{company}/{id}"), company.to_string())
            }
            _ => Plan::Page,
        },
        "jobs.ashbyhq.com" => match parts.as_slice() {
            [board, id, ..] if id.len() >= 30 => Plan::Ashby(
                format!("https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true"),
                board.to_string(),
                id.to_string(),
            ),
            _ => Plan::Page,
        },
        "jobs.smartrecruiters.com" => match parts.as_slice() {
            [company, slug, ..] => {
                let id: String = slug.chars().take_while(|c| c.is_ascii_digit()).collect();
                if id.len() < 6 {
                    return Plan::Page;
                }
                Plan::SmartRecruiters(format!("https://api.smartrecruiters.com/v1/companies/{company}/postings/{id}"))
            }
            _ => Plan::Page,
        },
        h if h.ends_with(".myworkdayjobs.com") => {
            let tenant = h.split('.').next().unwrap_or_default();
            let start = if parts.first().is_some_and(|p| p.len() == 5 && p.contains('-')) { 1 } else { 0 };
            match parts.get(start..) {
                Some([site, "job", rest @ ..]) if !rest.is_empty() => Plan::Workday(format!(
                    "https://{h}/wday/cxs/{tenant}/{site}/job/{}",
                    rest.join("/")
                )),
                Some([site, "details", rest @ ..]) if !rest.is_empty() => Plan::Workday(format!(
                    "https://{h}/wday/cxs/{tenant}/{site}/job/{}",
                    rest.join("/")
                )),
                _ => Plan::Page,
            }
        }
        h if (h == "www2.daad.de" || h == "www.daad.de") && url.path().contains("/detail/") => Plan::Daad,
        "apply.workable.com" => match parts.as_slice() {
            ["j", code, ..] => Plan::WorkableShort(code.to_string()),
            [account, "j", code, ..] => Plan::Workable(account.to_string(), code.to_string()),
            _ => Plan::Page,
        },
        h if h.ends_with(".jobs.personio.de") || h.ends_with(".jobs.personio.com") => match parts.as_slice() {
            [.., "job", id] if id.chars().all(|c| c.is_ascii_digit()) => Plan::Personio(format!("https://{h}/xml?language=en"), id.to_string()),
            _ => Plan::Page,
        },
        h => match gh_id.filter(|id| !id.is_empty() && id.chars().all(|c| c.is_ascii_digit())) {
            // Companies that show Greenhouse jobs on their own site often use
            // their name as the board token: try it, else read the page.
            Some(id) => {
                let labels: Vec<&str> = h.split('.').collect();
                let name = labels.get(labels.len().saturating_sub(2)).copied().unwrap_or_default();
                Plan::GreenhouseGuess(format!("https://boards-api.greenhouse.io/v1/boards/{name}/jobs/{id}?pay_transparency=true"))
            }
            None => Plan::Page,
        },
    }
}

/// Reads one link with the given downloader: the network in the app, saved
/// files in tests.
pub fn read_with(raw: &str, kind: &str, today: chrono::NaiveDate, get: &dyn Fn(&str, Want) -> Result<String>) -> Result<Fetched> {
    let url = tauri::Url::parse(raw.trim()).map_err(|_| "Paste a full web address that starts with https://")?;
    if !matches!(kind, "job" | "program") {
        return Err("Unknown record type".into());
    }
    if let Some(site) = url.host_str().and_then(walled) {
        return Err(format!("{site} pages need a login and do not allow automatic reading. Open the posting, copy its text and paste it below instead.").into());
    }
    let link = url.as_str();
    let mut found = match plan(&url) {
        Plan::Greenhouse(api) => greenhouse(&get(&api, Want::Json)?, link)?,
        Plan::Lever(api, company) => lever(&get(&api, Want::Json)?, link, &company)?,
        Plan::Ashby(api, board, id) => ashby(&get(&api, Want::BigJson)?, link, &board, &id)?,
        Plan::SmartRecruiters(api) => smartrecruiters(&get(&api, Want::Json)?, link)?,
        Plan::Workday(api) => workday(&get(&api, Want::Json)?, link)?,
        Plan::GreenhouseGuess(api) => match get(&api, Want::Json).and_then(|j| greenhouse(&j, link)) {
            Ok(f) if f.fields.contains_key("title") => f,
            _ => page(&get(link, Want::Page)?, link, kind, today)?,
        },
        Plan::Workable(account, code) => workable(&get(&format!("https://apply.workable.com/api/v2/accounts/{account}/jobs/{code}"), Want::Json)?, link, &account, get)?,
        Plan::WorkableShort(code) => {
            let html = get(link, Want::Page)?;
            match meta(&html, "subdomain").filter(|a| a.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')) {
                Some(account) => workable(&get(&format!("https://apply.workable.com/api/v2/accounts/{account}/jobs/{code}"), Want::Json)?, link, &account, get)?,
                None => page(&html, link, kind, today)?,
            }
        }
        Plan::Personio(feed, id) => {
            let mut f = personio(&get(&feed, Want::BigJson)?, link, &id)?;
            // Some companies leave the feed's description empty: keep the page's text instead.
            if f.text.trim().is_empty() {
                if let Ok(html) = get(link, Want::Page) {
                    f.text = clip(&text_of(&html), 200_000);
                }
            }
            f
        }
        Plan::Daad => daad(&get(link, Want::Page)?, link, today)?,
        Plan::Page => page(&get(link, Want::Page)?, link, kind, today)?,
    };
    found.kind = kind.into();
    // A job board answer read for a program, or the other way round, still
    // gives a name: the review form shows whatever was found.
    if kind == "program" && !found.fields.contains_key("name") {
        if let Some(t) = found.fields.get("title").cloned() {
            found.fields.insert("name".into(), t);
        }
    }
    if found.fields.is_empty() && found.text.trim().len() < 40 {
        return Err("Nothing readable was found on that page. It may be built by scripts or need a login. Paste the advert text instead.".into());
    }
    Ok(found)
}

#[tauri::command]
pub async fn fetch_link(url: String, kind: String) -> std::result::Result<Fetched, String> {
    tauri::async_runtime::spawn_blocking(move || {
        read_with(&url, &kind, chrono::Local::now().date_naive(), &|u, w| get(u, w)).map_err(|e| e.to_string())
    })
    .await
    .map_err(|_| "Reading the link was interrupted.".to_string())?
}

/* ---------- saved test pages ---------- */

/// Synthetic pages shaped like the real ones, for tests and the UI bridge.
#[cfg(test)]
pub fn fixture(url: &str) -> Result<String> {
    // A watched page without a job list: the first two reads give the page
    // as it was, later ones the page with one more role.
    static NP: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let name = if url.contains("www.example-nepal.com.np") {
        if NP.fetch_add(1, std::sync::atomic::Ordering::SeqCst) < 2 { "careers-np-1.html" } else { "careers-np-2.html" }
    } else if url.contains("careers.example-embed.com") {
        "careers-embed.html"
    } else if url.contains("boards-api.greenhouse.io/v1/boards/examplecorp/jobs") && !url.contains("/jobs/") {
        "gh-list.json"
    } else if url.contains("api.lever.co/v0/postings/example-co?") {
        "lever-list.json"
    } else if url.contains("apply.workable.com/api/v1/widget/accounts/") {
        "workable-list.json"
    } else if url.contains("api.smartrecruiters.com/v1/companies/ExampleGroup/postings?") {
        "sr-list.json"
    } else if url.contains(".recruitee.com/api/offers") {
        "recruitee-list.json"
    } else if url.contains("boards-api.greenhouse.io/v1/boards/example-own-site/") {
        return Err("The page was not found. The posting may have closed.".into());
    } else if url.contains("careers.example-own-site.com") {
        "jsonld-job.html"
    } else if url.contains("apply.workable.com/api/v2/") {
        "workable-job.json"
    } else if url.contains("apply.workable.com/api/v1/accounts/") {
        "workable-account.json"
    } else if url.contains("apply.workable.com/j/") {
        "workable-short.html"
    } else if url.contains(".jobs.personio.de/xml") {
        "personio.xml"
    } else if url.contains("www.example-tu.de") {
        "period-program.html"
    } else if url.contains("www.example-botwall.de") {
        "robot-check.html"
    } else if url.contains("boards-api.greenhouse.io") {
        "greenhouse.json"
    } else if url.contains("api.lever.co") {
        "lever.json"
    } else if url.contains("api.ashbyhq.com") {
        "ashby.json"
    } else if url.contains("api.smartrecruiters.com") {
        "smartrecruiters.json"
    } else if url.contains("myworkdayjobs.com/wday/cxs") {
        "workday.json"
    } else if url.contains("daad.de") {
        "daad.html"
    } else if url.contains("careers.example-jsonld.com") {
        "jsonld-job.html"
    } else if url.contains("grad.example-university.edu") {
        "us-program.html"
    } else if url.contains("www.example-uni.de") {
        "german-program.html"
    } else if url.contains("blog.example-og.com") {
        "og-only.html"
    } else if url.contains("portal.example-login.com") {
        "login.html"
    } else {
        return Err("The page could not be downloaded. Check the link and your connection.".into());
    };
    Ok(std::fs::read_to_string(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures").join(name))?)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn today() -> chrono::NaiveDate {
        chrono::NaiveDate::from_ymd_opt(2026, 12, 21).unwrap()
    }
    fn read(url: &str, kind: &str) -> Result<Fetched> {
        read_with(url, kind, today(), &|u, _| fixture(u))
    }
    #[test]
    fn labels_are_cut_at_the_colon_whatever_the_letters() {
        assert_eq!(after_label("Location: İstanbul, Türkiye", &["location"]).as_deref(), Some("İstanbul, Türkiye"));
        assert_eq!(after_label("LOCATION: ẞ Straße İ", &["location"]).as_deref(), Some("ẞ Straße İ"));
        assert_eq!(after_label("Tuition fee:\nnone", &["tuition fee"]).as_deref(), Some("none"));
    }
    fn v<'a>(f: &'a Fetched, k: &str) -> &'a str {
        f.fields.get(k).map(|x| x.value.as_str()).unwrap_or("")
    }

    #[test]
    fn job_boards_are_read_through_their_public_apis() -> Result<()> {
        let g = read("https://job-boards.greenhouse.io/examplecorp/jobs/4000000001", "job")?;
        assert_eq!(g.via, "Greenhouse job board");
        assert_eq!(v(&g, "title"), "Data Engineer, Platform");
        assert_eq!(v(&g, "company"), "Example Corp");
        assert_eq!(v(&g, "salary"), "120,000–150,000");
        assert_eq!(v(&g, "currency"), "USD");
        assert_eq!(v(&g, "country"), "United States");
        assert!(g.text.contains("Build pipelines"));
        assert!(!g.text.contains("<p>"));

        let l = read("https://jobs.lever.co/samplelabs/00000000-0000-4000-8000-000000000001", "job")?;
        assert_eq!(v(&l, "title"), "Machine Learning Engineer");
        assert_eq!(v(&l, "company"), "Samplelabs");
        assert!(!l.fields["company"].sure);
        assert_eq!(v(&l, "country"), "Germany");
        assert_eq!(v(&l, "arrangement"), "Hybrid");
        assert!(l.text.contains("What you will do"));

        let a = read("https://jobs.ashbyhq.com/demoai/00000000-0000-4000-8000-0000000000a2", "job")?;
        assert_eq!(v(&a, "title"), "AI Research Engineer");
        assert_eq!(v(&a, "salary"), "$150K – $180K");
        assert!(read("https://jobs.ashbyhq.com/demoai/00000000-0000-4000-8000-0000000000ff", "job").is_err());

        let s = read("https://jobs.smartrecruiters.com/ExampleGmbH/744000000000001-data-engineer-m-f-d", "job")?;
        assert_eq!(v(&s, "company"), "Example GmbH");
        assert_eq!(v(&s, "location"), "Berlin, BE, Germany");
        assert_eq!(v(&s, "jobId"), "REF0001X");
        assert!(s.text.contains("Qualifications"));

        let w = read("https://example.wd5.myworkdayjobs.com/en-US/ExampleCareers/job/Germany-Munich/Data-Engineer_JR000001", "job")?;
        assert_eq!(v(&w, "title"), "Senior Data Engineer");
        assert_eq!(v(&w, "jobId"), "JR000001");
        assert_eq!(v(&w, "country"), "Germany");
        Ok(())
    }

    #[test]
    fn plans_point_at_the_right_api() {
        let p = |u: &str| match plan(&tauri::Url::parse(u).unwrap()) {
            Plan::Greenhouse(a) | Plan::Workday(a) | Plan::SmartRecruiters(a) | Plan::GreenhouseGuess(a) => a,
            Plan::Lever(a, _) | Plan::Ashby(a, _, _) | Plan::Personio(a, _) => a,
            Plan::Workable(a, c) => format!("workable {a} {c}"),
            Plan::WorkableShort(c) => format!("workable ? {c}"),
            Plan::Daad => "daad".into(),
            Plan::Page => "page".into(),
        };
        assert_eq!(p("https://boards.greenhouse.io/acme/jobs/123?gh_src=x"), "https://boards-api.greenhouse.io/v1/boards/acme/jobs/123?pay_transparency=true");
        assert_eq!(p("https://acme.wd1.myworkdayjobs.com/External/job/US-NY/Analyst_R1"), "https://acme.wd1.myworkdayjobs.com/wday/cxs/acme/External/job/US-NY/Analyst_R1");
        assert_eq!(p("https://www2.daad.de/deutschland/studienangebote/international-programmes/en/detail/4721/"), "daad");
        assert_eq!(p("https://boards.greenhouse.io/acme"), "page");
        assert_eq!(p("https://careers.acme.com/positions/77?gh_jid=77"), "https://boards-api.greenhouse.io/v1/boards/acme/jobs/77?pay_transparency=true");
        assert_eq!(p("https://apply.workable.com/acme/j/AB12CD34EF/"), "workable acme AB12CD34EF");
        assert_eq!(p("https://apply.workable.com/j/AB12CD34EF"), "workable ? AB12CD34EF");
        assert_eq!(p("https://acme.jobs.personio.de/job/123456?display=en"), "https://acme.jobs.personio.de/xml?language=en");
        assert_eq!(normal("arrangement", "OnSite"), "On-site");
        assert_eq!(normal("arrangement", "Office Tech-Flexible"), "Hybrid");
        assert_eq!(normal("employment", "FullTime"), "Full-time");
        assert_eq!(normal("employment", "Werkstudent"), "Part-time");
    }

    #[test]
    fn pages_use_structured_data_then_preview_then_text() -> Result<()> {
        let j = read("https://careers.example-jsonld.com/jobs/42", "job")?;
        assert_eq!(j.via, "Structured data (JobPosting)");
        assert_eq!(v(&j, "title"), "AI/ML Engineer");
        assert_eq!(v(&j, "company"), "Example Analytics");
        assert_eq!(v(&j, "location"), "Austin, TX");
        assert_eq!(v(&j, "country"), "United States");
        assert_eq!(v(&j, "deadline"), "2027-01-31");
        assert_eq!(v(&j, "salary"), "110,000–140,000 per year");
        assert!(j.fields["title"].sure);

        let o = read("https://blog.example-og.com/we-are-hiring", "job")?;
        assert_eq!(v(&o, "title"), "Junior Data Engineer");
        assert!(!o.fields["title"].sure);
        assert_eq!(v(&o, "company"), "Example OG Media");

        let us = read("https://grad.example-university.edu/programs/cs-phd", "program")?;
        assert_eq!(v(&us, "deadline"), "2026-12-15");
        assert!(v(&us, "language").contains("TOEFL"));
        assert!(v(&us, "fee").contains("$90"), "{}", v(&us, "fee"));
        assert_eq!(v(&us, "country"), "United States");

        let de = read("https://www.example-uni.de/en/msc-data-science", "program")?;
        assert_eq!(v(&de, "uniAssist"), "Yes");
        assert!(v(&de, "semesterFee").contains("320"));
        assert_eq!(v(&de, "deadline"), "2027-05-31");
        assert_eq!(v(&de, "country"), "Germany");

        assert!(read("https://portal.example-login.com/job/1", "job").unwrap_err().to_string().contains("login"));
        Ok(())
    }

    #[test]
    fn daad_pages_give_fees_deadlines_and_language() -> Result<()> {
        let d = read("https://www2.daad.de/deutschland/studienangebote/international-programmes/en/detail/9999/", "program")?;
        assert_eq!(v(&d, "name"), "Data Science and Society");
        assert_eq!(v(&d, "university"), "Example University of Applied Sciences");
        assert_eq!(v(&d, "degree"), "Master's");
        assert_eq!(v(&d, "intake"), "Winter semester");
        assert_eq!(v(&d, "fee"), "None (no tuition fees)");
        assert!(v(&d, "semesterFee").contains("310 EUR"));
        assert_eq!(v(&d, "deadline"), "2027-07-15");
        assert!(!d.fields["deadline"].sure);
        assert!(v(&d, "language").contains("IELTS"));
        assert_eq!(v(&d, "uniAssist"), "Yes");
        Ok(())
    }

    #[test]
    fn unsafe_and_walled_links_are_refused() {
        for bad in ["http://example.com/job", "https://localhost/x", "https://127.0.0.1/x", "https://[::1]/x", "https://user:pw@example.com/", "https://example.com:8443/", "https://printer/x", "https://router.local/x"] {
            assert!(allowed(&tauri::Url::parse(bad).unwrap()).is_err(), "{bad}");
        }
        assert!(private("10.1.2.3".parse().unwrap()));
        assert!(private("192.168.0.4".parse().unwrap()));
        assert!(private("169.254.169.254".parse().unwrap()));
        assert!(private("100.64.0.1".parse().unwrap()));
        assert!(private("::ffff:127.0.0.1".parse().unwrap()));
        assert!(private("fd00::1".parse().unwrap()));
        assert!(!private("93.184.216.34".parse().unwrap()));
        let e = read("https://www.linkedin.com/jobs/view/123", "job").unwrap_err().to_string();
        assert!(e.contains("LinkedIn"), "{e}");
        assert!(read("https://de.indeed.com/viewjob?jk=1", "job").unwrap_err().to_string().contains("Indeed"));
        assert!(read("https://unknown.example.org/", "job").is_err());
    }

    #[test]
    fn workable_personio_and_own_sites() -> Result<()> {
        for link in ["https://apply.workable.com/j/AB12CD34EF", "https://apply.workable.com/example-robotics/j/AB12CD34EF/"] {
            let w = read(link, "job")?;
            assert_eq!(w.via, "Workable job board", "{link}");
            assert_eq!(v(&w, "title"), "Machine Learning Engineer - EMEA Remote");
            assert_eq!(v(&w, "company"), "Example Robotics");
            assert_eq!(v(&w, "website"), "https://robotics.example.com/");
            assert_eq!(v(&w, "location"), "Lyon, Auvergne-Rhône-Alpes");
            assert_eq!(v(&w, "country"), "France");
            assert_eq!(v(&w, "arrangement"), "Remote");
            assert_eq!(v(&w, "employment"), "Full-time");
            assert_eq!(v(&w, "jobId"), "ML-07");
            assert!(w.text.contains("Python and PyTorch"));
        }
        let p = read("https://example-data.jobs.personio.de/job/222222?language=en", "job")?;
        assert_eq!(p.via, "Personio job feed");
        assert_eq!(v(&p, "title"), "Working Student Data Engineering (m/w/d)");
        assert_eq!(v(&p, "company"), "Example Data GmbH");
        assert_eq!(v(&p, "location"), "Berlin");
        assert_eq!(v(&p, "employment"), "Part-time");
        assert!(p.text.contains("Keep & test Airflow jobs"), "{}", p.text);
        assert!(read("https://example-data.jobs.personio.de/job/999", "job").unwrap_err().to_string().contains("no longer"));
        // A Greenhouse id on the company's own site whose board name is not the
        // site's name: the page itself is read instead.
        let own = read("https://careers.example-own-site.com/jobs/42?gh_jid=42", "job")?;
        assert_eq!(own.via, "Structured data (JobPosting)");
        Ok(())
    }

    #[test]
    fn program_periods_amounts_and_robot_checks() -> Result<()> {
        let p = read("https://www.example-tu.de/en/data-engineering", "program")?;
        assert_eq!(v(&p, "deadlineText"), "Winter semester: 01.02. – 31.05.Summer semester: 01.10. – 30.11.");
        assert_eq!(v(&p, "deadline"), "2027-05-31");
        assert!(!p.fields["deadline"].sure);
        assert!(v(&p, "fee").contains("3,000 euros"), "{}", v(&p, "fee"));
        assert_eq!(v(&p, "language"), "English: IELTS 6.5 or TOEFL iBT 88.");
        assert_eq!(v(&p, "university"), "Example Technical University");
        let e = read("https://www.example-botwall.de/master", "program").unwrap_err().to_string();
        assert!(e.contains("robot check"), "{e}");
        Ok(())
    }

    #[test]
    fn loose_dates_are_found() {
        let t = today();
        assert_eq!(find_date("Deadline: 15 January 2027", t), Some(("2027-01-15".into(), true)));
        assert_eq!(find_date("Apply by December 1, 2026 at noon", t), Some(("2026-12-01".into(), true)));
        assert_eq!(find_date("Frist 31.05.2027", t), Some(("2027-05-31".into(), true)));
        assert_eq!(find_date("30 April for the following winter semester", t), Some(("2027-04-30".into(), false)));
        assert_eq!(find_date("Please check our website.", t), None);
        assert_eq!(find_date("May the best win", t), None);
        assert_eq!(find_date("Winter semester: 01.02. – 31.05.", t), Some(("2027-05-31".into(), false)));
        assert_eq!(find_date("Application period: 1 November 2026 - 15 January 2027", t), Some(("2027-01-15".into(), true)));
        assert_eq!(find_date("Version 2.1.3 released", t), None);
        assert_eq!(date_near("The portal opens on September 15, 2026. The deadline is December 1, 2026.", &["deadline"], t), Some(("2026-12-01".into(), true)));
        let page = "Application deadlines\nWinter semester\n15 July for international applicants";
        assert_eq!(deadline_line(page, &["deadline"], t).and_then(|x| x.1), Some(("2027-07-15".into(), false)));
    }

    /// Reads real public pages: `LIVE_URLS=file LIVE_OUT=dir cargo test live_pages -- --ignored --nocapture`.
    /// Each line of the file is "job URL" or "program URL". Every download is saved
    /// to LIVE_OUT so trimmed copies can become fixtures. Only plain GETs are made.
    #[test]
    #[ignore = "Downloads real pages; run by hand"]
    fn live_pages() {
        let list = std::fs::read_to_string(std::env::var("LIVE_URLS").unwrap()).unwrap();
        let out = std::path::PathBuf::from(std::env::var("LIVE_OUT").unwrap());
        std::fs::create_dir_all(&out).unwrap();
        let n = std::cell::Cell::new(0);
        for line in list.lines().filter(|l| !l.trim().is_empty() && !l.starts_with('#')) {
            let (kind, url) = line.split_once(' ').unwrap();
            let saving = |u: &str, w: Want| {
                let via = match std::env::var("LIVE_ARCHIVE") {
                    Ok(_) if u.contains("daad.de/") => format!("https://web.archive.org/web/2026id_/{u}"),
                    _ => u.to_owned(),
                };
                let body = get(&via, w)?;
                n.set(n.get() + 1);
                std::fs::write(out.join(format!("{:02}.raw", n.get())), format!("{u}\n{body}")).unwrap();
                Ok(body)
            };
            let today = chrono::Local::now().date_naive();
            match read_with(url.trim(), kind, today, &saving) {
                Ok(f) => {
                    println!("=== {url}\nvia {} · text {} chars", f.via, f.text.len());
                    for (k, v) in &f.fields {
                        println!("  {k}{}: {}", if v.sure { "" } else { " (check)" }, v.value.chars().take(140).collect::<String>().replace('\n', " / "));
                    }
                }
                Err(e) => println!("=== {url}\nERROR {e}"),
            }
        }
    }
}
