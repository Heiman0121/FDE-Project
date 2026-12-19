//! One durable transition per invocation. The caller commits the simulated
//! provider's ledger and the workflow checkpoint under the same run lock.
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, io};
#[derive(Deserialize, Serialize, Clone, PartialEq)]
struct Checkout {
    id: String,
    student: String,
    course: String,
    intake: String,
    cents: i64,
    currency: String,
}
#[derive(Deserialize, Serialize, Clone, PartialEq)]
struct Payment {
    id: String,
    student: String,
    checkout: String,
    cents: i64,
    currency: String,
    status: String,
}
#[derive(Deserialize, Serialize, Clone, PartialEq)]
struct Order {
    id: String,
    checkout: String,
    state: String,
    payment: Option<String>,
}
#[derive(Deserialize, Serialize, Clone, PartialEq)]
struct Records {
    checkout: Checkout,
    payment: Option<Payment>,
    order: Option<Order>,
    eligible: bool,
    enrolled: bool,
    access: bool,
    matches: i64,
}
#[derive(Deserialize, Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
enum Action {
    Rebuild,
    Link,
    Enrol,
    Verify,
}
use Action::*;
#[derive(Deserialize, Serialize)]
struct Job {
    id: String,
    version: String,
    actions: Vec<Action>,
    index: usize,
    attempt: u8,
    waiting: bool,
    ledger: BTreeMap<String, Action>,
    note: String,
    status: String,
    expected: Records,
}
#[derive(Deserialize, Serialize)]
struct Input {
    records: Records,
    job: Job,
    fault: String,
    version: String,
}
impl Records {
    fn required(&self) -> Option<&'static [Action]> {
        let p = self.payment.as_ref()?;
        let c = &self.checkout;
        if p.status != "confirmed"
            || p.student != c.student
            || p.checkout != c.id
            || p.cents != c.cents
            || p.currency != c.currency
            || self.matches != 1
            || !self.eligible
            || self.access != self.enrolled
        {
            return None;
        }
        match &self.order {
            None if !self.enrolled => Some(&[Rebuild, Link, Enrol, Verify]),
            Some(o)
                if o.checkout == c.id
                    && o.state == "pending"
                    && o.payment.is_none()
                    && !self.enrolled =>
            {
                Some(&[Link, Enrol, Verify])
            }
            Some(o)
                if o.checkout == c.id && o.state == "paid" && o.payment.as_ref() == Some(&p.id) =>
            {
                Some(if self.access {
                    &[Verify]
                } else {
                    &[Enrol, Verify]
                })
            }
            _ => None,
        }
    }
}
impl Job {
    fn stop(&mut self, reason: &str) {
        self.status = "blocked".into();
        self.note = reason.into()
    }
    fn next(&mut self, note: &str) {
        self.index += 1;
        self.attempt = 0;
        self.note = note.into()
    }
    fn pause(&mut self) {
        self.waiting = true;
        self.note = "Awaiting confirmation".into()
    }
}
fn transition(i: &mut Input) {
    let r = &mut i.records;
    let j = &mut i.job;
    if j.status != "running" || i.version.is_empty() || i.version != j.version || j.expected != *r {
        return j.stop("Approval or evidence changed");
    }
    let Some(required) = r.required() else {
        return j.stop("Approval or evidence changed");
    };
    let key = format!("{}-{}", j.id, j.index);
    let Some(&action) = j.actions.get(j.index) else {
        return j.stop("Invalid step");
    };
    if j.waiting {
        if i.fault == "unknown" {
            return j.stop("Provider outcome uncertain");
        }
        j.waiting = false;
        if action == Enrol && j.ledger.get(&key) == Some(&action) && r.enrolled {
            return j.next("Existing enrolment confirmed after timeout");
        }
        if j.attempt >= 3 {
            return j.stop("Retry limit reached");
        }
    }
    if j.actions[j.index..] != *required || j.ledger.contains_key(&key) {
        return j.stop("Unexpected workflow state");
    }
    j.attempt += 1;
    match action {
        Verify => {
            j.status = "done".into();
            return j.next("Course access verified");
        }
        Rebuild => {
            r.order = Some(Order {
                id: format!(
                    "ORD-{}",
                    r.checkout
                        .id
                        .chars()
                        .take(6)
                        .collect::<String>()
                        .to_uppercase()
                ),
                state: "pending".into(),
                payment: None,
                checkout: r.checkout.id.clone(),
            })
        }
        Link => {
            let Some(o) = r.order.as_mut() else {
                return j.stop("Missing order");
            };
            o.state = "paid".into();
            o.payment = r.payment.as_ref().map(|p| p.id.clone())
        }
        Enrol => {
            if matches!(i.fault.as_str(), "down" | "unknown")
                || (i.fault == "transient" && j.attempt == 1)
            {
                return j.pause();
            }
            r.enrolled = true;
            r.access = true
        }
    }
    j.ledger.insert(key, action);
    j.expected = r.clone();
    if action == Enrol && i.fault == "lost" {
        return j.pause();
    }
    j.next(&format!(
        "{} confirmed",
        format!("{action:?}").to_lowercase()
    ))
}
fn main() -> Result<(), serde_json::Error> {
    let mut input: Input = serde_json::from_reader(io::stdin().lock())?;
    transition(&mut input);
    serde_json::to_writer(io::stdout().lock(), &input)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_unknown_actions() {
        assert!(serde_json::from_str::<Action>(r#""charge""#).is_err());
    }
}
