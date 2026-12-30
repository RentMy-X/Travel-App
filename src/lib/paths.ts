/** Screens for someone who isn't in yet: no bars, no tips, nothing of a rider. */
export const isDoor = (path: string) => /^\/(login|unlock|join|welcome|beta|privacy|delete-account)(\/|$)/.test(path);
