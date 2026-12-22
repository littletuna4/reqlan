//! File reference anchors (`["file.ts:anchor"]`): the anchor span in the buffer and its target occurrence.
//! rq:["../../../../reqlan rq/language/syntax.rq".reference_file_anchor]
//! rq:["../../../../reqlan rq/extension/language/syntax/features-syntax.rq".file_references]
//! rq:["../../../../reqlan rq/extension/language/support/language-server-errors.rq".file_reference_errors]

use std::path::PathBuf;

use lsp_types::Range;
use reqlan_parse::{
    find_anchor, find_anchor_outside, parse_file_reference_string, unquote_path, AnchorMatch, Span,
};

use crate::utf16::LineMap;

use super::model::DocModel;

/// The anchor occurrences in the located target file.
#[derive(Debug, Clone)]
pub(super) struct AnchorTarget {
    pub(super) file: PathBuf,
    pub(super) matches: AnchorMatch,
    /// Range of the only occurrence.
    pub(super) range: Option<Range>,
}

impl AnchorTarget {
    fn new(file: PathBuf, text: &str, lines: &LineMap, matches: AnchorMatch, len: usize) -> Self {
        let range = match matches {
            AnchorMatch::Unique(at) => Some(lines.range(text, at, at + len)),
            AnchorMatch::Missing | AnchorMatch::Ambiguous(_) => None,
        };
        Self { file, matches, range }
    }
}

pub(super) struct FileAnchor {
    pub(super) anchor: String,
    pub(super) path_span: Span,
    pub(super) anchor_span: Span,
    pub(super) target: AnchorTarget,
}

impl DocModel {
    /// Anchor of a file reference whose target file exists, or `None` when there is no anchor.
    /// When the target is this document, occurrences that overlap `span` do not count.
    pub(super) fn file_anchor(
        &self,
        span: Span,
        file_raw: &str,
        path_span: Span,
        anchor_span: Option<Span>,
    ) -> Option<FileAnchor> {
        let anchor_span = anchor_span?;
        let anchor = parse_file_reference_string(&unquote_path(file_raw)).anchor?;
        let file = self.locate(file_raw)?;
        let target = if self.file_path.as_ref() == Some(&file) {
            let matches = find_anchor_outside(&self.text, &anchor, span.start..span.end);
            AnchorTarget::new(file, &self.text, &self.lines, matches, anchor.len())
        } else {
            self.foreign_anchor_target(file_raw, file, &anchor)?
        };
        Some(FileAnchor { anchor, path_span, anchor_span, target })
    }

    fn foreign_anchor_target(
        &self,
        file_raw: &str,
        file: PathBuf,
        anchor: &str,
    ) -> Option<AnchorTarget> {
        if let Some(found) = self.anchors.borrow().get(file_raw) {
            return found.clone();
        }
        let found = std::fs::read_to_string(&file).ok().map(|text| {
            let matches = find_anchor(&text, anchor);
            AnchorTarget::new(file, &text, &LineMap::new(&text), matches, anchor.len())
        });
        self.anchors.borrow_mut().insert(file_raw.to_string(), found.clone());
        found
    }
}
