// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_rq_highlight]
// rq:["../../../reqlan rq/core_analysis/rust_port.rq".golden_corpus]
// rq:["../../../reqlan rq/core_analysis/rust_port.rq".lexer_rust]
// rq:["../../../reqlan rq/extension/language/syntax/features-syntax-highlighting.rq".completion_site_identifier_charset]
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { tokenizeRqSpans, type RqTokenSpan } from "./rq-highlight.ts";

const repoDir = join(dirname(fileURLToPath(import.meta.url)), "../..", "..");
const cratesDir = join(repoDir, "crates");
const corpusDir = join(repoDir, "testdata/golden-corpus");

type RustSpan = { start: number; end: number; text: string };
type RustDoc = { path: string; ids: RustSpan[]; comments: RustSpan[] };

function rustCorpusSpans(): RustDoc[] {
  const cargo = spawnSync(
    "cargo",
    [
      "run",
      "-q",
      "-p",
      "reqlan-parse",
      "--example",
      "lex_spans",
      "--",
      corpusDir,
    ],
    {
      cwd: cratesDir,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  if (cargo.status !== 0) {
    throw new Error(
      `lex_spans failed (${cargo.status}): ${cargo.stderr || cargo.stdout}`,
    );
  }
  const stdout = (cargo.stdout || "").trim();
  const jsonStart = stdout.indexOf("[");
  if (jsonStart < 0) {
    throw new Error(`lex_spans produced no JSON array: ${stdout.slice(0, 200)}`);
  }
  return JSON.parse(stdout.slice(jsonStart)) as RustDoc[];
}

const ID_HOST_TYPES = new Set([
  "idea",
  "body",
  "keyword",
  "plain",
  "attribute",
  "ref",
  "file-ref",
  "string",
]);

/** Rust Id may sit inside a larger site token (ref, `@name`, string). */
function hostToken(
  spans: RqTokenSpan[],
  start: number,
  end: number,
): RqTokenSpan | undefined {
  return spans.find(
    (span) =>
      span.start <= start &&
      span.end >= end &&
      ID_HOST_TYPES.has(span.type),
  );
}

/** Block comments may be split per line in the site highlighter. */
function commentRangeCovered(
  spans: RqTokenSpan[],
  start: number,
  end: number,
): boolean {
  for (let index = start; index < end; index++) {
    const hit = spans.find(
      (span) =>
        span.type === "comment" && span.start <= index && span.end > index,
    );
    if (!hit) {
      return false;
    }
  }
  return true;
}

describe("rq highlight golden corpus parity", () => {
  it("matches Rust lexer Id and comment spans on the golden corpus", () => {
    assert.equal(existsSync(corpusDir), true, "golden corpus missing");
    const docs = rustCorpusSpans();
    assert.ok(docs.length > 0, "lex_spans returned no documents");

    const failures: string[] = [];
    for (const doc of docs) {
      const source = readFileSync(join(corpusDir, doc.path), "utf8");
      const spans = tokenizeRqSpans(source);

      for (const id of doc.ids) {
        if (!hostToken(spans, id.start, id.end)) {
          failures.push(
            `${doc.path}: missing site cover for Id ${JSON.stringify(id.text)} @${id.start}-${id.end}`,
          );
        }
      }

      for (const comment of doc.comments) {
        if (!commentRangeCovered(spans, comment.start, comment.end)) {
          failures.push(
            `${doc.path}: missing site comment for @${comment.start}-${comment.end} ${JSON.stringify(comment.text.slice(0, 40))}`,
          );
        }
      }
    }

    assert.equal(
      failures.length,
      0,
      failures.slice(0, 40).join("\n") +
        (failures.length > 40 ? `\n… and ${failures.length - 40} more` : ""),
    );
  });
});
