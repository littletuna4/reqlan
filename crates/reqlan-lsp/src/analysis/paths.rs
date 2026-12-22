//! Authored path location and neighbor file queries.
//! rq:["../../../../reqlan rq/extension/language/support/open-file-sequencing.rq".outbound_one_hop]

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use reqlan_index::{
    absolute_rq_path, local_name_binding, locate_authored_rq_path, LocalNameBinding,
};
use reqlan_parse::{
    import_path_candidates, parse_file_reference_string, resolve_rq_path, unquote_path, Import,
    ImportRootMapping, ReferenceTarget,
};

use super::model::DocModel;
use super::refs::walk_refs;

impl DocModel {
    pub(super) fn locate(&self, authored: &str) -> Option<PathBuf> {
        if authored.contains("://") {
            return None;
        }
        if let Some(found) = self.located.borrow().get(authored) {
            return found.clone();
        }
        let found = self.locate_on_disk(authored);
        self.located.borrow_mut().insert(authored.to_string(), found.clone());
        found
    }

    fn locate_on_disk(&self, authored: &str) -> Option<PathBuf> {
        let from = self
            .file_path
            .as_ref()
            .map(|path| path.to_string_lossy().to_string())
            .unwrap_or_default();
        if let Some(workspace) = self.workspace.as_deref() {
            // Same definition as `reqlan check` (workspace join after resolve_rq_path).
            return locate_authored_rq_path(workspace, &from, authored, &self.roots);
        }
        // Absolute resolve_rq_path results (document-relative from an absolute from_file).
        existing_path_candidates(authored, &from, &self.roots)
    }

    /// Absolute file a missing authored reference names, with the same implicit `.rq`
    /// as [Self::locate]. `None` for URLs and folder paths.
    /// rq:["../../../../reqlan rq/extension/language/support/features-imports.rq".file_ref_missing_quick_fix]
    pub(crate) fn creatable_path(&self, authored: &str) -> Option<PathBuf> {
        let file = parse_file_reference_string(&unquote_path(authored)).file_path;
        if file.contains("://") || file.ends_with('/') {
            return None;
        }
        let from = self.file_path.as_ref()?.to_string_lossy().to_string();
        let candidate = import_path_candidates(&file).into_iter().next()?;
        let resolved = resolve_rq_path(&candidate, &from, &self.roots);
        let path = match self.workspace.as_deref() {
            Some(workspace) => absolute_rq_path(workspace, &resolved),
            None => PathBuf::from(resolved),
        };
        path.is_absolute().then_some(path)
    }

    /// Import targets and import-bound local names for the open-file hot path.
    pub fn import_neighbor_queries(&self) -> Vec<(String, String)> {
        let mut pairs = Vec::new();
        for import in &self.model.imports {
            match import {
                Import::From(from) => {
                    for spec in &from.specifiers {
                        pairs.push((from.path.clone(), spec.idea.clone()));
                    }
                }
                Import::Qualified(qualified) => {
                    pairs.push((qualified.path.clone(), qualified.idea.clone()));
                }
                Import::Namespace(_) | Import::InvalidFrom(_) => {}
            }
        }
        walk_refs(&self.model, &mut |target, _| match target {
            ReferenceTarget::Qualified { path: None, qualifier: Some(qualifier), idea, .. } => {
                if let Some(LocalNameBinding::Namespace { path }) =
                    local_name_binding(&self.model.imports, qualifier)
                {
                    pairs.push((path, idea.clone()));
                }
            }
            ReferenceTarget::Local { idea, .. } => {
                if let Some(LocalNameBinding::Imported { path, idea: imported }) =
                    local_name_binding(&self.model.imports, idea)
                {
                    pairs.push((path, imported));
                }
            }
            _ => {}
        });
        pairs
    }

    /// Path-qualified body references confirmed after the hot path.
    pub fn qualified_neighbor_queries(&self) -> Vec<(String, String)> {
        let mut pairs = Vec::new();
        walk_refs(&self.model, &mut |target, _| {
            if let ReferenceTarget::Qualified { path: Some(path), idea, .. } = target {
                pairs.push((path.clone(), idea.clone()));
            }
        });
        pairs
    }

    /// True when a diagnostic of this buffer can read `path`. Does not read the disk.
    /// rq:["../../../../reqlan rq/extension/language/support/open-file-sequencing.rq".dependent_republish]
    pub fn reads(&self, path: &Path) -> bool {
        let Some(from) = self.file_path.as_deref() else {
            return false;
        };
        let mut authored: BTreeSet<String> =
            self.model.imports.iter().filter_map(Import::path).map(str::to_string).collect();
        walk_refs(&self.model, &mut |target, _| match target {
            ReferenceTarget::Qualified { path: Some(path), .. } => {
                authored.insert(unquote_path(path));
            }
            ReferenceTarget::File { file, .. } | ReferenceTarget::FileSymbol { file, .. } => {
                authored.insert(unquote_path(file));
            }
            _ => {}
        });
        authored.iter().any(|authored| {
            neighbor_candidates(from, authored, &self.roots, self.workspace.as_deref())
                .iter()
                .any(|candidate| candidate == path)
        })
    }

    /// The next [Self::locate] reads the disk again.
    pub fn forget_located(&self) {
        self.located.borrow_mut().clear();
    }
}

fn existing_path(path: &str) -> Option<PathBuf> {
    let unquoted = unquote_path(path);
    if unquoted.contains("://") {
        return None;
    }
    for candidate in import_path_candidates(&unquoted) {
        let path = PathBuf::from(&candidate);
        if path.is_file() || path.is_dir() {
            return Some(path);
        }
    }
    None
}

fn existing_path_candidates(
    authored: &str,
    from_file: &str,
    roots: &[ImportRootMapping],
) -> Option<PathBuf> {
    let unquoted = unquote_path(authored);
    if unquoted.contains("://") {
        return None;
    }
    for candidate in import_path_candidates(&unquoted) {
        let resolved = reqlan_parse::resolve_rq_path(&candidate, from_file, roots);
        if let Some(path) = existing_path(&resolved) {
            return Some(path);
        }
    }
    None
}

pub fn resolve_neighbor_file(
    from_file: &Path,
    authored: &str,
    roots: &[ImportRootMapping],
    workspace: Option<&Path>,
) -> Option<PathBuf> {
    neighbor_candidates(from_file, authored, roots, workspace)
        .into_iter()
        .find(|path| path.is_file() || path.is_dir())
}

/// Each path that `authored` can name, in lookup order. Does not read the disk.
fn neighbor_candidates(
    from_file: &Path,
    authored: &str,
    roots: &[ImportRootMapping],
    workspace: Option<&Path>,
) -> Vec<PathBuf> {
    let unquoted = unquote_path(authored);
    if unquoted.contains("://") {
        return Vec::new();
    }
    let from = from_file.display().to_string();
    let mut candidates: Vec<PathBuf> = import_path_candidates(&unquoted)
        .iter()
        .map(|candidate| {
            let resolved = resolve_rq_path(candidate, &from, roots);
            match workspace {
                Some(root) => absolute_rq_path(root, &resolved),
                None => PathBuf::from(resolved),
            }
        })
        .collect();
    if let Some(parent) = from_file.parent() {
        candidates.extend(
            import_path_candidates(authored.trim_matches('"'))
                .iter()
                .map(|candidate| parent.join(candidate)),
        );
    }
    candidates
}
