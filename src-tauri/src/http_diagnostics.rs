use std::{env, error::Error, fmt::Write, io};

pub(crate) fn describe_request_error(error: reqwest::Error) -> String {
    let origin = error.url().map(|url| url.origin().ascii_serialization());
    let error = error.without_url();
    let mut details = match error.status() {
        Some(status) => format!("HTTP status {}", status.as_u16()),
        None => error.to_string(),
    };

    let mut source = error.source();
    while let Some(cause) = source {
        source = cause.source();
        #[cfg(target_os = "macos")]
        if let Some(tls) = cause.downcast_ref::<native_tls::Error>() {
            // On macOS the TLS error's Debug includes the OSStatus code.
            let _ = write!(details, ": nativeTlsError={tls:?}");
            continue;
        }
        if let Some(json) = cause.downcast_ref::<serde_json::Error>() {
            let _ = write!(details, ": {}", describe_json_error(json));
        } else if let Some(io) = cause.downcast_ref::<io::Error>() {
            let _ = write!(
                details,
                ": {io} (ioKind={:?}, osCode={:?})",
                io.kind(),
                io.raw_os_error()
            );
        } else if !cause.is::<reqwest::Error>() {
            let _ = write!(details, ": {cause}");
        }
    }

    let _ = write!(
        details,
        " (origin={}, timeout={}, dns={}, connect={}, redirect={}, request={}, builder={}, body={}, decode={})",
        origin.as_deref().unwrap_or("unknown"),
        error.is_timeout(),
        error.is_dns(),
        error.is_connect(),
        error.is_redirect(),
        error.is_request(),
        error.is_builder(),
        error.is_body(),
        error.is_decode(),
    );
    if error.is_connect() {
        let proxy_env = [
            "HTTPS_PROXY",
            "https_proxy",
            "HTTP_PROXY",
            "http_proxy",
            "ALL_PROXY",
            "all_proxy",
        ];
        let no_proxy_env = ["NO_PROXY", "no_proxy"];
        let configured = |name| env::var_os(name).is_some_and(|value| !value.is_empty());
        let _ = write!(
            details,
            " (proxyEnvConfigured={}, noProxyEnvConfigured={})",
            proxy_env.into_iter().any(configured),
            no_proxy_env.into_iter().any(configured),
        );
    }
    details
}

pub(crate) fn describe_json_error(error: &serde_json::Error) -> String {
    // Serde's display message can include values from the response body.
    format!(
        "JSON {:?} error at line {}, column {}",
        error.classify(),
        error.line(),
        error.column()
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{io::Write, net::TcpListener, thread, time::Duration};

    #[test]
    fn reports_json_error_position_without_response_values() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let server = thread::spawn(move || {
            use std::io::Read;
            let (mut stream, _) = listener.accept().unwrap();
            stream.read(&mut [0; 4096]).unwrap();
            let body = r#"["private-response-value"]"#;
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
        });

        let response = reqwest::blocking::Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(2))
            .build()
            .unwrap()
            .get(url)
            .send()
            .unwrap();
        let details = describe_request_error(response.json::<Vec<i64>>().unwrap_err());
        server.join().unwrap();

        assert!(details.contains("decode=true"), "{details}");
        assert!(
            details.contains("JSON Data error at line 1, column"),
            "{details}"
        );
        assert!(!details.contains("private-response-value"));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn reports_tls_os_status_without_url_credentials_or_query() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server = thread::spawn(move || {
            use std::io::Read;
            let (mut stream, _) = listener.accept().unwrap();
            stream.read_exact(&mut [0; 5]).unwrap();
            stream.shutdown(std::net::Shutdown::Both).unwrap();
        });

        let error = reqwest::blocking::Client::builder()
            .tls_backend_native()
            .no_proxy()
            .timeout(Duration::from_secs(2))
            .build()
            .unwrap()
            .get(format!(
                "https://private-user:private-password@{address}/private-path?token=private-token"
            ))
            .send()
            .unwrap_err();
        server.join().unwrap();
        let details = describe_request_error(error);

        assert!(
            details.contains("nativeTlsError=Error { code:"),
            "{details}"
        );
        assert!(details.contains("connect=true"), "{details}");
        assert!(
            details.contains(&format!("origin=https://{address}")),
            "{details}"
        );
        assert!(!details.contains("private-"));
    }
}
