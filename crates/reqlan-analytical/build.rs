//! Regenerate `src/proto.rs` from `proto/serve_api.proto` when `protoc` is
//! available (in PATH or via the `PROTOC` env var). When it is not, the
//! checked-in `src/proto.rs` is used instead.

use std::path::PathBuf;
use std::process::Command;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    println!("cargo:rerun-if-changed=proto/serve_api.proto");
    println!("cargo:rerun-if-env-changed=PROTOC");

    let protoc_known =
        std::env::var("PROTOC").is_ok() || Command::new("protoc").arg("--version").output().is_ok();
    if !protoc_known {
        if PathBuf::from("src/proto.rs").exists() {
            println!("cargo:warning=protoc not found; using checked-in src/proto.rs");
            return Ok(());
        }
        return Err("protoc not found and src/proto.rs is missing".into());
    }

    let out_dir = PathBuf::from(std::env::var("OUT_DIR")?);
    let mut config = prost_build::Config::new();
    // Messages cross the FFI/napi boundary as JSON via serde.
    config.type_attribute(".", "#[derive(serde::Serialize, serde::Deserialize)]");
    config.out_dir(&out_dir);
    config.compile_protos(&["proto/serve_api.proto"], &["proto"])?;

    let generated = out_dir.join("serve.rs");
    let dest = PathBuf::from("src/proto.rs");
    std::fs::copy(&generated, &dest)?;
    println!("cargo:warning=Regenerated src/proto.rs from proto/serve_api.proto");
    Ok(())
}
