//! Approximate exchange rates for showing fees in the person's home currency.
//! Rates come from Frankfurter (api.frankfurter.dev, no key; only currency
//! codes are sent), are kept in the data folder with their date, and the last
//! saved rates are used when the computer is offline.
use crate::storage::{Result, Storage};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;

/// Nepal Rastra Bank fixes the rupee to the Indian rupee at 1 INR = 1.6 NPR.
pub const NPR_PER_INR: f64 = 1.6;

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Rates {
    /// Units of each currency for one euro.
    pub per_eur: BTreeMap<String, f64>,
    /// The day the rates are for, as published.
    pub date: String,
    /// When ApplyTrack last downloaded them (UTC, RFC 3339).
    pub fetched: String,
    /// Notes shown with converted values, such as how NPR was found.
    #[serde(default)]
    pub notes: Vec<String>,
    /// True when these are saved rates because a fresh download failed.
    #[serde(default)]
    pub stale: bool,
}

#[derive(Deserialize)]
struct Row {
    date: String,
    quote: String,
    rate: f64,
}

/// Reads a Frankfurter v2 answer (a list of {date, base, quote, rate}).
pub fn parse(body: &str, now: &str) -> Result<Rates> {
    let rows: Vec<Row> = serde_json::from_str(body)?;
    let mut per_eur = BTreeMap::from([("EUR".to_owned(), 1.0)]);
    let mut date = String::new();
    for r in rows {
        if r.quote.len() == 3 && r.quote.chars().all(|c| c.is_ascii_uppercase()) && r.rate.is_finite() && r.rate > 0.0 {
            per_eur.insert(r.quote, r.rate);
            if r.date > date {
                date = r.date;
            }
        }
    }
    if per_eur.len() < 5 || date.is_empty() {
        return Err("No usable rates".into());
    }
    let mut notes = vec![format!("Approximate rates from Frankfurter (European Central Bank and other central banks), {date}.")];
    if !per_eur.contains_key("NPR") {
        if let Some(inr) = per_eur.get("INR").copied() {
            per_eur.insert("NPR".into(), inr * NPR_PER_INR);
            notes.push("NPR worked out from INR at the fixed rate 1 INR = 1.6 NPR.".into());
        }
    }
    Ok(Rates { per_eur, date, fetched: now.to_owned(), notes, stale: false })
}

fn cache(dir: &Path) -> std::path::PathBuf {
    dir.join("exchange-rates.json")
}

pub fn load(dir: &Path) -> Option<Rates> {
    serde_json::from_str(&std::fs::read_to_string(cache(dir)).ok()?).ok()
}

pub fn save(dir: &Path, rates: &Rates) -> Result<()> {
    let mut tmp = tempfile::NamedTempFile::new_in(dir)?;
    std::io::Write::write_all(&mut tmp, serde_json::to_string_pretty(rates)?.as_bytes())?;
    tmp.persist(cache(dir))?;
    Ok(())
}

const SOURCE: &str = "https://api.frankfurter.dev/v2/rates?base=EUR";

/// Saved rates when they are less than a day old (or `refresh` is false and
/// any exist); otherwise downloads new ones, falling back to the saved copy.
pub fn current(dir: &Path, refresh: bool, download: &dyn Fn() -> Result<String>) -> std::result::Result<Rates, String> {
    let saved = load(dir);
    let now = chrono::Utc::now();
    let fresh = saved.as_ref().is_some_and(|r| {
        chrono::DateTime::parse_from_rfc3339(&r.fetched).is_ok_and(|t| now.signed_duration_since(t) < chrono::Duration::hours(20))
    });
    if fresh && !refresh {
        return Ok(saved.unwrap());
    }
    match download().and_then(|body| parse(&body, &now.to_rfc3339())) {
        Ok(rates) => {
            let _ = save(dir, &rates);
            Ok(rates)
        }
        Err(_) => match saved {
            Some(mut r) => {
                r.stale = true;
                Ok(r)
            }
            None => Err("Exchange rates could not be downloaded. Converted amounts appear once you are online.".into()),
        },
    }
}

#[tauri::command]
pub async fn exchange_rates(app: tauri::AppHandle, refresh: bool) -> std::result::Result<Rates, String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Storage>();
        let dir = {
            let guard = state.0.lock().map_err(|_| "Records are not open.")?;
            guard.as_ref().ok_or("Records are not open.")?.data.clone()
        };
        current(&dir, refresh, &|| crate::fetch::get(SOURCE, crate::fetch::Want::Json))
    })
    .await
    .map_err(|_| "Interrupted".to_string())?
}

#[cfg(test)]
pub const FIXTURE: &str = r#"[{"date":"2026-12-21","base":"EUR","quote":"USD","rate":1.07},{"date":"2026-12-21","base":"EUR","quote":"INR","rate":98.7},{"date":"2026-12-21","base":"EUR","quote":"GBP","rate":0.84},{"date":"2026-12-20","base":"EUR","quote":"ADA","rate":1.5},{"date":"2026-12-21","base":"EUR","quote":"CAD","rate":1.55},{"date":"2026-12-21","base":"EUR","quote":"NPR","rate":158.1}]"#;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rates_are_cached_used_offline_and_npr_found() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let r = current(dir.path(), false, &|| Ok(FIXTURE.into()))?;
        assert_eq!(r.per_eur["NPR"], 158.1);
        assert_eq!(r.date, "2026-12-21");
        assert!(!r.stale);
        // Offline: the saved copy is used and marked as old.
        let again = current(dir.path(), true, &|| Err("offline".into()))?;
        assert!(again.stale);
        assert_eq!(again.per_eur["USD"], 1.07);
        // Without NPR in the answer it is worked out from the INR peg.
        let no_npr = parse(&FIXTURE.replace("\"NPR\"", "\"XXX\""), "now")?;
        assert!((no_npr.per_eur["NPR"] - 98.7 * 1.6).abs() < 1e-9);
        assert!(no_npr.notes.iter().any(|n| n.contains("1.6")));
        let empty = tempfile::tempdir()?;
        assert!(current(empty.path(), false, &|| Err("offline".into())).is_err());
        Ok(())
    }
}
