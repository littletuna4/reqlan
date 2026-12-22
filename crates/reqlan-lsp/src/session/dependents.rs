//! Open buffers whose diagnostics read a different file, and watched-file events.
//! rq:["../../../../reqlan rq/extension/language/support/open-file-sequencing.rq".dependent_republish]
//! rq:["../../../../reqlan rq/extension/language/support/initialisation-and-sequencing.rq".lsp_file_watch]

use std::ffi::OsStr;
use std::path::{Component, Path};

use super::records::Session;
use super::state::{is_rq_uri, uri_to_path};

const NOISY_SEGMENTS: [&str; 5] = ["node_modules", ".git", ".reqlan", "out", "dist"];

impl Session {
    /// Open buffers to check again after `uri` changed. Each one forgets its located paths.
    pub fn dependents_of_uri(&self, uri: &str) -> Vec<String> {
        if !is_rq_uri(uri) {
            return Vec::new();
        }
        let Some(path) = uri_to_path(uri) else {
            return Vec::new();
        };
        let mut uris = Vec::new();
        for (dependent, doc) in &self.documents {
            if doc.path.as_deref() != Some(path.as_path()) && doc.model.reads(&path) {
                doc.model.forget_located();
                uris.push(dependent.clone());
            }
        }
        for (dependent, doc) in &self.comments {
            if self.comment_reads(&doc.text, &doc.path, &path) {
                uris.push(dependent.clone());
            }
        }
        uris.sort();
        uris
    }

    /// A watched-file event. Returns the open buffers to check again.
    pub fn watched_file_changed(&mut self, uri: &str) -> Vec<String> {
        let Some(path) = uri_to_path(uri) else {
            return Vec::new();
        };
        if is_config(&path) {
            return self.reload_import_roots();
        }
        if !is_rq_uri(uri) || is_noisy(&path) {
            return Vec::new();
        }
        self.neighbors.retain(|entry| entry.path != path);
        if self.open_doc_at(&path).is_some() {
            return Vec::new();
        }
        self.dependents_of_uri(uri)
    }

    fn reload_import_roots(&mut self) -> Vec<String> {
        let mut uris: Vec<String> = self.documents.keys().cloned().collect();
        for uri in &uris {
            if let Some(doc) = self.documents.remove(uri) {
                self.open(uri, doc.model.text);
            }
        }
        uris.extend(self.comments.keys().cloned());
        uris.sort();
        uris
    }
}

fn is_config(path: &Path) -> bool {
    path.file_name() == Some(OsStr::new("config.json"))
        && path.parent().and_then(Path::file_name) == Some(OsStr::new(".reqlan"))
}

fn is_noisy(path: &Path) -> bool {
    path.components().any(|component| match component {
        Component::Normal(segment) => {
            let segment = segment.to_string_lossy().to_ascii_lowercase();
            NOISY_SEGMENTS.contains(&segment.as_str())
        }
        _ => false,
    })
}
