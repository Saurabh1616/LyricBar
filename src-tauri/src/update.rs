//! Checks GitHub Releases for a newer LyricBar version. Sends nothing about
//! the user or their listening history.

use serde::Serialize;

const RELEASES_LATEST: &str = "https://github.com/Saurabh1616/LyricBar/releases/latest";
const CURRENT: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current: String,
    pub latest: Option<String>,
    pub url: String,
}

fn parse_version(version: &str) -> Option<[u32; 3]> {
    let parts: Option<Vec<u32>> = version
        .trim_start_matches('v')
        .split('.')
        .map(|n| n.parse().ok().filter(|_| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())))
        .collect();
    parts?.try_into().ok()
}

pub fn is_newer(latest: &str, current: &str) -> bool {
    match (parse_version(latest), parse_version(current)) {
        (Some(l), Some(c)) => l > c,
        _ => false,
    }
}

pub async fn check() -> Result<UpdateInfo, String> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .user_agent(concat!("LyricBar/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client.get(RELEASES_LATEST).send().await.map_err(|e| e.to_string())?;
    let location = resp
        .headers()
        .get("location")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    let tag = location.rsplit_once("/releases/tag/").map(|(_, t)| t.trim_start_matches('v').to_string());
    let latest = tag.filter(|t| is_newer(t, CURRENT));
    Ok(UpdateInfo {
        current: CURRENT.to_string(),
        latest,
        url: RELEASES_LATEST.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver() {
        assert!(is_newer("2.1.0", "2.0.0"));
        assert!(is_newer("v2.0.1", "2.0.0"));
        assert!(!is_newer("2.0.0", "2.0.0"));
        assert!(!is_newer("1.9.9", "2.0.0"));
    }
}
