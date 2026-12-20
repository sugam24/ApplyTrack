//! Provider-independent metadata gate. A transport can request only one message by ID.
use chrono::{Months, NaiveDate};
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
enum Mode {
    Strict,
    Balanced,
    Automatic,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Policy {
    mode: Mode,
    history: String,
    start: String,
    end: String,
    pub(crate) subdomains: bool,
    pub(crate) domains: Vec<String>,
    pub(crate) blocked: Vec<String>,
    protected_labels: Vec<String>,
    protected_threads: Vec<String>,
    sensitive: Vec<String>,
    pub(crate) contacts: Vec<String>,
    pub(crate) labels: Vec<String>,
    pub(crate) threads: Vec<String>,
}

impl Default for Policy {
    fn default() -> Self {
        // Reserved test identifiers make the shipped simulator reproducible.
        Self {
            mode: Mode::Balanced,
            history: "30d".into(),
            start: String::new(),
            end: String::new(),
            subdomains: true,
            domains: vec!["bank.test".into()],
            blocked: vec!["personal@example.test".into()],
            protected_labels: vec!["Private".into()],
            protected_threads: vec!["private-thread".into()],
            sensitive: vec![],
            contacts: vec!["mentor@campus.test".into()],
            labels: vec![],
            threads: vec!["approved-thread".into()],
        }
    }
}

fn domain_valid(s: &str) -> bool {
    s.len() <= 253
        && s.contains('.')
        && s.split('.').all(|p| {
            !p.is_empty()
                && p.len() <= 63
                && !p.starts_with('-')
                && !p.ends_with('-')
                && p.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
        })
}

// Inputs must be parsed mailbox addresses. Reject display names and ambiguous syntax.
fn domain(address: &str) -> Option<&str> {
    let (local, host) = address.split_once('@')?;
    if local.is_empty()
        || local.len() > 64
        || local.starts_with('.')
        || local.ends_with('.')
        || local.contains("..")
        || !local
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._%+-'".contains(&c))
        || !domain_valid(host)
    {
        return None;
    }
    Some(host)
}
fn same(values: &[String], s: &str) -> bool {
    values.iter().any(|v| v.eq_ignore_ascii_case(s))
}
pub(crate) fn matches_domain(host: &str, root: &str, subdomains: bool) -> bool {
    host.eq_ignore_ascii_case(root)
        || (subdomains
            && host
                .to_ascii_lowercase()
                .strip_suffix(&root.to_ascii_lowercase())
                .is_some_and(|p| p.ends_with('.')))
}
fn date(value: &str) -> Result<NaiveDate, &'static str> {
    NaiveDate::parse_from_str(value, "%Y-%m-%d").map_err(|_| "Use dates in YYYY-MM-DD format.")
}

impl Policy {
    pub(crate) fn range(&self, today: NaiveDate) -> Result<(NaiveDate, NaiveDate), &'static str> {
        let first = match self.history.as_str() {
            "7d" => today - chrono::Days::new(6),
            "30d" => today - chrono::Days::new(29),
            "90d" => today - chrono::Days::new(89),
            "6m" => today - Months::new(6),
            "12m" => today - Months::new(12),
            "custom" => {
                let (start, end) = (date(&self.start)?, date(&self.end)?);
                if start > end {
                    return Err("Start date must be on or before end date.");
                }
                return Ok((start, end));
            }
            _ => return Err("Select a history range."),
        };
        Ok((first, today))
    }
    pub fn validate(&self) -> Result<(), &'static str> {
        self.range(chrono::Local::now().date_naive())?;
        for list in [
            &self.domains,
            &self.blocked,
            &self.protected_labels,
            &self.protected_threads,
            &self.sensitive,
            &self.contacts,
            &self.labels,
            &self.threads,
        ] {
            if list.len() > 1000
                || list.iter().any(|v| {
                    v.trim() != v
                        || v.is_empty()
                        || v.len() > 320
                        || v.chars().any(char::is_control)
                })
            {
                return Err("Use one nonempty rule per line, up to 320 characters each.");
            }
        }
        if self.domains.iter().any(|s| !domain_valid(s)) {
            return Err("Enter domains like bank.test without URLs, wildcards or @.");
        }
        if self
            .blocked
            .iter()
            .chain(&self.contacts)
            .any(|a| domain(a).is_none())
        {
            return Err("Use plain email addresses without display names.");
        }
        Ok(())
    }
    pub fn save(&self, db: &Connection) -> crate::storage::Result<()> {
        self.validate()?;
        db.execute(
            "INSERT OR REPLACE INTO privacy_rules VALUES(1,?)",
            [serde_json::to_string(self)?],
        )?;
        Ok(())
    }
}

pub fn load(db: &Connection) -> crate::storage::Result<Policy> {
    let raw: Option<String> = db
        .query_row("SELECT policy FROM privacy_rules", [], |r| r.get(0))
        .optional()?;
    let policy: Policy = match raw {
        Some(raw) => serde_json::from_str(&raw)?,
        None => Policy::default(),
    };
    policy.validate()?;
    Ok(policy)
}

#[derive(Deserialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct Metadata {
    pub(crate) id: String,
    pub(crate) thread: String,
    pub(crate) from: String,
    pub(crate) to: Vec<String>,
    pub(crate) cc: Vec<String>,
    pub(crate) bcc: Vec<String>,
    pub(crate) labels: Vec<String>,
    pub(crate) subject: String,
    pub(crate) date: String,
    pub(crate) sent: bool,
    pub(crate) complete: bool,
}

#[derive(PartialEq, Debug, Serialize, Clone, Copy)]
pub(crate) enum Decision {
    Blocked,
    Ignored,
    Review,
    Allowed,
}
#[derive(Serialize)]
pub struct Report {
    decision: Decision,
    reason: &'static str,
    requests: usize,
}

fn words(value: &str) -> String {
    value
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}
fn sensitive(subject: &str) -> bool {
    let normalized = words(subject);
    let text = format!(" {normalized} ");
    let compact = normalized.replace(' ', "");
    [
        "otp",
        "2fa",
        "mfa",
        "pin",
        "password",
        "reset",
        "security",
        "o t p",
        "log in",
        "passwordless",
        "account recovery",
        "confirm your identity",
        "two step",
        "new device",
        "suspicious activity",
        "atm",
        "card ending",
        "direct deposit",
        "fund transfer",
        "bank",
        "banking",
        "payment",
        "transaction",
        "debit",
        "credit card",
        "balance",
        "statement of account",
        "account statement",
        "wire transfer",
        "authentication",
        "passcode",
        "login",
        "sign in",
        "verification",
        "verify your",
        "access code",
        "recovery code",
        "unusual activity",
    ]
    .iter()
    .any(|phrase| text.contains(&format!(" {phrase} ")))
        || [
            "onetime",
            "verificationcode",
            "securitycode",
            "passwordreset",
            "multifactor",
            "twofactor",
            "2step",
            "twostep",
            "signin",
            "passcode",
            "bankaccount",
            "bankstatement",
        ]
        .iter()
        .any(|term| compact.contains(term))
        || normalized.split_whitespace().any(|s| {
            s.starts_with("otp")
                || ((4..=8).contains(&s.len())
                    && s.bytes().all(|b| b.is_ascii_digit())
                    && text.contains(" code "))
        })
}

pub(crate) fn decide(p: &Policy, m: &Metadata, today: NaiveDate) -> (Decision, &'static str) {
    use Decision::*;
    let recipients: Vec<_> = m.to.iter().chain(&m.cc).chain(&m.bcc).collect();
    let Ok(received) = date(&m.date) else {
        return (Blocked, "Missing or invalid date");
    };
    if !m.complete
        || m.id.trim().is_empty()
        || m.thread.trim().is_empty()
        || m.subject.trim().is_empty()
        || recipients.is_empty()
        || m.thread.trim() != m.thread
        || m.id.trim() != m.id
        || m.labels
            .iter()
            .any(|l| l.trim().is_empty() || l.trim() != l)
        || m.subject.chars().any(char::is_control)
    {
        return (Blocked, "Missing or ambiguous metadata");
    }
    if p.protected_threads.contains(&m.thread) {
        return (Blocked, "Protected conversation");
    }
    if m.labels.iter().any(|l| same(&p.protected_labels, l)) {
        return (Blocked, "Protected label");
    }
    for a in std::iter::once(&m.from).chain(recipients.iter().copied()) {
        let Some(host) = domain(a) else {
            return (Blocked, "Missing or invalid address");
        };
        if same(&p.blocked, a) {
            return (Blocked, "Protected sender or recipient");
        }
        if p.domains
            .iter()
            .any(|root| matches_domain(host, root, p.subdomains))
        {
            return (Blocked, "Protected domain");
        }
    }
    let subject = m.subject.to_lowercase();
    let normalized = words(&subject);
    if sensitive(&subject)
        || p.sensitive.iter().any(|s| {
            subject.contains(&s.to_lowercase())
                || (!words(s).is_empty() && normalized.contains(&words(s)))
        })
    {
        return (Blocked, "Sensitive subject");
    }
    let Ok((start, end)) = p.range(today) else {
        return (Blocked, "Invalid history range");
    };
    if received < start || received > end || received > today {
        return (Ignored, "Outside history range");
    }
    if p.threads.contains(&m.thread) {
        return (Allowed, "Approved conversation");
    }
    if m.labels.iter().any(|l| same(&p.labels, l)) {
        return (Allowed, "Approved label");
    }
    let approved = if m.sent {
        recipients.iter().all(|a| same(&p.contacts, a))
    } else {
        same(&p.contacts, &m.from)
    };
    if approved {
        return (Allowed, "Approved contact");
    }
    if p.mode == Mode::Strict {
        return (Ignored, "Strict mode requires explicit approval");
    }
    let text = format!(" {normalized} ");
    let relevant = [
        "job application",
        "your application",
        "application received",
        "application status",
        "application update",
        "application confirmation",
        "interview",
        "recruitment",
        "job offer",
        "assessment invitation",
        "scholarship",
        "fellowship",
        "phd",
        "doctoral",
        "graduate admission",
        "research assistant",
        "funding opportunity",
        "letter of recommendation",
    ]
    .iter()
    .any(|q| text.contains(&format!(" {q} ")));
    if !relevant {
        return (Ignored, "No application signal");
    }
    if !m.sent
        && ["greenhouse.io", "lever.co", "ashbyhq.com", "myworkday.com"]
            .iter()
            .any(|v| matches_domain(domain(&m.from).unwrap_or_default(), v, true))
    {
        return (Allowed, "Relevant recruiting platform");
    }
    if p.mode == Mode::Automatic {
        return (Allowed, "Automatic mode and application signal");
    }
    (Review, "Unfamiliar candidate requires permission")
}

trait Transport {
    fn request_body(&mut self, id: &str);
}
#[derive(Default)]
struct Counter(usize);
impl Transport for Counter {
    fn request_body(&mut self, _: &str) {
        self.0 += 1;
    }
}

// Re-evaluate current metadata and rules immediately before a single-message request.
// A one-time permission cannot override an exclusion or an unrelated message.
fn gate(
    p: &Policy,
    m: &Metadata,
    today: NaiveDate,
    once: Option<&str>,
    transport: &mut impl Transport,
) -> (Decision, &'static str) {
    if p.validate().is_err() {
        return (Decision::Blocked, "Invalid privacy rules");
    }
    let mut outcome = decide(p, m, today);
    if outcome.0 == Decision::Review && once == Some(m.id.as_str()) {
        outcome = (Decision::Allowed, "One-time permission")
    }
    if outcome.0 == Decision::Allowed {
        transport.request_body(&m.id);
    }
    outcome
}

#[tauri::command]
pub fn simulate_privacy(
    policy: Policy,
    metadata: Metadata,
    once: bool,
) -> Result<Report, &'static str> {
    policy.validate()?;
    let mut mock = Counter::default();
    let (decision, reason) = gate(
        &policy,
        &metadata,
        chrono::Local::now().date_naive(),
        once.then_some(metadata.id.as_str()),
        &mut mock,
    );
    Ok(Report {
        decision,
        reason,
        requests: mock.0,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use Decision::*;
    fn today() -> NaiveDate {
        date("2026-12-19").unwrap()
    }
    fn sample() -> Metadata {
        Metadata {
            id: "synthetic".into(),
            thread: "approved-thread".into(),
            from: "mentor@campus.test".into(),
            to: vec!["me@example.test".into()],
            cc: vec![],
            bcc: vec![],
            labels: vec!["Jobs".into()],
            subject: "Interview invitation".into(),
            date: "2026-12-19".into(),
            sent: false,
            complete: true,
        }
    }
    fn check(p: &Policy, m: &Metadata, expected: Decision) {
        let mut mock = Counter::default();
        let result = gate(p, m, today(), None, &mut mock);
        assert_eq!(result.0, expected);
        assert_eq!(mock.0, usize::from(expected == Allowed));
    }
    #[test]
    fn exclusions_never_request_bodies_even_with_overlapping_approvals() {
        let mut p = Policy::default();
        p.labels.push("Jobs".into());
        p.threads.push("private-thread".into());
        let cases = [
            Metadata {
                from: "person@alerts.BANK.test".into(),
                ..sample()
            },
            Metadata {
                from: "contact@bank.test".into(),
                ..sample()
            },
            Metadata {
                to: vec!["personal@example.test".into()],
                ..sample()
            },
            Metadata {
                cc: vec!["PERSONAL@example.test".into()],
                ..sample()
            },
            Metadata {
                bcc: vec!["staff@bank.test".into()],
                ..sample()
            },
            Metadata {
                thread: "private-thread".into(),
                ..sample()
            },
            Metadata {
                labels: vec!["Jobs".into(), "Private".into()],
                ..sample()
            },
            Metadata {
                subject: "Interview OTP 123456".into(),
                ..sample()
            },
            Metadata {
                subject: "One-time password".into(),
                ..sample()
            },
            Metadata {
                subject: "Application update – reset your password".into(),
                ..sample()
            },
            Metadata {
                subject: "Bank statement".into(),
                ..sample()
            },
            Metadata {
                subject: "Security alert".into(),
                ..sample()
            },
            Metadata {
                complete: false,
                ..sample()
            },
            Metadata {
                thread: String::new(),
                ..sample()
            },
            Metadata {
                subject: String::new(),
                ..sample()
            },
            Metadata {
                to: vec![],
                ..sample()
            },
            Metadata {
                from: "Display <from@bank.test>".into(),
                ..sample()
            },
        ];
        let mut mock = Counter::default();
        for mode in [Mode::Strict, Mode::Balanced, Mode::Automatic] {
            p.mode = mode;
            for m in &cases {
                assert_eq!(gate(&p, m, today(), Some(&m.id), &mut mock).0, Blocked);
            }
        }
        assert_eq!(mock.0, 0);
    }
    #[test]
    fn domains_respect_label_boundaries_and_optional_subdomains() {
        let mut p = Policy::default();
        for sender in ["sender@notbank.test", "sender@bank.test.example.org"] {
            check(
                &p,
                &Metadata {
                    from: sender.into(),
                    ..sample()
                },
                Allowed,
            );
        }
        p.subdomains = false;
        check(
            &p,
            &Metadata {
                from: "a@alerts.bank.test".into(),
                ..sample()
            },
            Allowed,
        );
        check(
            &p,
            &Metadata {
                from: "a@bank.test".into(),
                ..sample()
            },
            Blocked,
        );
    }
    #[test]
    fn mode_matrix_and_outgoing_addresses() {
        let mut p = Policy::default();
        let unknown = Metadata {
            thread: "new".into(),
            from: "team@portal.test".into(),
            ..sample()
        };
        let platform = Metadata {
            from: "info@jobs.lever.co".into(),
            ..unknown.clone()
        };
        let unrelated = Metadata {
            subject: "Lunch plans".into(),
            ..platform.clone()
        };
        for (mode, a, b) in [
            (Mode::Strict, Ignored, Ignored),
            (Mode::Balanced, Review, Allowed),
            (Mode::Automatic, Allowed, Allowed),
        ] {
            p.mode = mode;
            check(&p, &unknown, a);
            check(&p, &platform, b);
            check(&p, &unrelated, Ignored);
        }
        p.mode = Mode::Strict;
        let sent = Metadata {
            sent: true,
            to: vec!["mentor@campus.test".into()],
            ..unknown
        };
        check(&p, &sent, Allowed);
        check(
            &p,
            &Metadata {
                cc: vec!["other@company.test".into()],
                ..sent
            },
            Ignored,
        );
    }
    #[test]
    fn one_time_permission_is_scoped_and_rechecked() {
        let mut p = Policy::default();
        let m = Metadata {
            thread: "new".into(),
            from: "team@portal.test".into(),
            ..sample()
        };
        let mut mock = Counter::default();
        assert_eq!(gate(&p, &m, today(), Some("other"), &mut mock).0, Review);
        assert_eq!(gate(&p, &m, today(), Some(&m.id), &mut mock).0, Allowed);
        assert_eq!(gate(&p, &m, today(), None, &mut mock).0, Review);
        p.blocked.push(m.from.clone());
        assert_eq!(gate(&p, &m, today(), Some(&m.id), &mut mock).0, Blocked);
        assert_eq!(mock.0, 1);
    }
    #[test]
    fn simulator_reports_only_the_verdict_and_count() {
        let mut metadata = sample();
        metadata.date = chrono::Local::now().date_naive().to_string();
        metadata.subject = "Password reset secret text".into();
        let report = simulate_privacy(Policy::default(), metadata, true).unwrap();
        assert_eq!(
            serde_json::to_value(report).unwrap(),
            serde_json::json!({"decision":"Blocked","reason":"Sensitive subject","requests":0})
        );
    }
    #[test]
    fn history_and_custom_phrases() {
        let mut p = Policy::default();
        p.history = "7d".into();
        check(
            &p,
            &Metadata {
                date: "2026-12-12".into(),
                ..sample()
            },
            Ignored,
        );
        check(
            &p,
            &Metadata {
                date: "2026-12-13".into(),
                ..sample()
            },
            Allowed,
        );
        p.history = "custom".into();
        p.start = "2026-12-20".into();
        p.end = "2026-12-18".into();
        assert!(p.validate().is_err());
        p.start = "2026-12-01".into();
        check(&p, &sample(), Ignored);
        p.end = "2026-12-19".into();
        p.sensitive.push("interview invitation".into());
        check(&p, &sample(), Blocked);
        p.domains.push("*.example.test".into());
        assert!(p.validate().is_err());
    }
}
