import { ShowcaseCard } from "@/components/ShowcaseCard";
import { SiteShell } from "@/components/SiteShell";
import { showcaseFeatureMailto, showcases } from "@/content/showcases";
import {
  presentationPlayerPath,
  showcasePresentations,
} from "@/content/showcases/presentations";
import { sitePath } from "@/lib/paths";
import shared from "@/components/shared.module.css";
import styles from "@/views/showcase.module.css";

export function ShowcaseListPage() {
  // rq:["../../../reqlan rq/site/site.rq".showcase]
  // rq:["../../../reqlan rq/site/site.rq".showcase_presentations]
  // rq:["../../../reqlan rq/phonebook.rq".phonebook]

  return (
    <SiteShell>
      <main className={styles.page}>
        <header className={styles.header}>
          <h1 className={shared.sectionTitle}>Showcases</h1>
          <p className={styles.intro}>
            The reqlan development patterns are appropriate to model many types of systems.
            This page showcases some domains and problems that reqlan is particularly well-suited for.
            If you have a project that you'd like us to feature here, please{" "}
            <a href={showcaseFeatureMailto}>reach out to us</a>.
          </p>
        </header>

        <div className={styles.grid}>
          {showcases.map((showcase) => (
            <ShowcaseCard key={showcase.id} showcase={showcase} />
          ))}
        </div>

        <section className={styles.folder} aria-labelledby="showcase-presentations">
          <h2 id="showcase-presentations" className={styles.folderTitle}>
            Presentations
          </h2>
          <div className={styles.grid}>
            {showcasePresentations.map((item) => {
              const href = sitePath(presentationPlayerPath(item.id));
              return (
                <article key={item.id} className={styles.presentation}>
                  <h3 className={styles.presentationTitle}>
                    <a href={href}>{item.title}</a>
                  </h3>
                  <p className={styles.presentationSummary}>{item.summary}</p>
                  <a href={href} className={styles.presentationLink}>
                    Open presentation
                  </a>
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </SiteShell>
  );
}
