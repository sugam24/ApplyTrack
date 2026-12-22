//! Watched companies. A career page with a public job list (Greenhouse,
//! Lever, Ashby, Workable, SmartRecruiters, Personio, Recruitee) is read as a
//! list of roles once a day; any other page is compared with the text it had
//! the day before. Downloads use the same safe reader as Add from link.
//! Nothing here deletes a role: dismissed roles stay and can be restored.
use crate::fetch::{self, Want};
use crate::storage::Result;
use regex::Regex;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::sync::OnceLock;

pub const METHODS: [&str; 8] = ["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "personio", "recruitee", "page"];
/// Roles kept from one board in one check.
const MOST: usize = 3000;

fn yes() -> bool {
    true
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Watch {
    #[serde(default)]
    pub id: String,
    pub name: String,
    pub url: String,
    pub method: String,
    #[serde(default)]
    pub board: String,
    /// Comma-separated words, matched as whole words in the role title.
    #[serde(default)]
    pub keywords: String,
    #[serde(default)]
    pub match_all: bool,
    /// Comma-separated places, such as "Remote, Germany".
    #[serde(default)]
    pub places: String,
    #[serde(default = "yes")]
    pub notify: bool,
    #[serde(default)]
    pub added: String,
    #[serde(default)]
    pub checked: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub position: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Role {
    pub watch: String,
    pub key: String,
    pub title: String,
    pub location: String,
    pub url: String,
    pub posted: String,
    pub first_seen: String,
    pub last_seen: String,
    pub state: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Change {
    pub id: String,
    pub watch: String,
    pub found: String,
    pub added: String,
    pub state: String,
}

#[derive(Serialize, Debug, PartialEq, Default)]
pub struct Watching {
    pub watches: Vec<Watch>,
    /// Roles that fit their company's keywords and places, in any state.
    pub roles: Vec<Role>,
    pub changes: Vec<Change>,
}

/// One role as a job list gives it.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Found {
    pub key: String,
    pub title: String,
    #[serde(default)]
    pub location: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub posted: String,
}

/// What one check brought back.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "kind")]
pub enum Outcome {
    Roles { roles: Vec<Found> },
    Page { text: String },
    Failed { message: String },
}

/// What a pasted career page link turned out to be.
#[derive(Serialize, Debug, PartialEq, Default)]
pub struct Detected {
    pub method: String,
    pub board: String,
    pub name: String,
    /// Open roles on the list, or lines of text on a page.
    pub count: usize,
    pub note: String,
}

pub fn present(db: &Connection) -> Result<bool> {
    Ok(db.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='watches')", [], |r| r.get(0))?)
}

fn require(db: &Connection) -> Result<()> {
    if present(db)? {
        Ok(())
    } else {
        Err("Update ApplyTrack to watch companies.".into())
    }
}

fn now() -> String {
    chrono::Local::now().format("%Y-%m-%d %H:%M").to_string()
}

/* ---------- matching ---------- */

fn words(list: &str) -> Vec<String> {
    list.split(',').map(|w| w.trim().to_lowercase()).filter(|w| !w.is_empty()).collect()
}

/// Whether `word` appears in `text` as a whole word or phrase ("ML" is not in "HTML").
fn has_word(text: &str, word: &str) -> bool {
    let t = text.to_lowercase();
    let mut from = 0;
    while let Some(at) = t[from..].find(word) {
        let start = from + at;
        let end = start + word.len();
        let before = t[..start].chars().next_back();
        let after = t[end..].chars().next();
        if !before.is_some_and(char::is_alphanumeric) && !after.is_some_and(char::is_alphanumeric) {
            return true;
        }
        from = start + word.chars().next().map_or(1, char::len_utf8);
    }
    false
}

/// Whether a role fits the keywords (in its title) and places (in its location).
pub fn matches(title: &str, location: &str, keywords: &str, all: bool, places: &str) -> bool {
    let k = words(keywords);
    let fits = k.is_empty() || if all { k.iter().all(|w| has_word(title, w)) } else { k.iter().any(|w| has_word(title, w)) };
    let p = words(places);
    let here = p.is_empty()
        || p.iter().any(|w| location.to_lowercase().contains(w.as_str()) || (w == "remote" && has_word(title, "remote")));
    fits && here
}

/* ---------- reading the lists ---------- */

fn re(cell: &'static OnceLock<Regex>, pattern: &str) -> &'static Regex {
    fetch::re(cell, pattern)
}

fn day(v: &str) -> String {
    v.get(..10).filter(|d| chrono::NaiveDate::parse_from_str(d, "%Y-%m-%d").is_ok()).unwrap_or_default().to_owned()
}

fn token_ok(t: &str) -> bool {
    !t.is_empty() && t.len() <= 100 && t.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

/// The job list a career page link points at directly, if any.
pub fn board_of(url: &tauri::Url) -> Option<(String, String)> {
    let host = url.host_str()?.to_lowercase();
    let parts: Vec<String> = url.path_segments().map(|p| p.filter(|x| !x.is_empty()).map(str::to_owned).collect()).unwrap_or_default();
    let first = parts.first().cloned().unwrap_or_default();
    let query = |k: &str| url.query_pairs().find(|(n, _)| n == k).map(|(_, v)| v.into_owned());
    let found = match host.as_str() {
        "boards.greenhouse.io" | "job-boards.greenhouse.io" | "boards.eu.greenhouse.io" | "job-boards.eu.greenhouse.io" => {
            let token = if first == "embed" { query("for").unwrap_or_default() } else { first };
            let eu = if host.contains(".eu.") { "eu:" } else { "" };
            ("greenhouse", format!("{eu}{token}"))
        }
        "boards-api.greenhouse.io" => ("greenhouse", parts.get(2).cloned().unwrap_or_default()),
        "boards-api.eu.greenhouse.io" => ("greenhouse", format!("eu:{}", parts.get(2).cloned().unwrap_or_default())),
        "jobs.lever.co" => ("lever", first),
        "jobs.eu.lever.co" => ("lever", format!("eu:{first}")),
        "jobs.ashbyhq.com" => ("ashby", first),
        "apply.workable.com" if first != "j" && first != "api" => ("workable", first),
        "jobs.smartrecruiters.com" | "careers.smartrecruiters.com" => ("smartrecruiters", first),
        h if h.ends_with(".jobs.personio.de") || h.ends_with(".jobs.personio.com") => ("personio", h.to_owned()),
        h if h.ends_with(".recruitee.com") => ("recruitee", h.trim_end_matches(".recruitee.com").to_owned()),
        _ => return None,
    };
    let bare = found.1.trim_start_matches("eu:");
    token_ok(bare).then(|| (found.0.to_owned(), found.1))
}

/// Job lists a company page embeds or links to, best first.
fn embedded(html: &str) -> Vec<(String, String)> {
    static LINKS: OnceLock<Regex> = OnceLock::new();
    static API: OnceLock<Regex> = OnceLock::new();
    let mut out: Vec<(String, String)> = Vec::new();
    let mut add = |found: (String, String)| {
        let bare = found.1.trim_start_matches("eu:").to_lowercase();
        if !["j", "api", "embed", "www", ""].contains(&bare.as_str()) && !out.contains(&found) {
            out.push(found);
        }
    };
    // Each address is read the way a pasted link is, so EU boards stay EU boards.
    for c in re(
        &LINKS,
        r#"(?i)(?:https?:)?//((?:(?:job-)?boards(?:\.eu)?\.greenhouse\.io|jobs(?:\.eu)?\.lever\.co|jobs\.ashbyhq\.com|apply\.workable\.com|(?:jobs|careers)\.smartrecruiters\.com|[a-z0-9-]+\.jobs\.personio\.(?:de|com)|[a-z0-9-]+\.recruitee\.com)[^\s"'<>\\)]*)"#,
    )
    .captures_iter(html)
    {
        let Ok(mut url) = tauri::Url::parse(&format!("https://{}", c[1].replace("&amp;", "&"))) else { continue };
        // "embed/job_board/js?for=acme" names the board in the query.
        if url.path().starts_with("/embed/") {
            url.set_path("/embed");
        }
        if let Some(found) = board_of(&url) {
            add(found);
        }
    }
    for c in re(&API, r"(?i)boards-api(\.eu)?\.greenhouse\.io/v1/boards/([A-Za-z0-9_-]+)").captures_iter(html) {
        add(("greenhouse".into(), format!("{}{}", if c.get(1).is_some() { "eu:" } else { "" }, &c[2])));
    }
    out
}

fn api_of(method: &str, board: &str) -> (String, Want) {
    let (eu, b) = match board.strip_prefix("eu:") {
        Some(b) => (true, b),
        None => (false, board),
    };
    match method {
        "greenhouse" => (format!("https://boards-api{}.greenhouse.io/v1/boards/{b}/jobs", if eu { ".eu" } else { "" }), Want::BigJson),
        "lever" => (format!("https://api{}.lever.co/v0/postings/{b}?mode=json", if eu { ".eu" } else { "" }), Want::BigJson),
        "ashby" => (format!("https://api.ashbyhq.com/posting-api/job-board/{b}"), Want::BigJson),
        "workable" => (format!("https://apply.workable.com/api/v1/widget/accounts/{b}"), Want::BigJson),
        "smartrecruiters" => (format!("https://api.smartrecruiters.com/v1/companies/{b}/postings?limit=100"), Want::Json),
        "personio" => (format!("https://{b}/xml?language=en"), Want::BigJson),
        _ => (format!("https://{b}.recruitee.com/api/offers/"), Want::BigJson),
    }
}

fn place(parts: &[String]) -> String {
    let mut out: Vec<&str> = Vec::new();
    for p in parts.iter().map(|p| p.trim()).filter(|p| !p.is_empty()) {
        if !out.iter().any(|o| o.eq_ignore_ascii_case(p)) {
            out.push(p);
        }
    }
    out.join(", ")
}

/// Reads one job list. Returns the roles and the company's name when the list gives it.
pub fn roles(method: &str, board: &str, get: &dyn Fn(&str, Want) -> Result<String>) -> Result<(Vec<Found>, String)> {
    let (api, want) = api_of(method, board);
    let body = get(&api, want)?;
    let s = fetch::s;
    let mut name = String::new();
    let mut out = Vec::new();
    if method == "personio" {
        static POS: OnceLock<Regex> = OnceLock::new();
        static TAG: OnceLock<Regex> = OnceLock::new();
        for c in re(&POS, r"(?s)<position>(.*?)</position>").captures_iter(&body) {
            let block = &c[1];
            let tag = |n: &str| {
                re(&TAG, r"(?s)<([a-zA-Z]+)>(.*?)</([a-zA-Z]+)>")
                    .captures_iter(block)
                    .find(|t| &t[1] == n && &t[3] == n)
                    .map(|t| fetch::decode(t[2].trim()))
                    .unwrap_or_default()
            };
            if name.is_empty() {
                name = tag("subcompany");
            }
            let id = tag("id");
            out.push(Found {
                url: format!("https://{board}/job/{id}"),
                key: id,
                title: tag("name").split_whitespace().collect::<Vec<_>>().join(" "),
                location: tag("office"),
                posted: day(&tag("createdAt")),
            });
        }
        return Ok((out, name));
    }
    const UNREADABLE: &str = "The job list could not be read. The company may have moved its jobs elsewhere.";
    let mut v: Value = serde_json::from_str(&body).map_err(|_| UNREADABLE)?;
    if method == "smartrecruiters" {
        // This list comes in pages of 100. A page that fails fails the check, so
        // roles are never taken for closed because half the list was missing.
        let total = v["totalFound"].as_u64().unwrap_or(0).min(1000);
        while let Some(have) = v["content"].as_array().map(|c| c.len() as u64).filter(|n| *n > 0 && *n < total) {
            let next: Value = serde_json::from_str(&get(&format!("{api}&offset={have}"), Want::Json)?).map_err(|_| UNREADABLE)?;
            let more = next["content"].as_array().cloned().unwrap_or_default();
            if more.is_empty() {
                break;
            }
            if let Some(list) = v["content"].as_array_mut() {
                list.extend(more);
            }
        }
    }
    match method {
        "greenhouse" => {
            for j in v["jobs"].as_array().into_iter().flatten() {
                if name.is_empty() {
                    name = s(&j["company_name"]);
                }
                out.push(Found {
                    key: s(&j["id"]),
                    title: s(&j["title"]),
                    location: s(&j["location"]["name"]),
                    url: s(&j["absolute_url"]),
                    posted: day(&s(if j["first_published"].is_null() { &j["updated_at"] } else { &j["first_published"] })),
                });
            }
        }
        "lever" => {
            let b = board.trim_start_matches("eu:");
            for j in v.as_array().into_iter().flatten() {
                let posted = j["createdAt"].as_i64().and_then(chrono::DateTime::from_timestamp_millis).map(|d| d.format("%Y-%m-%d").to_string()).unwrap_or_default();
                let remote = if s(&j["workplaceType"]).eq_ignore_ascii_case("remote") { "Remote".to_owned() } else { String::new() };
                out.push(Found {
                    key: s(&j["id"]),
                    title: s(&j["text"]),
                    location: place(&[s(&j["categories"]["location"]), remote]),
                    url: s(&j["hostedUrl"]),
                    posted,
                });
            }
            name = fetch::title_case(b);
        }
        "ashby" => {
            for j in v["jobs"].as_array().into_iter().flatten() {
                if j["isListed"].as_bool() == Some(false) {
                    continue;
                }
                let remote = if j["isRemote"].as_bool() == Some(true) { "Remote".to_owned() } else { String::new() };
                out.push(Found {
                    key: s(&j["id"]),
                    title: s(&j["title"]),
                    location: place(&[s(&j["location"]), remote]),
                    url: s(&j["jobUrl"]),
                    posted: day(&s(&j["publishedAt"])),
                });
            }
            name = fetch::title_case(board);
        }
        "workable" => {
            name = s(&v["name"]);
            for j in v["jobs"].as_array().into_iter().flatten() {
                let remote = if j["telecommuting"].as_bool() == Some(true) { "Remote".to_owned() } else { String::new() };
                out.push(Found {
                    key: s(&j["shortcode"]),
                    title: s(&j["title"]),
                    location: place(&[s(&j["city"]), s(&j["country"]), remote]),
                    url: s(&j["url"]),
                    posted: day(&s(&j["published_on"])),
                });
            }
        }
        "smartrecruiters" => {
            for j in v["content"].as_array().into_iter().flatten() {
                if name.is_empty() {
                    name = s(&j["company"]["name"]);
                }
                let l = &j["location"];
                let full = s(&l["fullLocation"]);
                let full = if full.is_empty() { place(&[s(&l["city"]), fetch::country_name(&s(&l["country"]))]) } else { place(&full.split(',').map(str::to_owned).collect::<Vec<_>>()) };
                let remote = if l["remote"].as_bool() == Some(true) { "Remote".to_owned() } else { String::new() };
                let id = s(&j["id"]);
                out.push(Found {
                    url: format!("https://jobs.smartrecruiters.com/{board}/{id}"),
                    key: id,
                    title: s(&j["name"]),
                    location: place(&[full, remote]),
                    posted: day(&s(&j["releasedDate"])),
                });
            }
        }
        _ => {
            for j in v["offers"].as_array().into_iter().flatten() {
                let remote = if j["remote"].as_bool() == Some(true) { "Remote".to_owned() } else { String::new() };
                out.push(Found {
                    key: s(&j["id"]),
                    title: s(&j["title"]),
                    location: place(&[s(&j["location"]), remote]),
                    url: s(&j["careers_url"]),
                    posted: day(&s(&j["published_at"])),
                });
            }
            name = fetch::title_case(board);
        }
    }
    out.retain(|f| !f.key.is_empty() && !f.title.trim().is_empty());
    out.truncate(MOST);
    Ok((out, name))
}

/* ---------- pages without a list ---------- */

/// The readable lines of a page, without blank or very short ones.
pub fn lines(text: &str) -> Vec<String> {
    text.lines()
        .map(|l| l.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|l| l.chars().filter(|c| c.is_alphabetic()).count() >= 4)
        .collect()
}

/// A line with numbers blanked, so counters, dates and times are not news.
fn shape(line: &str) -> String {
    let mut out = String::new();
    let mut digits = false;
    for c in line.to_lowercase().chars() {
        if c.is_ascii_digit() {
            if !digits {
                out.push('#');
            }
            digits = true;
        } else {
            digits = false;
            out.push(c);
        }
    }
    // "1 day" and "3 days" are the same line.
    out.split(' ').map(|w| w.strip_suffix('s').filter(|x| x.len() > 2).unwrap_or(w)).collect::<Vec<_>>().join(" ")
}

/// Lines of `new` that were not on the page before, at most 40.
pub fn added(old: &str, new: &str) -> Vec<String> {
    let before: HashSet<String> = lines(old).iter().map(|l| shape(l)).collect();
    let mut seen = HashSet::new();
    lines(new)
        .into_iter()
        .filter(|l| {
            let k = shape(l);
            !before.contains(&k) && seen.insert(k)
        })
        .map(|l| fetch::clip(&l, 300))
        .take(40)
        .collect()
}

fn page_name(html: &str, url: &tauri::Url) -> String {
    static TITLE: OnceLock<Regex> = OnceLock::new();
    fetch::meta(html, "og:site_name")
        .or_else(|| {
            re(&TITLE, r"(?is)<title[^>]*>(.*?)</title>").captures(html).map(|c| {
                let t = fetch::text_of(&c[1]);
                t.split([' ', '|', '-', '–']).filter(|w| !w.is_empty()).take(3).collect::<Vec<_>>().join(" ")
            })
        })
        .filter(|n| !n.trim().is_empty())
        .unwrap_or_else(|| url.host_str().unwrap_or_default().trim_start_matches("www.").to_owned())
}

/// Works out how to watch a career page: its public job list when there is
/// one (named by the link or embedded in the page), else the page's text.
const EMPTY: &str = "This list has no open roles right now. That is fine if the company is not hiring; if it moved its jobs elsewhere, paste its careers page instead.";

pub fn detect(raw: &str, get: &dyn Fn(&str, Want) -> Result<String>) -> Result<Detected> {
    let url = tauri::Url::parse(raw.trim()).map_err(|_| "Paste a full web address that starts with https://")?;
    if let Some(site) = url.host_str().and_then(fetch::walled) {
        return Err(format!("{site} needs a login, so it cannot be watched. Add the company's own career page instead.").into());
    }
    if let Some((method, board)) = board_of(&url) {
        let (list, name) = roles(&method, &board, get)?;
        let note = if list.is_empty() { EMPTY.to_owned() } else { String::new() };
        return Ok(Detected { count: list.len(), name, note, method, board });
    }
    let html = get(url.as_str(), Want::Page)?;
    static TITLE: OnceLock<Regex> = OnceLock::new();
    let title = re(&TITLE, r"(?is)<title[^>]*>(.*?)</title>").captures(&html).map(|c| fetch::text_of(&c[1]).to_lowercase()).unwrap_or_default();
    if title.contains("not found") || title.starts_with("404") || title.contains("page does not exist") {
        return Err("This page says it was not found. Open the company's careers page in your browser and paste its address.".into());
    }
    for (method, board) in embedded(&html).into_iter().take(3) {
        if let Ok((list, name)) = roles(&method, &board, get) {
            let name = if name.is_empty() { page_name(&html, &url) } else { name };
            return Ok(Detected { count: list.len(), name, note: String::new(), method, board });
        }
    }
    let text = lines(&fetch::text_of(&html));
    let note = if text.len() < 8 {
        "This page shows very little text (it may be built by scripts), so changes can be missed. If the company lists its jobs on Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Personio or Recruitee, paste that link instead.".into()
    } else {
        String::new()
    };
    Ok(Detected { method: "page".into(), board: String::new(), name: page_name(&html, &url), count: text.len(), note })
}

/// Downloads what one watch needs. Never touches storage.
pub fn check(w: &Watch, get: &dyn Fn(&str, Want) -> Result<String>) -> Outcome {
    let result = if w.method == "page" {
        get(&w.url, Want::Page).map(|html| Outcome::Page { text: lines(&fetch::text_of(&html)).join("\n") })
    } else {
        roles(&w.method, &w.board, get).map(|(roles, _)| Outcome::Roles { roles })
    };
    result.unwrap_or_else(|e| Outcome::Failed { message: e.to_string() })
}

/* ---------- storage ---------- */

pub fn list(db: &Connection) -> Result<Watching> {
    if !present(db)? {
        return Ok(Watching::default());
    }
    let watches = db
        .prepare("SELECT id,name,url,method,board,keywords,match_all,places,notify,added,checked,status,position FROM watches ORDER BY position,rowid")?
        .query_map([], |r| {
            Ok(Watch {
                id: r.get(0)?,
                name: r.get(1)?,
                url: r.get(2)?,
                method: r.get(3)?,
                board: r.get(4)?,
                keywords: r.get(5)?,
                match_all: r.get::<_, i64>(6)? == 1,
                places: r.get(7)?,
                notify: r.get::<_, i64>(8)? == 1,
                added: r.get(9)?,
                checked: r.get(10)?,
                status: r.get(11)?,
                position: r.get(12)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    let roles = db
        .prepare("SELECT watch,key,title,location,url,posted,first_seen,last_seen,state FROM watch_roles WHERE matched=1 ORDER BY first_seen DESC,posted DESC,rowid DESC")?
        .query_map([], |r| {
            Ok(Role {
                watch: r.get(0)?,
                key: r.get(1)?,
                title: r.get(2)?,
                location: r.get(3)?,
                url: r.get(4)?,
                posted: r.get(5)?,
                first_seen: r.get(6)?,
                last_seen: r.get(7)?,
                state: r.get(8)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    let changes = db
        .prepare("SELECT id,watch,found,added,state FROM watch_changes ORDER BY found DESC,rowid DESC")?
        .query_map([], |r| Ok(Change { id: r.get(0)?, watch: r.get(1)?, found: r.get(2)?, added: r.get(3)?, state: r.get(4)? }))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(Watching { watches, roles, changes })
}

fn rematch(tx: &Connection, id: &str) -> Result<()> {
    let (keywords, all, places): (String, i64, String) =
        tx.query_row("SELECT keywords,match_all,places FROM watches WHERE id=?", [id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
    let found: Vec<(String, String, String)> = tx
        .prepare("SELECT key,title,location FROM watch_roles WHERE watch=?")?
        .query_map([id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<_>>()?;
    for (key, title, location) in found {
        let m = matches(&title, &location, &keywords, all == 1, &places) as i64;
        tx.execute("UPDATE watch_roles SET matched=? WHERE watch=? AND key=?", params![m, id, key])?;
    }
    Ok(())
}

/// Adds or updates a watched company. Returns its id.
pub fn save(tx: &Connection, w: Watch) -> Result<String> {
    require(tx)?;
    let name = w.name.trim();
    if name.is_empty() || name.chars().count() > 120 {
        return Err("Give the company a name of at most 120 characters.".into());
    }
    let url = tauri::Url::parse(w.url.trim()).map_err(|_| "Use a web address that starts with https://")?;
    if url.scheme() != "https" || url.as_str().len() > 2000 {
        return Err("Use a web address that starts with https://".into());
    }
    if !METHODS.contains(&w.method.as_str()) || (w.method != "page" && !token_ok(w.board.trim_start_matches("eu:"))) {
        return Err("Check the link again: the job list was not recognised.".into());
    }
    if w.keywords.chars().count() > 500 || w.places.chars().count() > 300 {
        return Err("Too many keywords or places: keep them under 500 characters.".into());
    }
    let board = if w.method == "page" { String::new() } else { w.board.clone() };
    let exists: bool = !w.id.is_empty() && tx.query_row("SELECT EXISTS(SELECT 1 FROM watches WHERE id=?)", [&w.id], |r| r.get(0))?;
    let id = if exists {
        let old: (String, String, String) = tx.query_row("SELECT url,method,board FROM watches WHERE id=?", [&w.id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        // A new address starts the page comparison again.
        let fresh = old != (url.to_string(), w.method.clone(), board.clone());
        tx.execute(
            "UPDATE watches SET name=?,url=?,method=?,board=?,keywords=?,match_all=?,places=?,notify=?,snapshot=CASE WHEN ? THEN '' ELSE snapshot END,checked=CASE WHEN ? THEN '' ELSE checked END WHERE id=?",
            params![name, url.as_str(), w.method, board, w.keywords.trim(), w.match_all as i64, w.places.trim(), w.notify as i64, fresh, fresh, w.id],
        )?;
        w.id.clone()
    } else {
        let id = uuid::Uuid::new_v4().to_string();
        tx.execute(
            "INSERT INTO watches(id,name,url,method,board,keywords,match_all,places,notify,added,position) VALUES(?,?,?,?,?,?,?,?,?,?,(SELECT coalesce(max(position),0)+1 FROM watches))",
            params![id, name, url.as_str(), w.method, board, w.keywords.trim(), w.match_all as i64, w.places.trim(), w.notify as i64, now()],
        )?;
        id
    };
    rematch(tx, &id)?;
    Ok(id)
}

/// Stores one check. Returns how many new roles fit (or 1 when a page changed).
pub fn apply(tx: &Connection, id: &str, outcome: Outcome) -> Result<usize> {
    require(tx)?;
    let row: Option<(String, i64, String, String)> = tx
        .query_row("SELECT keywords,match_all,places,snapshot FROM watches WHERE id=?", [id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
        .optional()?;
    let Some((keywords, all, places, snapshot)) = row else {
        return Ok(0);
    };
    let at = now();
    let mut fresh = 0;
    let status = match outcome {
        Outcome::Failed { message } => format!("Last check failed: {message}"),
        Outcome::Roles { roles } => {
            let total = roles.len();
            for f in roles.into_iter().take(MOST) {
                let known: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM watch_roles WHERE watch=? AND key=?)", params![id, f.key], |r| r.get(0))?;
                let m = matches(&f.title, &f.location, &keywords, all == 1, &places);
                tx.execute(
                    "INSERT INTO watch_roles(watch,key,title,location,url,posted,first_seen,last_seen,matched) VALUES(?,?,?,?,?,?,?,?,?)
                     ON CONFLICT(watch,key) DO UPDATE SET title=excluded.title,location=excluded.location,url=excluded.url,posted=excluded.posted,last_seen=excluded.last_seen,matched=excluded.matched",
                    params![id, f.key, fetch::clip(&f.title, 300), fetch::clip(&f.location, 300), f.url, f.posted, at, at, m as i64],
                )?;
                if !known && m {
                    fresh += 1;
                }
            }
            let fits: i64 = tx.query_row("SELECT count(*) FROM watch_roles WHERE watch=? AND matched=1 AND last_seen=?", params![id, at], |r| r.get(0))?;
            let roles = if total == 1 { "1 open role".to_owned() } else { format!("{total} open roles") };
            if keywords.trim().is_empty() && places.trim().is_empty() {
                format!("{roles}, {fresh} new")
            } else {
                format!("{roles}, {fits} fit your filters, {fresh} new")
            }
        }
        Outcome::Page { text } => {
            let text = fetch::clip(&text, 200_000);
            let msg = if snapshot.is_empty() {
                "Page saved. From the next check, new lines on it show here.".to_owned()
            } else {
                let new = added(&snapshot, &text);
                if new.is_empty() {
                    "No new text since the last check.".to_owned()
                } else {
                    tx.execute(
                        "INSERT INTO watch_changes VALUES(?,?,?,?,'new')",
                        params![uuid::Uuid::new_v4().to_string(), id, at, new.join("\n")],
                    )?;
                    fresh = 1;
                    format!("{} new lines since the last check", new.len())
                }
            };
            tx.execute("UPDATE watches SET snapshot=? WHERE id=?", params![text, id])?;
            if lines(&text).len() < 8 {
                format!("{msg} This page shows very little text, so changes can be missed.")
            } else {
                msg
            }
        }
    };
    tx.execute("UPDATE watches SET checked=?,status=? WHERE id=?", params![at, status, id])?;
    Ok(fresh)
}

pub fn role_state(tx: &Connection, watch: &str, key: &str, state: &str) -> Result<()> {
    require(tx)?;
    if !["new", "saved", "added", "dismissed"].contains(&state) {
        return Err("Unknown role state".into());
    }
    if tx.execute("UPDATE watch_roles SET state=? WHERE watch=? AND key=?", params![state, watch, key])? != 1 {
        return Err("Role not found. Reload and try again.".into());
    }
    Ok(())
}

pub fn change_state(tx: &Connection, id: &str, state: &str) -> Result<()> {
    require(tx)?;
    if !["new", "seen", "dismissed"].contains(&state) {
        return Err("Unknown change state".into());
    }
    if tx.execute("UPDATE watch_changes SET state=? WHERE id=?", params![state, id])? != 1 {
        return Err("Change not found. Reload and try again.".into());
    }
    Ok(())
}

/// Stops watching a company, after the page's undo time. Roles go with it.
pub fn delete(tx: &Connection, id: &str) -> Result<bool> {
    require(tx)?;
    Ok(tx.execute("DELETE FROM watches WHERE id=?", [id])? == 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keywords_and_places() {
        assert!(matches("Senior Data Engineer", "Berlin, Germany", "data engineer, ml", false, ""));
        assert!(matches("ML Engineer", "Remote", "data engineer, ml", false, "remote, germany"));
        assert!(!matches("HTML Developer", "Berlin", "ml", false, ""));
        assert!(!matches("Data Engineer", "Austin, TX", "data", false, "Germany, Remote"));
        assert!(matches("Data Engineer (Remote)", "Austin, TX", "data", false, "Remote"));
        assert!(matches("Data Platform Engineer", "", "data, engineer", true, ""));
        assert!(!matches("Data Analyst", "", "data, engineer", true, ""));
        assert!(matches("Anything", "Anywhere", "", false, ""));
    }

    #[test]
    fn links_name_their_lists() {
        let b = |u: &str| board_of(&tauri::Url::parse(u).unwrap());
        assert_eq!(b("https://boards.greenhouse.io/acme"), Some(("greenhouse".into(), "acme".into())));
        assert_eq!(b("https://job-boards.eu.greenhouse.io/acme/jobs/1"), Some(("greenhouse".into(), "eu:acme".into())));
        assert_eq!(b("https://boards.greenhouse.io/embed/job_board?for=acme"), Some(("greenhouse".into(), "acme".into())));
        assert_eq!(b("https://jobs.lever.co/acme"), Some(("lever".into(), "acme".into())));
        assert_eq!(b("https://jobs.ashbyhq.com/acme"), Some(("ashby".into(), "acme".into())));
        assert_eq!(b("https://apply.workable.com/acme/"), Some(("workable".into(), "acme".into())));
        assert_eq!(b("https://apply.workable.com/j/ABC"), None);
        assert_eq!(b("https://acme.jobs.personio.de/"), Some(("personio".into(), "acme.jobs.personio.de".into())));
        assert_eq!(b("https://acme.recruitee.com/"), Some(("recruitee".into(), "acme".into())));
        assert_eq!(b("https://jobs.smartrecruiters.com/Acme"), Some(("smartrecruiters".into(), "Acme".into())));
        assert_eq!(b("https://www.acme.com/careers"), None);
        let html = r#"<script src="https://boards.greenhouse.io/embed/job_board/js?for=acmeco"></script><a href="https://jobs.lever.co/other">x</a>"#;
        assert_eq!(embedded(html), vec![("greenhouse".into(), "acmeco".into()), ("lever".into(), "other".into())]);
    }

    #[test]
    fn embedded_lists_keep_their_region_and_spelling() {
        let html = r#"<script src="https://boards.eu.greenhouse.io/embed/job_board/js?for=acme&amp;b=1"></script>
            <a href='https://jobs.eu.lever.co/acme/1'>x</a><a href="https://careers.smartrecruiters.com/AcmeGmbH">y</a>
            <a href="https://jobs.lever.co/">empty</a><i data-u="https://boards-api.greenhouse.io/v1/boards/other/jobs"></i>"#;
        let want: Vec<(String, String)> =
            [("greenhouse", "eu:acme"), ("lever", "eu:acme"), ("smartrecruiters", "AcmeGmbH"), ("greenhouse", "other")].map(|(a, b)| (a.into(), b.into())).into();
        assert_eq!(embedded(html), want);
    }

    #[test]
    fn long_lists_are_read_to_the_end() {
        let page = |from: usize, n: usize| {
            let content: Vec<_> = (from..from + n).map(|i| serde_json::json!({"id": i.to_string(), "name": format!("Role {i}"), "location": {}})).collect();
            serde_json::json!({"totalFound": 230, "content": content}).to_string()
        };
        let get = |u: &str, _: Want| -> Result<String> {
            Ok(match u.split("&offset=").nth(1) {
                None => page(0, 100),
                Some("100") => page(100, 100),
                Some("200") => page(200, 30),
                Some(o) => panic!("asked for {o}"),
            })
        };
        assert_eq!(roles("smartrecruiters", "Acme", &get).unwrap().0.len(), 230);
        let half = |u: &str, _: Want| -> Result<String> { if u.contains("offset") { Err("offline".into()) } else { Ok(page(0, 100)) } };
        assert!(roles("smartrecruiters", "Acme", &half).is_err());
    }

    #[test]
    fn page_changes_ignore_numbers_and_repeats() {
        let old = "Careers at Example\nOpen positions\nAccountant (Kathmandu)\nUpdated 3 days ago\n12 openings";
        let new = "Careers at Example\nOpen positions\nAccountant (Kathmandu)\nData Engineer (Lalitpur)\nUpdated 5 days ago\n13 openings\nData Engineer (Lalitpur)";
        assert_eq!(added(old, new), vec!["Data Engineer (Lalitpur)".to_owned()]);
        assert!(added(old, old).is_empty());
    }

    /// Reads real public career pages and job lists, listed one per line in
    /// the file named by LIVE_URLS, and prints what a watch would find. Only
    /// plain GETs are made; nothing is saved.
    #[test]
    #[ignore = "Downloads real pages; run by hand"]
    fn live_boards() {
        let list = std::fs::read_to_string(std::env::var("LIVE_URLS").unwrap()).unwrap();
        let get = |u: &str, w: crate::fetch::Want| crate::fetch::get(u, w);
        for url in list.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with('#')) {
            match detect(url, &get) {
                Ok(d) => {
                    println!("=== {url}\n{} {} \"{}\" {} roles {}", d.method, d.board, d.name, d.count, d.note);
                    let w = Watch { name: d.name, url: url.into(), method: d.method, board: d.board, ..Default::default() };
                    match check(&w, &get) {
                        Outcome::Roles { roles } => {
                            let dated = roles.iter().filter(|r| !r.posted.is_empty()).count();
                            let placed = roles.iter().filter(|r| !r.location.is_empty()).count();
                            println!("  {} roles, {dated} dated, {placed} with a place", roles.len());
                            for r in roles.iter().take(3) {
                                println!("  - {} | {} | {} | {}", r.title, r.location, r.posted, r.url);
                            }
                        }
                        Outcome::Page { text } => println!("  page text {} lines; first: {:?}", lines(&text).len(), lines(&text).into_iter().take(4).collect::<Vec<_>>()),
                        Outcome::Failed { message } => println!("  CHECK FAILED {message}"),
                    }
                }
                Err(e) => println!("=== {url}\nERROR {e}"),
            }
        }
    }
}
