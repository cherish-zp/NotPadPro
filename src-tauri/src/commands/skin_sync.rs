//! 继承圣手捕影皮肤 — 读取捕影（com.zp.shengshoubuying）UserDefaults 的当前皮肤选择。
//!
//! 捕影是 macOS 原生 Swift 应用（非沙盒），皮肤选择存在
//! `~/Library/Preferences/com.zp.shengshoubuying.plist` 的 `skinPreference` 键里，
//! 值为 JSON 编码的 Data（Swift Codable）：
//! `{"selection":"aurora","randomPool":["calm","aurora",...]}`。
//! 键不存在 / 文件不存在 / JSON 损坏一律视为「未安装或未设置」→ `None`，
//! 由前端静默回落默认皮肤；继承链路绝不能让编辑器报错。

use std::path::Path;

/// 从 plist 文件读取 skinPreference 的 selection 字符串。
/// 纯函数（不依赖 HOME / 全局状态），任何一步失败都返回 None：
/// 文件不存在、plist 解析失败、键缺失、值不是 Data、JSON 损坏、selection 不是字符串。
fn read_selection_from_plist(path: &Path) -> Option<String> {
    let file = std::fs::File::open(path).ok()?;
    // from_reader 自动识别二进制 / XML plist；UserDefaults 实际是二进制格式
    let value = plist::Value::from_reader(file).ok()?;
    let dict = value.as_dictionary()?;
    let json_bytes = dict.get("skinPreference")?.as_data()?;
    let json: serde_json::Value = serde_json::from_slice(json_bytes).ok()?;
    json.get("selection")?.as_str().map(str::to_string)
}

/// 读取圣手捕影当前的皮肤选择（前端据此实现 backdropSkin 的 inherit 分支）。
///
/// 业务上的「未安装 / 未设置 / 解析失败」统一返回 `Ok(None)`；
/// `Err` 仅表示线程调度本身失败，前端拿到后同样按未继承处理。
/// selection 原样透传（含 "random"），白名单校验由前端完成。
#[tauri::command]
pub async fn read_buying_skin_preference() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        // 捕影非沙盒，UserDefaults 在用户偏好目录；HOME 在进程生命周期内不变
        let path: Option<std::path::PathBuf> = std::env::var("HOME")
            .ok()
            .map(|home| {
                std::path::PathBuf::from(home).join("Library/Preferences/com.zp.shengshoubuying.plist")
            });
        path.and_then(|path| read_selection_from_plist(&path))
    })
    .await
    .map_err(|e| format!("read_buying_skin_preference failed: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    /// 在系统临时目录下建独立子目录，写一个含 skinPreference(Data) 的
    /// 二进制 plist，返回其路径（模拟捕影的真实 UserDefaults 文件）。
    fn write_buying_plist(tag: &str, skin_preference_json: &[u8]) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "novaedit_skin_sync_{}_{}_{}",
            tag,
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .expect("system clock before unix epoch")
                .as_nanos()
        ));
        fs::create_dir_all(&dir).expect("create temp dir");
        let mut dict = plist::Dictionary::new();
        dict.insert(
            "skinPreference".to_string(),
            plist::Value::Data(skin_preference_json.to_vec()),
        );
        let path = dir.join("com.zp.shengshoubuying.plist");
        plist::Value::Dictionary(dict)
            .to_file_binary(&path)
            .expect("write test plist");
        path
    }

    #[test]
    fn reads_normal_selection_from_swift_codable_shape() {
        // 模拟真实 Codable 输出：selection + randomPool 都在
        let json = br#"{"selection":"aurora","randomPool":["calm","aurora","prismaticFlow"]}"#;
        let path = write_buying_plist("aurora", json);
        assert_eq!(read_selection_from_plist(&path), Some("aurora".to_string()));
        let _ = fs::remove_dir_all(path.parent().expect("temp dir"));
    }

    #[test]
    fn passes_random_selection_through_verbatim() {
        let json = br#"{"selection":"random","randomPool":["wave","grid"]}"#;
        let path = write_buying_plist("random", json);
        assert_eq!(
            read_selection_from_plist(&path),
            Some("random".to_string())
        );
        let _ = fs::remove_dir_all(path.parent().expect("temp dir"));
    }

    #[test]
    fn missing_file_returns_none() {
        // 捕影未安装 → plist 不存在 → None（不是 Err）
        let path = std::env::temp_dir().join(format!(
            "novaedit_skin_sync_missing_{}_com.zp.shengshoubuying.plist",
            std::process::id()
        ));
        assert_eq!(read_selection_from_plist(&path), None);
    }
}
