// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_pack_format]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_opener]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".intro_presenter_card]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".intro_assertion_weave]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".intro_problem]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".intro_what_developers_do]
// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".vanilla_reveal_deck]
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { parseJsonc } from "../lib/parse-jsonc.ts";
import { assembleRevealFolder, parseRevealIndex, vanillaRevealHtml } from "../lib/vanilla-reveal.ts";

const decksDir = join(process.cwd(), "..", "presentations", "decks");

function introHtml(): string {
  const dir = join(decksDir, "intro-reqlan");
  const indexHtml = readFileSync(join(dir, "index.html"), "utf8");
  const files = new Map<string, string>();
  for (const href of parseRevealIndex(indexHtml).hrefs) {
    files.set(href, readFileSync(join(dir, href), "utf8"));
  }
  return vanillaRevealHtml(assembleRevealFolder(indexHtml, files));
}

describe("presentation deck schema", () => {
  it("points every structured deck at deck.schema.json", () => {
    const names = readdirSync(decksDir).filter((name) => name.endsWith(".jsonc"));
    assert.ok(names.length > 0);
    for (const name of names) {
      const deck = parseJsonc(readFileSync(join(decksDir, name), "utf8")) as {
        $schema?: unknown;
        format?: unknown;
      };
      assert.equal(deck.format, undefined, name);
      assert.equal(deck.$schema, "../deck.schema.json", name);
    }
  });

  it("plays seventeen intro slides with shopping-cart demo trilogy", () => {
    const dir = join(decksDir, "intro-reqlan");
    const indexHtml = readFileSync(join(dir, "index.html"), "utf8");
    const { hrefs } = parseRevealIndex(indexHtml);
    assert.deepEqual(hrefs, [
      "01-title.html",
      "02-problem.html",
      "03-agents-why.html",
      "04-what-developers-do.html",
      "05-stack.html",
      "06-what-it-is.html",
      "07-why-not-markdown.html",
      "08-start.html",
      "11-demo-cart.html",
      "12-demo-rename.html",
      "12-demo-check.html",
      "16-whats-next.html",
      "13-exports.html",
      "14-for-agents.html",
      "15-adoption.html",
      "17-under-the-hood.html",
      "19-thank-you.html",
    ]);
    const html = introHtml();
    assert.match(
      html,
      /data-slide-id="what-it-is"[\s\S]*cart\.js[\s\S]*rq:\[&quot;\.\/cart\.rq&quot;\.cart_total\]/,
    );
    assert.match(html, /data-slide-id="problem"[\s\S]*diagram--plot/);
    assert.match(
      html,
      /data-slide-id="demo-cart"[\s\S]*slide-layout--demo-bento[\s\S]*demo-bento[\s\S]*bento-tile--term bento-tile--focus bento-tile--ok[\s\S]*No issues\./,
    );
    assert.match(
      html,
      /data-slide-id="demo-rename"[\s\S]*bento-tile--rq bento-tile--focus[\s\S]*diff-line--del[\s\S]*diff-line--add/,
    );
    assert.match(
      html,
      /data-slide-id="demo-check"[\s\S]*bento-tile--term bento-tile--focus bento-tile--alert[\s\S]*## Issues \(2\)[\s\S]*\.\.\/reqs\/cart\.rq\.add_to_cart[\s\S]*comment_link/,
    );
    assert.equal(
      /data-slide-id="demo-check"[\s\S]*?<\/section>/.exec(html)?.[0].includes(
        "rename-breaks-the-check-until-the-links-are-fixed",
      ),
      false,
    );
    assert.match(html, /data-slide-id="thank-you"[\s\S]*Thank you\./);
  });

  it("strikes write-code on what-developers-do", () => {
    // rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".intro_what_developers_do]
    const html = introHtml();
    assert.match(
      html,
      /data-slide-id="what-developers-do"[\s\S]*slide-rows--two-col[\s\S]*slide-row--strikeable[\s\S]*Write\/Refactor\/Merge code[\s\S]*slide-row__strike fragment custom[\s\S]*developers-unsplash[\s\S]*photo-1498050108023-c5249f4df085/,
    );
    const theme = readFileSync(
      join(process.cwd(), "..", "presentations", "player", "theme.css"),
      "utf8",
    );
    const player = readFileSync(
      join(process.cwd(), "src", "styles", "reveal-player.css"),
      "utf8",
    );
    assert.match(theme, /\.slide-row__strike\.visible/);
    assert.match(player, /\.slide-row__strike\.visible/);
  });

  it("lays out the intro stack quadrant", () => {
    // rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".intro_stack]
    const html = introHtml();
    assert.match(
      html,
      /data-slide-id="stack"[\s\S]*stack-quadrant[\s\S]*Structural coherence[\s\S]*Logical accuracy[\s\S]*stack-cell--split[\s\S]*developer acceptance[\s\S]*with reqlan[\s\S]*with markdown[\s\S]*stack-cell__owner/,
    );
    assert.match(html, /data-fragment-index="3"[\s\S]*with reqlan/);
    assert.match(html, /stack-cell--reveal-split/);
    const theme = readFileSync(
      join(process.cwd(), "..", "presentations", "player", "theme.css"),
      "utf8",
    );
    const player = readFileSync(
      join(process.cwd(), "src", "styles", "reveal-player.css"),
      "utf8",
    );
    assert.match(theme, /\.stack-quadrant\b/);
    assert.match(player, /\.stack-quadrant\b/);
    assert.match(theme, /\.stack-cell--reveal-split\b/);
    assert.match(player, /\.stack-cell--reveal-split\b/);
  });

  it("lays out the intro thank-you slide", () => {
    // rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".intro_thank_you_card]
    const html = introHtml();
    assert.match(
      html,
      /data-slide-id="thank-you"[\s\S]*slide-layout--title-flip[\s\S]*title-card--actions[\s\S]*ed-sticker\.svg[\s\S]*action-bento[\s\S]*reqlan\.com[\s\S]*★ star[\s\S]*issues[\s\S]*marketplace\.visualstudio\.com[\s\S]*VS Code[\s\S]*rate · install[\s\S]*certs\/assessment\/[\s\S]*cert quiz[\s\S]*presenter-card[\s\S]*anthony-cerqui\.png[\s\S]*LinkedIn[\s\S]*tony\.is-a\.dev[\s\S]*thank-you-main[\s\S]*Thank you\.[\s\S]*thank-you-qr[\s\S]*reqlan-qr\.svg/,
    );
  });

  it("lays out the intro title slide", () => {
    const html = introHtml();
    assert.match(html, /class="bg-brand-dark slide-role-opener"[^>]*data-slide-id="title"/);
    assert.match(
      html,
      /data-slide-id="title"[\s\S]*class="slide-layout slide-layout--title"[\s\S]*<h2>reqlan<\/h2>[\s\S]*class="subtitle">quality code at agentic velocity<\/p>[\s\S]*class="title-card title-card--brand"[\s\S]*reqlan-qr\.svg[\s\S]*href="https:\/\/reqlan\.com\/"[\s\S]*href="https:\/\/github\.com\/littletuna4\/reqlan"[\s\S]*class="title-footer"[\s\S]*datetime="2026-12-07"[\s\S]*7 December 2026[\s\S]*class="title-footer__context">Brisbane</,
    );
    const rest = html.replace(
      /<section\b[^>]*data-slide-id="title"[\s\S]*?<\/section>/,
      "",
    );
    assert.equal(rest.includes("slide-role-opener"), false);
  });

  it("shows a presenter card on the intro title slide", () => {
    const html = introHtml();
    assert.match(
      html,
      /data-slide-id="title"[\s\S]*class="title-card title-card--brand"[\s\S]*class="presenter-card" href="https:\/\/tony\.is-a\.dev\/"[\s\S]*class="presenter-card__placeholder"[^>]*>TC<\/span>[\s\S]*src="https:\/\/tony\.is-a\.dev\/assets\/headshots\/anthony-cerqui\.png"[\s\S]*referrerpolicy="no-referrer"[\s\S]*Tony Cerqui[\s\S]*Process engineer &amp; software developer/,
    );
  });
});
