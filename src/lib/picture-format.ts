/** The pictures readers post: a phone's story, or a post. */
export type PictureFormat = "story" | "post";
export const PICTURE = { story: { w: 1080, h: 1920 }, post: { w: 1080, h: 1350 } } as const;
