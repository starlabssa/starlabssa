export const MAJORS = ["medicine", "engineering", "business"] as const;
export type Major = (typeof MAJORS)[number];
