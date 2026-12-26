"use client";

import { clearTips } from "./tipStore";

/** Whose things this phone keeps: a trip that isn't finished yet, tips waiting for signal, how far today's ride is. */
const WHO = "rider";

/** Take everything of a rider off this phone. */
export async function clearPhone() {
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* private mode: nothing was kept */ }
  await clearTips();
}

/** After a login: what another rider left on this phone goes first. Opens the app afresh, so that no screen of anybody else is left either. */
export async function enter(rider: number, to = "/", fresh = false) {
  let was: string | null = null;
  try { was = localStorage.getItem(WHO); } catch { /* private mode */ }
  if (was ? was !== String(rider) : fresh) await clearPhone();
  try { localStorage.setItem(WHO, String(rider)); } catch { /* private mode */ }
  location.replace(to);
}
