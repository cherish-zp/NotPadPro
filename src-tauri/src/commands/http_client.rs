use serde::{Deserialize, Serialize};

/// 单次 HTTP 请求的完整响应数据（含重定向后的最终 URL 与耗时统计）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HttpResponseData {
    pub status: u16,
    pub status_text: String,
    pub headers: Vec<(String, String)>,
    /// UTF-8 lossy 解码后的响应体
    pub body: String,
    /// 跟随重定向后实际命中的最终 URL
    pub final_url: String,
    pub elapsed_ms: u128,
    /// 响应体原始字节数
    pub size_bytes: usize,
}

/// 默认超时（秒）
const DEFAULT_TIMEOUT_SECS: u64 = 30;
/// 重定向跟随上限
const MAX_REDIRECTS: usize = 10;

/// 把 reqwest 错误映射为带错误种类与底层原因链的简短消息。
/// 连接拒绝 / 超时 / DNS 失败 / 非法 URL 都走这里；HTTP 4xx/5xx 不在此列（属正常响应）。
fn format_request_error(e: reqwest::Error) -> String {
    let kind = if e.is_timeout() {
        "超时(timeout)"
    } else if e.is_connect() {
        "连接失败(connect)"
    } else if e.is_decode() {
        "响应解码失败(decode)"
    } else if e.is_builder() {
        "请求构建失败(builder)"
    } else {
        "请求发送失败(request)"
    };
    let mut msg = format!("HTTP 请求失败[{kind}]: {e}");
    // 逐层附加底层原因（如 "Connection refused (os error 61)"、"relative URL without base"）
    let mut src = std::error::Error::source(&e);
    while let Some(s) = src {
        msg.push_str(&format!(" | caused by: {s}"));
        src = s.source();
    }
    msg
}

/// 构建阻塞客户端：校验 SSL（默认开启）、跟随重定向最多 10 次、无代理、可配超时。
fn build_client(
    timeout_secs: Option<u64>,
    verify_ssl: bool,
) -> Result<reqwest::blocking::Client, String> {
    let timeout = std::time::Duration::from_secs(timeout_secs.unwrap_or(DEFAULT_TIMEOUT_SECS));
    reqwest::blocking::Client::builder()
        .timeout(timeout)
        // 内网自签名/私有 CA 证书：JetBrains verifyHostCertificate:false 的等价能力
        .danger_accept_invalid_certs(!verify_ssl)
        .redirect(reqwest::redirect::Policy::limited(MAX_REDIRECTS))
        .no_proxy()
        .build()
        .map_err(|e| format!("HTTP 客户端初始化失败: {e}"))
}

/// 核心执行：同步阻塞实现（调用方需放在线程池里），与 tauri 命令解耦便于离线单测。
fn execute_request(
    method: String,
    url: String,
    headers: Vec<(String, String)>,
    body: Option<String>,
    timeout_secs: Option<u64>,
    verify_ssl: bool,
) -> Result<HttpResponseData, String> {
    let client = build_client(timeout_secs, verify_ssl)?;
    let parsed_method = reqwest::Method::from_bytes(method.as_bytes())
        .map_err(|e| format!("非法 HTTP 方法 '{method}': {e}"))?;

    let mut req = client.request(parsed_method, &url);
    for (key, value) in &headers {
        req = req.header(key, value);
    }
    if let Some(b) = &body {
        req = req.body(b.clone());
    }

    let start = std::time::Instant::now();
    let resp = req.send().map_err(format_request_error)?;
    let status = resp.status();
    let final_url = resp.url().to_string();

    let mut resp_headers = Vec::with_capacity(resp.headers().len());
    for (name, value) in resp.headers() {
        resp_headers.push((
            name.as_str().to_string(),
            String::from_utf8_lossy(value.as_bytes()).to_string(),
        ));
    }

    let body_bytes = resp.bytes().map_err(format_request_error)?;
    let elapsed_ms = start.elapsed().as_millis();

    Ok(HttpResponseData {
        status: status.as_u16(),
        status_text: status.canonical_reason().unwrap_or("").to_string(),
        headers: resp_headers,
        body: String::from_utf8_lossy(&body_bytes).to_string(),
        final_url,
        elapsed_ms,
        size_bytes: body_bytes.len(),
    })
}

/// tauri 命令：仅做 spawn_blocking 包装与参数转发（与 read_file 的 async 风格一致）。
#[tauri::command]
pub async fn http_request(
    method: String,
    url: String,
    headers: Vec<(String, String)>,
    body: Option<String>,
    timeout_secs: Option<u64>,
    verify_ssl: Option<bool>,
) -> Result<HttpResponseData, String> {
    let verify = verify_ssl.unwrap_or(true);
    tauri::async_runtime::spawn_blocking(move || {
        execute_request(method, url, headers, body, timeout_secs, verify)
    })
    .await
    .map_err(|e| format!("http_request task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::mpsc;
    use std::thread::JoinHandle;
    use std::time::Duration;

    /// GET 用例的固定响应（无 Content-Length，靠连接关闭收尾）
    const GET_RESPONSE: &[u8] =
        b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nX-Test: yes\r\n\r\n{\"ok\":true}";

    /// 在 buf 里找头部结束标记 "\r\n\r\n"，返回其结束位置
    fn find_header_end(buf: &[u8]) -> Option<usize> {
        buf.windows(4).position(|w| w == b"\r\n\r\n").map(|p| p + 4)
    }

    /// 从请求头字节里解析 Content-Length（找不到/非法按 0）
    fn parse_content_length(head: &[u8]) -> usize {
        let head = String::from_utf8_lossy(head).to_ascii_lowercase();
        for line in head.lines() {
            if let Some(value) = line.strip_prefix("content-length:") {
                if let Ok(n) = value.trim().parse::<usize>() {
                    return n;
                }
            }
        }
        0
    }

    /// 启动一次性 mock HTTP 服务（全离线）：accept 一个连接，读完整个请求
    /// （headers + 按 Content-Length 的 body），把收到的原始请求文本交给 handler，
    /// 用其返回的字节作为响应写回后关闭连接。listener / stream 随线程结束一并关闭。
    fn spawn_mock<F>(handler: F) -> (String, JoinHandle<()>)
    where
        F: FnOnce(String) -> Vec<u8> + Send + 'static,
    {
        let listener = TcpListener::bind("127.0.0.1:0").expect("mock bind 失败");
        let base = format!("http://{}", listener.local_addr().unwrap());
        let handle = std::thread::spawn(move || {
            let Ok((mut stream, _)) = listener.accept() else {
                return;
            };
            let mut buf = Vec::new();
            let mut chunk = [0u8; 2048];
            loop {
                match stream.read(&mut chunk) {
                    Ok(0) => break,
                    Ok(n) => buf.extend_from_slice(&chunk[..n]),
                    Err(_) => break,
                }
                if let Some(header_end) = find_header_end(&buf) {
                    let content_length = parse_content_length(&buf[..header_end]);
                    if buf.len() >= header_end + content_length {
                        break;
                    }
                }
            }
            let request = String::from_utf8_lossy(&buf).to_string();
            let response = handler(request);
            let _ = stream.write_all(&response);
            let _ = stream.flush();
            // stream 与 listener 在此 drop，连接关闭
        });
        (base, handle)
    }

    /// 固定 200 JSON 响应的便捷版

    /// 复刻用户场景：自签名证书（UnknownIssuer）+ verify_ssl=false 是否真的跳过校验。
    /// 依赖本机 /tmp/tlsprobe 里的 openssl s_server（8443 端口），用于手动诊断。
    #[test]
    #[ignore]
    fn selfsigned_probe_with_verify_false() {
        let data = execute_request(
            "GET".to_string(),
            "https://localhost:8443/test.json".to_string(),
            vec![],
            None,
            Some(10),
            false,
        );
        println!("verify=false result: {:?}", data);
        assert!(data.is_ok(), "verify=false 必须跳过证书校验: {:?}", data);
    }

    #[test]
    #[ignore]
    fn selfsigned_probe_with_verify_true() {
        let data = execute_request(
            "GET".to_string(),
            "https://localhost:8443/test.json".to_string(),
            vec![],
            None,
            Some(10),
            true,
        );
        println!("verify=true result: {:?}", data);
    }

    fn spawn_mock_fixed() -> (String, JoinHandle<()>) {
        spawn_mock(|_| GET_RESPONSE.to_vec())
    }

    /// 大小写不敏感地查响应头（HTTP 头名不区分大小写，hyper 会统一小写）
    fn header_value<'a>(headers: &'a [(String, String)], name: &str) -> Option<&'a str> {
        headers
            .iter()
            .find(|(k, _)| k.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.as_str())
    }

    #[test]
    fn get_returns_status_headers_body_and_meta() {
        let (base, server) = spawn_mock_fixed();
        let url = format!("{}/ping", base);
        let data = execute_request("GET".to_string(), url.clone(), vec![], None, None, true)
            .expect("GET 应返回 Ok");
        assert_eq!(data.status, 200);
        assert_eq!(data.status_text, "OK");
        assert_eq!(
            header_value(&data.headers, "Content-Type"),
            Some("application/json")
        );
        assert_eq!(header_value(&data.headers, "X-Test"), Some("yes"));
        assert_eq!(data.body, "{\"ok\":true}");
        assert_eq!(data.final_url, url);
        assert_eq!(data.size_bytes, data.body.len());
        // 超时上限 30s，正常响应应远小于该值
        assert!(data.elapsed_ms < 30_000, "不应挂满超时: {}", data.elapsed_ms);
        server.join().expect("mock 线程应正常结束");
    }

    #[test]
    fn post_sends_headers_and_body() {
        let (tx, rx) = mpsc::channel::<String>();
        let (base, server) = spawn_mock(move |req| {
            let _ = tx.send(req);
            b"HTTP/1.1 201 Created\r\nContent-Type: application/json\r\nContent-Length: 13\r\n\r\n{\"created\":1}"
                .to_vec()
        });
        let url = format!("{}/create", base);
        let data = execute_request(
            "POST".to_string(),
            url,
            vec![("X-Seed".to_string(), "1".to_string())],
            Some("{\"name\":\"seed\"}".to_string()),
            None,
            true,
        )
        .expect("POST 应返回 Ok");
        assert_eq!(data.status, 201);
        assert_eq!(data.body, "{\"created\":1}");
        let received = rx
            .recv_timeout(Duration::from_secs(2))
            .expect("mock 应收到请求");
        // HTTP 头名不区分大小写，hyper 发送时会统一小写，故按小写匹配
        let received_lower = received.to_ascii_lowercase();
        assert!(
            received_lower.contains("x-seed: 1"),
            "请求应携带 X-Seed 头: {received}"
        );
        assert!(
            received.contains("{\"name\":\"seed\"}"),
            "请求应携带 body: {received}"
        );
        server.join().expect("mock 线程应正常结束");
    }

    #[test]
    fn http_4xx_is_ok_response() {
        let (base, server) =
            spawn_mock(|_| b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n".to_vec());
        let data = execute_request(
            "GET".to_string(),
            format!("{}/missing", base),
            vec![],
            None,
            None,
            true,
        )
        .expect("4xx 属正常响应，应返回 Ok");
        assert_eq!(data.status, 404);
        assert_eq!(data.status_text, "Not Found");
        assert_eq!(data.body, "");
        assert_eq!(data.size_bytes, 0);
        server.join().expect("mock 线程应正常结束");
    }

    #[test]
    fn invalid_url_returns_err() {
        let err = execute_request(
            "GET".to_string(),
            "not-a-url".to_string(),
            vec![],
            None,
            None,
            true,
        )
        .expect_err("非法 URL 应返回 Err");
        assert!(!err.is_empty(), "错误消息不应为空: {err}");
    }

    #[test]
    fn connection_refused_returns_err() {
        // 绑定随机端口拿到端口号后立刻 drop，使该端口无人监听 → 连接拒绝
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind 失败");
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        let err = execute_request(
            "GET".to_string(),
            format!("http://127.0.0.1:{port}/refused"),
            vec![],
            None,
            None,
            true,
        )
        .expect_err("连接拒绝应返回 Err");
        assert!(
            err.contains("连接") || err.contains("refused") || err.contains("Refused"),
            "错误消息应体现连接类错误: {err}"
        );
    }

    /// verify_ssl:false（自签名场景）：请求链路正常工作
    #[test]
    fn get_with_verify_ssl_false_works() {
        let (url, handle) = spawn_mock_fixed();
        let data = execute_request(
            "GET".to_string(),
            url,
            vec![],
            None,
            None,
            false,
        )
        .expect("verify_ssl=false 请求应成功");
        assert_eq!(data.status, 200);
        let _ = handle.join();
    }
}
