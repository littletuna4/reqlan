// rq:["../../../reqlan rq/site/site.rq".fluid_venn_section]
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { positioning } from "./positioning.js";

describe("positioning Venn copy", () => {
  it("names both poles and reqlan in the centre", () => {
    assert.match(positioning.left.title, /artisanal/i);
    assert.match(positioning.left.detail, /govern/i);
    assert.match(positioning.right.title, /velocity/i);
    assert.match(positioning.right.detail, /AI/i);
    assert.equal(positioning.centre, "reqlan");
  });

  it("keeps the accessible description aligned with the diagram", () => {
    assert.match(positioning.description, /Venn/i);
    assert.match(positioning.description, /reqlan/i);
    assert.match(positioning.description, /govern/i);
    assert.match(positioning.description, /velocity|AI/i);
  });
});
