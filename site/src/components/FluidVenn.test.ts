// rq:["../../../reqlan rq/site/site.rq".fluid_venn_section]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(dir, "FluidVenn.module.css"), "utf8");
const tsx = readFileSync(join(dir, "FluidVenn.tsx"), "utf8");

describe("FluidVenn", () => {
  it("renders the positioning section id, both poles, and the centre logo", () => {
    assert.match(tsx, /id="positioning"/);
    assert.match(tsx, /positioning\.left/);
    assert.match(tsx, /positioning\.right/);
    assert.match(tsx, /positioning\.centre/);
    assert.match(tsx, /sitePath\("\/logo\.svg"\)/);
    assert.match(tsx, /centreLogo/);
  });

  it("floats labels with the same soft blob motion", () => {
    assert.match(css, /\.floatLeft[\s\S]*driftLeft/);
    assert.match(css, /\.floatRight[\s\S]*driftRight/);
    assert.match(css, /\.floatCentre[\s\S]*driftCentre/);
    assert.match(tsx, /styles\.floatLeft/);
    assert.match(tsx, /styles\.floatRight/);
    assert.match(tsx, /styles\.floatCentre/);
  });

  it("leans with pointer and supports region selection", () => {
    assert.match(tsx, /onPointerMove/);
    assert.match(tsx, /--nudge-x/);
    assert.match(tsx, /aria-pressed/);
    assert.match(tsx, /setActive/);
    assert.match(css, /\.regionActive/);
  });

  it("uses a goo filter and soft blob morph", () => {
    assert.match(tsx, /feGaussianBlur/);
    assert.match(tsx, /feColorMatrix/);
    assert.match(css, /@keyframes morphLeft/);
    assert.match(css, /@keyframes morphRight/);
  });

  it("stops looping motion and lean when reduced motion is preferred", () => {
    assert.match(tsx, /useReducedMotion/);
    assert.match(tsx, /styles\.static/);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.match(css, /\.static\s+\.floatLeft[\s\S]*animation:\s*none/);
    assert.match(css, /\.static\s+\.nudge[\s\S]*transform:\s*none/);
  });
});
