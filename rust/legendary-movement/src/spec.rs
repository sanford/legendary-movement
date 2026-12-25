/// How far to trust a default value.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Source {
    /// Verified against Titanfall 2 settings.
    Game,
    /// Community reconstruction or in-game measurement.
    Recon,
    /// Nothing published was found. Tune by feel.
    Guess,
}

/// Describes one field of [`Params`](crate::Params).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spec {
    /// Name in `params.json`, as used by [`Params::get`](crate::Params::get).
    pub name: &'static str,
    /// Heading to list it under.
    pub group: &'static str,
    /// Name to show people.
    pub label: &'static str,
    /// Default value.
    pub default: f64,
    /// Smallest sensible value.
    pub min: f64,
    /// Largest sensible value.
    pub max: f64,
    /// Sensible slider step. A 0 to 1 range with step 1 is an on/off switch.
    pub step: f64,
    /// Where the default came from.
    pub source: Source,
    /// Anything worth knowing. May be empty.
    pub note: &'static str,
}
