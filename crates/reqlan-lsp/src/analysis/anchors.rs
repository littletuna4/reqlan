//! File reference anchors (`["file.ts:anchor"]`): the anchor span in the buffer and its target occurrence.
//! rq:["../../../../reqlan rq/language/syntax.rq".reference_file_anchor]
//! rq:["../../../../reqlan rq/extension/language/syntax/features-syntax.rq".file_references]
//! rq:["../../../../reqlan rq/extension/language/support/language-server-errors.rq".file_reference_errors]

use std::path::PathBuf;

use lsp_types::Range;
use reqlan_parse::{find_anchor, parse_file_reference_string, unquote_path, AnchorMatch, Span};

use crate::utf16::LineMap;

use super::model::DocModel;
use super::text::find_in_span;

/// The anchor occurrences in the located target file.
#[derive(Debug, Clone)]
pub(super) struct AnchorTarget {
    pub(super) file: PathBuf,
    pub(super) matches: AnchorMatch,
    /// Range of the only occurrence.
    pub(super) range: Option<Range>,
}

pub(super) struct FileAnchor {
    pub(super) anchor: String,
    /// Path text before the `:`, without quotes.
    pub(super) path_span: Span,
    pub(super) anchor_span: Span,
    pub(super) target: AnchorTarget,
}

impl DocModel {
    /// Anchor of a file reference whose target file exists, or `None` when there is no anchor.
    pub(super) fn file_anchor(&self, span: Span, file_raw: &str) -> Option<FileAnchor> {
        let anchor = parse_file_reference_string(&unquote_path(file_raw)).anchor?;
        let (raw_start, raw_end) = find_in_span(&self.text, span, file_raw)?;
        let quote = usize::from(file_raw.starts_with(['"', '\'']));
        let end = raw_end - quote;
        let start = end.checked_sub(anchor.len())?;
        if self.text.get(start..end) != Some(anchor.as_str()) {
            return None;
        }
        let target = self.anchor_target(file_raw, &anchor)?;
        Some(FileAnchor {
            anchor,
            path_span: Span { start: raw_start + quote, end: start.saturating_sub(1), ..span },
            anchor_span: Span { start, end, ..span },
            target,
        })
    }

    fn anchor_target(&self, file_raw: &str, anchor: &str) -> Option<AnchorTarget> {
        if let Some(found) = self.anchors.borrow().get(file_raw) {
            return found.clone();
        }
        let found = self.read_anchor_target(file_raw, anchor);
        self.anchors.borrow_mut().insert(file_raw.to_string(), found.clone());
        found
    }

    fn read_anchor_target(&self, file_raw: &str, anchor: &str) -> Option<AnchorTarget> {
        let file = self.locate(file_raw).filter(|path| path.is_file())?;
        let text = std::fs::read_to_string(&file).ok()?;
        let matches = find_anchor(&text, anchor);
        let range = match matches {
            AnchorMatch::Unique(at) => {
                Some(LineMap::new(&text).range(&text, at, at + anchor.len()))
            }
            AnchorMatch::Missing | AnchorMatch::Ambiguous(_) => None,
        };
        Some(AnchorTarget { file, matches, range })
    }
}
