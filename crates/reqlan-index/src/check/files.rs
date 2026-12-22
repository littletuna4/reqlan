//! Missing file and file anchor rows, read from the parse of each in-scope `.rq` file.
//! rq:["../../../../reqlan rq/core_analysis/check.rq".check_file_anchor]
//! rq:["../../../../reqlan rq/core_analysis/check_oom.rq".check_single_source_parse]
//! rq:["../../../../reqlan rq/language/syntax.rq".reference_file]
//! rq:["../../../../reqlan rq/language/syntax.rq".reference_file_anchor]
//! rq:["../../../../reqlan rq/reference_types.rq".file_reference]

use super::{to_zero_based_line, BrokenReference, RqSource, FILE_ANCHOR_KIND};
use crate::extract::{file_reference_sites, FileReferenceSite};
use crate::ids::idea_id;
use crate::path_resolve::{locate_file_reference, FileReferenceTarget};
use crate::types::EdgeKind;
use reqlan_parse::{find_anchor, find_anchor_outside, unquote_path};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// Visits one source at a time. [`FileReferencePass::finish`] reads each anchor target file once.
#[derive(Default)]
pub(super) struct FileReferencePass {
    anchors_by_target: HashMap<PathBuf, Vec<(String, BrokenReference)>>,
}

impl FileReferencePass {
    pub(super) fn visit(
        &mut self,
        workspace_root: &Path,
        source: &RqSource<'_>,
        broken: &mut Vec<BrokenReference>,
    ) {
        let file_uri = source.file_uri;
        for site in
            file_reference_sites(file_uri, &source.text, &source.parsed, &source.import_roots)
        {
            let Some(target) = site.edge.target_file.as_deref() else {
                continue;
            };
            let row = file_row(file_uri, &site, target);
            let (path, anchor) =
                match locate_file_reference(workspace_root, file_uri, target, &source.import_roots)
                {
                    FileReferenceTarget::Located { path, anchor: Some(anchor) } => (path, anchor),
                    FileReferenceTarget::Missing => {
                        broken.push(row);
                        continue;
                    }
                    FileReferenceTarget::Remote | FileReferenceTarget::Located { .. } => continue,
                };
            if path == source.path {
                let count = match site.edge.source_offset_start.zip(site.edge.source_offset_end) {
                    Some((start, end)) => {
                        find_anchor_outside(&source.text, &anchor, start as usize..end as usize)
                            .count()
                    }
                    None => find_anchor(&source.text, &anchor).count(),
                };
                push_anchor_row(broken, row, count);
            } else {
                self.anchors_by_target.entry(path).or_default().push((anchor, row));
            }
        }
    }

    pub(super) fn finish(self, broken: &mut Vec<BrokenReference>) {
        for (path, anchors) in self.anchors_by_target {
            let Ok(text) = std::fs::read_to_string(&path) else {
                continue;
            };
            for (anchor, row) in anchors {
                push_anchor_row(broken, row, find_anchor(&text, &anchor).count());
            }
        }
    }
}

fn file_row(file_uri: &str, site: &FileReferenceSite, target: &str) -> BrokenReference {
    BrokenReference {
        file_uri: file_uri.to_string(),
        source_id: site.owner.as_deref().map(|name| idea_id(file_uri, name)),
        source_name: site.owner.clone(),
        kind: EdgeKind::FileReference.as_str().to_string(),
        label: unquote_path(target),
        source_line: to_zero_based_line(EdgeKind::FileReference, site.edge.source_line),
        snippet: site.edge.snippet.clone(),
        severity: "error".to_string(),
        match_count: None,
    }
}

fn push_anchor_row(broken: &mut Vec<BrokenReference>, row: BrokenReference, count: usize) {
    if count == 1 {
        return;
    }
    broken.push(BrokenReference {
        kind: FILE_ANCHOR_KIND.to_string(),
        match_count: Some(count as u32),
        ..row
    });
}
