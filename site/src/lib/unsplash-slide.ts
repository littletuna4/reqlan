// rq:["../../../reqlan rq/marketing_and_media/tutorials.rq".slide_unsplash]

const UNSPLASH_ID = /^photo-\d+-[A-Za-z0-9_-]+$/;

const UNSPLASH_FRAME = {
  below: { w: "1400", h: "788" },
  right: { w: "1000", h: "1250" },
  background: { w: "1600", h: "900" },
} as const;

export type UnsplashPosition = keyof typeof UNSPLASH_FRAME;

/** Missing position is below. Any other value is rejected. */
export function unsplashPosition(value: string | undefined): UnsplashPosition | undefined {
  if (value === undefined) return "below";
  if (value === "below" || value === "right" || value === "background") return value;
  return undefined;
}

/** Hotloaded Unsplash image URL. A bad photo id or position returns undefined. */
export function unsplashImageUrl(
  id: string,
  position: UnsplashPosition = "below",
): string | undefined {
  if (!UNSPLASH_ID.test(id)) return undefined;
  const frame = UNSPLASH_FRAME[position];
  if (!frame) return undefined;
  const params = new URLSearchParams({
    auto: "format",
    fit: "crop",
    w: frame.w,
    h: frame.h,
    q: "70",
    utm_source: "reqlan",
    utm_medium: "referral",
  });
  return `https://images.unsplash.com/${id}?${params.toString()}`;
}
