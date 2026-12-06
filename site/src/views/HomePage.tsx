import { Contact } from "@/components/Contact";
import { ElevatorPitch } from "@/components/ElevatorPitch";
import { Example } from "@/components/Example";
import { FeaturedIn } from "@/components/FeaturedIn";
import { FluidVenn } from "@/components/FluidVenn";
import { FounderNote } from "@/components/FounderNote";
import { Hero } from "@/components/Hero";
import { Motivation } from "@/components/Motivation";
import { NavGraph } from "@/components/NavGraph";
import { QuizStickerTab } from "@/components/QuizStickerTab";
import { Roadmap } from "@/components/Roadmap";
import { SiteShell } from "@/components/SiteShell";
import { Syntax } from "@/components/Syntax";
import styles from "./HomePage.module.css";

export function HomePage() {
  // rq:["../../../reqlan rq/distribution/landers.rq".landers]
  // rq:["../../../reqlan rq/site/site.rq".copy]
  // rq:["../../../reqlan rq/site/site.rq".hero_section]
  // rq:["../../../reqlan rq/site/site.rq".elevator_pitch_section]
  // rq:["../../../reqlan rq/site/site.rq".fluid_venn_section]
  // rq:["../../../reqlan rq/site/site.rq".featured_in_section]
  // rq:["../../../reqlan rq/site/site.rq".motivation_section]
  // rq:["../../../reqlan rq/site/site.rq".syntax_section]
  // rq:["../../../reqlan rq/site/site.rq".example_section]
  // rq:["../../../reqlan rq/site/site.rq".roadmap_section]
  // rq:["../../../reqlan rq/site/site.rq".founder_note_section]
  // rq:["../../../reqlan rq/site/site.rq".nav_graph]
  // rq:["../../../reqlan rq/site/site.rq".quiz_sticker_tab]
  return (
    <SiteShell>
      <QuizStickerTab />
      <main className={styles.home}>
        <div className={styles.column}>
          <Hero />
          <ElevatorPitch />
          <FluidVenn />
          <FeaturedIn />
          <Motivation />
          <Syntax />
          <Example />
          <Roadmap />
          <FounderNote />
          <Contact />
        </div>
        <NavGraph />
      </main>
    </SiteShell>
  );
}
