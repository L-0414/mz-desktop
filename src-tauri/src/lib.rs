use serde::Deserialize;
use serde_json::Value;

const BASE_URL: &str = "http://43.143.14.78";
const GAME_TYPE: &str = "梦幻模拟战";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CardFilters {
    limit: Option<u32>,
    offset: Option<u32>,
    heroes: Option<Vec<String>>,
    server: Option<String>,
    platform: Option<String>,
    count: Option<String>,
    keyword: Option<String>,
    sort: Option<String>,
}

async fn get_json(pathname: &str, params: Vec<(&str, String)>) -> Result<Value, String> {
    let client = reqwest::Client::new();
    let url = format!("{BASE_URL}{pathname}");

    let response = client
        .get(url)
        .query(&params)
        .send()
        .await
        .map_err(|error| error.to_string())?;

    let status = response.status();
    if !status.is_success() {
        return Err(format!("HTTP {}: {}", status.as_u16(), status.canonical_reason().unwrap_or("request failed")));
    }

    response
        .json::<Value>()
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn get_cards(filters: CardFilters) -> Result<Value, String> {
    let heroes = filters.heroes.unwrap_or_default();
    let ssr = if heroes.is_empty() {
        String::new()
    } else {
        serde_json::to_string(&heroes).map_err(|error| error.to_string())?
    };

    get_json(
        "/getCardList",
        vec![
            ("limit", filters.limit.unwrap_or(20).to_string()),
            ("offset", filters.offset.unwrap_or(0).to_string()),
            ("ssr", ssr),
            ("server", filters.server.unwrap_or_default()),
            ("terrace", filters.platform.unwrap_or_default()),
            ("type", GAME_TYPE.to_string()),
            ("number", filters.count.unwrap_or_default()),
            ("bh", filters.keyword.unwrap_or_default()),
            ("sort", filters.sort.unwrap_or_default()),
            ("_", chrono_like_timestamp()),
        ],
    )
    .await
}

#[tauri::command]
async fn get_servers() -> Result<Value, String> {
    get_json(
        "/getServer",
        vec![("type", GAME_TYPE.to_string()), ("_", chrono_like_timestamp())],
    )
    .await
}

#[tauri::command]
async fn get_heroes() -> Result<Value, String> {
    get_json(
        "/getSsr",
        vec![("type", GAME_TYPE.to_string()), ("_", chrono_like_timestamp())],
    )
    .await
}

fn chrono_like_timestamp() -> String {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis().to_string())
        .unwrap_or_else(|_| "0".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![get_cards, get_servers, get_heroes])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
