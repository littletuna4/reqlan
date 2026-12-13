"use client";

import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useId,
  useState,
} from "react";
import { useReducedMotion } from "motion/react";

import { positioning } from "@/content/positioning";
import { sitePath } from "@/lib/paths";
import { cn } from "@/lib/utils";
import shared from "./shared.module.css";
import styles from "./FluidVenn.module.css";

type Region = "left" | "right" | "centre";

type Nudge = {
  x: number;
  y: number;
};

type NudgeStyle = CSSProperties & {
  "--nudge-x": `${number}px`;
  "--nudge-y": `${number}px`;
};

const IDLE_NUDGE: Nudge = { x: 0, y: 0 };

function clampNudge(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

export function FluidVenn() {
  // rq:["../../../reqlan rq/site/site.rq".fluid_venn_section]
  // rq:["../../../reqlan rq/site/site.rq".styling_architecture]
  // rq:["../../../reqlan rq/site/site.rq".brand]

  const reduceMotion = useReducedMotion();
  const filterId = useId().replace(/:/g, "");
  const gooId = `goo-${filterId}`;
  const [nudge, setNudge] = useState<Nudge>(IDLE_NUDGE);
  const [active, setActive] = useState<Region | null>(null);
  const interactive = !reduceMotion;

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!interactive) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return;
    }
    setNudge({
      x: clampNudge(((event.clientX - rect.left) / rect.width) * 2 - 1),
      y: clampNudge(((event.clientY - rect.top) / rect.height) * 2 - 1),
    });
  };

  const onPointerLeave = () => {
    setNudge(IDLE_NUDGE);
    setActive(null);
  };

  const leftStyle: NudgeStyle = {
    "--nudge-x": `${nudge.x * 14}px`,
    "--nudge-y": `${nudge.y * 10}px`,
  };
  const rightStyle: NudgeStyle = {
    "--nudge-x": `${nudge.x * -12}px`,
    "--nudge-y": `${nudge.y * 10}px`,
  };
  const centreStyle: NudgeStyle = {
    "--nudge-x": `${nudge.x * 6}px`,
    "--nudge-y": `${nudge.y * 6}px`,
  };

  return (
    <section
      id="positioning"
      className={styles.section}
      aria-labelledby="positioning-title"
    >
      <h2
        id="positioning-title"
        className={cn(shared.sectionTitle, styles.heading)}
      >
        {positioning.title}
      </h2>
      <p className={styles.lead}>{positioning.lead}</p>

      <figure className={styles.figure} aria-describedby="positioning-desc">
        <p id="positioning-desc" className={styles.srOnly}>
          {positioning.description}
        </p>

        <div
          className={cn(styles.stage, reduceMotion && styles.static)}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
        >
          <svg className={styles.defs} aria-hidden>
            <defs>
              <filter id={gooId} x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur
                  in="SourceGraphic"
                  stdDeviation="14"
                  result="blur"
                />
                <feColorMatrix
                  in="blur"
                  mode="matrix"
                  values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"
                  result="goo"
                />
                <feComposite in="SourceGraphic" in2="goo" operator="atop" />
              </filter>
            </defs>
          </svg>

          <div
            className={styles.blobs}
            style={{ filter: `url(#${gooId})` }}
            aria-hidden
          >
            <div className={cn(styles.float, styles.floatLeft)}>
              <span className={styles.nudge} style={leftStyle}>
                <span
                  className={cn(
                    styles.blob,
                    styles.blobLeft,
                    active === "left" && styles.blobActive,
                  )}
                />
              </span>
            </div>
            <div className={cn(styles.float, styles.floatRight)}>
              <span className={styles.nudge} style={rightStyle}>
                <span
                  className={cn(
                    styles.blob,
                    styles.blobRight,
                    active === "right" && styles.blobActive,
                  )}
                />
              </span>
            </div>
          </div>

          <div className={styles.labels}>
            <div className={cn(styles.float, styles.floatLeft)}>
              <div className={styles.nudge} style={leftStyle}>
                <button
                  type="button"
                  className={cn(
                    styles.pole,
                    active === "left" && styles.regionActive,
                    active && active !== "left" && styles.regionDim,
                  )}
                  aria-pressed={active === "left"}
                  aria-label={`${positioning.left.title}. ${positioning.left.detail}`}
                  onPointerEnter={() => setActive("left")}
                  onFocus={() => setActive("left")}
                  onBlur={() => setActive(null)}
                  onClick={() =>
                    setActive((current) => (current === "left" ? null : "left"))
                  }
                >
                  <span className={styles.poleTitle}>
                    {positioning.left.title}
                  </span>
                  <span className={styles.poleDetail}>
                    {positioning.left.detail}
                  </span>
                </button>
              </div>
            </div>

            <div className={cn(styles.float, styles.floatRight)}>
              <div className={styles.nudge} style={rightStyle}>
                <button
                  type="button"
                  className={cn(
                    styles.pole,
                    active === "right" && styles.regionActive,
                    active && active !== "right" && styles.regionDim,
                  )}
                  aria-pressed={active === "right"}
                  aria-label={`${positioning.right.title}. ${positioning.right.detail}`}
                  onPointerEnter={() => setActive("right")}
                  onFocus={() => setActive("right")}
                  onBlur={() => setActive(null)}
                  onClick={() =>
                    setActive((current) =>
                      current === "right" ? null : "right",
                    )
                  }
                >
                  <span className={styles.poleTitle}>
                    {positioning.right.title}
                  </span>
                  <span className={styles.poleDetail}>
                    {positioning.right.detail}
                  </span>
                </button>
              </div>
            </div>

            <div className={cn(styles.float, styles.floatCentre)}>
              <div className={styles.nudge} style={centreStyle}>
                <button
                  type="button"
                  className={cn(
                    styles.centre,
                    active === "centre" && styles.regionActive,
                    active && active !== "centre" && styles.regionDim,
                  )}
                  aria-pressed={active === "centre"}
                  aria-label={`${positioning.centre}: overlap of both sides`}
                  onPointerEnter={() => setActive("centre")}
                  onFocus={() => setActive("centre")}
                  onBlur={() => setActive(null)}
                  onClick={() =>
                    setActive((current) =>
                      current === "centre" ? null : "centre",
                    )
                  }
                >
                  <img
                    src={sitePath("/logo.svg")}
                    alt=""
                    width={48}
                    height={46}
                    className={styles.centreLogo}
                    decoding="async"
                  />
                  <span className={styles.centreMark}>
                    {positioning.centre}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </figure>
    </section>
  );
}
