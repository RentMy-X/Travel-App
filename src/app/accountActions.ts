"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { PASS_COOKIE, passToken } from "@/lib/auth";
import { sql } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import { counts, dayOff, myTest, openForm, ruleSeen, saveFeedback, saveRide, saveRideFeedback, waiting } from "@/lib/beta";
import { FORMS, isForm, readAnswers, rideQuestions } from "@/lib/betaForms";
import { today } from "@/lib/dates";
import { tipAbout } from "@/lib/tipQuestions";
import type { Tip } from "@/lib/tips";
import { KIND } from "@/lib/tipsDb";
import { near } from "@/lib/names";
import { keepUnits, units } from "@/lib/myUnits";
import type { UnitChoice } from "@/lib/units";
import { namesChanged } from "@/lib/townNames";
import { country } from "@/lib/country";
import { deleteSignup, formScript, inviteSignup, newKey, setCountry, setSignup } from "@/lib/signups";
import {
  accept, changeLogin, confirmEmail, currentRider, deleteAccount, followLink, inviteRider, logIn, logOut, me, newLink, openWithSpareKey, removeRider, setAdmin, setBetaOut, setBlocked, setWelcome,
} from "@/lib/riders";

type TownRow = { id: number; map_name: string; name: string; old_name: string | null; also: string[]; lat: number; lon: number; active: boolean };
const TOWN_NAME = /^\p{L}[\p{L}\p{M}\d .'’/-]{1,59}$/u;

/** What the screens get back: something to put right, or whose login this phone has now (see lib/phone.ts). */
export type Entered = { error: string } | { rider: number };
const entered = async (error: string | null): Promise<Entered> => {
  if (error) return { error };
  const r = await currentRider(); // the login that was just made
  return r ? { rider: r.id } : { error: "Something went wrong. Try to log in." };
};

// ---------- Open to people who aren't logged in ----------
export async function login(email: string, password: string): Promise<Entered> {
  return entered(await logIn(String(email ?? ""), String(password ?? "")));
}
export async function join(token: string, email: string | null, password: string): Promise<Entered> {
  return entered(await followLink(String(token ?? ""), email, String(password ?? "")));
}
export async function spareKey(code: string, email: string, password: string): Promise<Entered> {
  const pass = process.env.APP_PASSCODE, has = (await cookies()).get(PASS_COOKIE)?.value;
  const known = !!pass && !!has && has === (await passToken(pass));
  return entered(await openWithSpareKey(String(code ?? ""), known, String(email ?? ""), String(password ?? "")));
}
export async function leave(everywhere: boolean) {
  await logOut(!!everywhere);
}

// ---------- Your own account ----------
export async function changeMyLogin(now: string, change: { email?: string; password?: string }): Promise<{ error?: string }> {
  await me();
  const error = await changeLogin(String(now ?? ""), { email: change.email, password: change.password });
  revalidatePath("/settings", "layout");
  return error ? { error } : {};
}
export async function deleteMyAccount(password: string): Promise<{ error?: string }> {
  await me();
  const error = await deleteAccount(String(password ?? ""));
  return error ? { error } : {};
}

// ---------- A new rider ----------
/** The rider accepts the safety warning, in the version that was on the screen. */
export async function understood(version: number) {
  await accept(Number(version));
  revalidatePath("/", "layout");
}
/** The rider confirms or corrects the email address (lib/emailNote.ts). */
export async function confirmMyEmail(email: string, now: string): Promise<{ error?: string }> {
  const error = await confirmEmail(String(email ?? ""), String(now ?? ""));
  if (error) return { error };
  revalidatePath("/", "layout");
  return {};
}
/** The tour was seen, stopped or skipped. */
export async function tourDone() {
  await me();
  if ((await currentRider())?.welcome === "tour") await setWelcome("done");
  revalidatePath("/", "layout");
}
/** The distances in km. `dist`: the units the rider chose while adding the bike. */
export type FirstBike = { name: string; icon: string; color: string; max: number; refuel: number; day: number; dist?: UnitChoice["dist"] };
export async function saveFirstBike(b: FirstBike): Promise<{ error?: string }> {
  await me();
  const name = String(b.name ?? "").trim().slice(0, 80);
  const km = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));
  if (!name) return { error: "Type what you ride." };
  const max = km(b.max, 50, 1500), refuel = km(b.refuel, 30, max), day = km(b.day, 50, 1500);
  const icon = ["superbike", "adventure", "offroad", "classic"].includes(b.icon) ? b.icon : "adventure";
  const color = ["orange", "red", "blue", "green", "yellow", "black", "grey", "white"].includes(b.color) ? b.color : "orange";
  // Sent twice (a second tap): one bike.
  if ((await currentRider())?.welcome !== "bike") return {};
  await sql`insert into travel.vehicles (name, kind, refuel_km, max_km, max_day_km, icon, icon_color) values (${name}, 'motorcycle', ${refuel}, ${max}, ${day}, ${icon}, ${color})`;
  if (b.dist === "mi" || b.dist === "km") await keepUnits({ ...(await units()).choice, dist: b.dist });
  await setWelcome("tour");
  revalidatePath("/", "layout");
  return {};
}

// ---------- Admins ----------
async function linkUrl(token: string) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return `${h.get("x-forwarded-proto")?.split(",")[0] ?? "https"}://${host}/join/${token}`;
}
const NOT_ADMIN = { error: "Only an admin can do this." };

export async function invite(name: string, lives: string | null = null): Promise<{ id: number; url: string; offer: boolean } | { error: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const r = await inviteRider(String(name ?? ""), country(lives)?.code ?? null);
  revalidatePath("/admin", "layout");
  return "error" in r ? r : { id: r.id, url: await linkUrl(r.token), offer: r.offer };
}
export async function freshLink(id: number): Promise<{ url: string; kind: "invite" | "reset"; offer: boolean } | { error: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const l = await newLink(Number(id));
  revalidatePath("/admin", "layout");
  if (!l) return { error: "This rider is blocked or no longer there." };
  return "error" in l ? l : { url: await linkUrl(l.token), kind: l.kind, offer: l.offer };
}
export async function betaOut(id: number, out: boolean): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const error = await setBetaOut(Number(id), !!out);
  revalidatePath("/admin", "layout");
  return error ? { error } : {};
}
export async function block(id: number, on: boolean): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const error = await setBlocked(Number(id), !!on);
  revalidatePath("/admin", "layout");
  return error ? { error } : {};
}
export async function makeAdmin(id: number, on: boolean): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const error = await setAdmin(Number(id), !!on);
  revalidatePath("/admin", "layout");
  return error ? { error } : {};
}
export async function remove(id: number) {
  if (!(await isAdmin())) return NOT_ADMIN;
  const error = await removeRider(Number(id));
  revalidatePath("/", "layout");
  if (error) return { error };
  redirect("/admin");
}
/** Approve a rider's tip for everybody, or leave it with the rider. `seen`: the version the admin looked at; a tip that changed since is shown again. */
export async function judgeTip(id: number, seen: string, share: boolean): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const by = await me();
  const [t] = await sql`update travel.tips set status = ${share ? "approved" : "rejected"}, approved_by = ${String(by)}, approved_at = now()
    where id = ${Number(id)} and rider_id is distinct from ${by} and type is not null and status = 'new' and updated_at::text = ${String(seen)} returning id`;
  revalidatePath("/", "layout");
  return t ? {} : { error: "This tip changed in the meantime. Look at it again." };
}
/** Ask the rider about a tip before approving it (Jesse, Jan 1 2027). They see it the next time they open the app. `seen`: as in judgeTip. */
export async function askRider(id: number, seen: string, question: string): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const by = await me(), text = String(question ?? "").trim().slice(0, 500);
  if (!text) return { error: "Write your question first." };
  const [t] = await sql<Pick<Tip, "type" | "fuel_status" | "place">[]>`select ${KIND()}, fuel_status, place from travel.tips t
    where id = ${Number(id)} and rider_id <> ${by} and type is not null and status = 'new' and updated_at::text = ${String(seen)}`;
  const gone = { error: "This tip changed in the meantime. Look at it again." };
  if (t) {
    try { await sql`insert into travel.tip_messages (tip_id, about, from_admin, body) values (${Number(id)}, ${tipAbout(t)}, true, ${text})`; }
    catch (e) { if ((e as { code?: string }).code === "42501") return gone; throw e; }
  }
  revalidatePath("/", "layout");
  return t ? {} : gone;
}
/** A shared tip that riders dispute: keep it, or leave it with its rider. `seen`: the newest dispute on the screen; a newer one is shown first. */
export async function settleDispute(id: number, seen: string, keep: boolean): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const by = await me(), tip = Number(id), upTo = String(seen);
  const open = await sql<{ newer: boolean }[]>`select a.answered_at > ${upTo}::text::timestamptz as newer from travel.tip_answers a join travel.tips t on t.id = a.tip_id
    where a.tip_id = ${tip} and not a.agrees and a.settled_at is null and t.status = 'approved'`;
  revalidatePath("/", "layout");
  if (!open.length || open.some((o) => o.newer)) return { error: "An answer about this tip changed in the meantime. Look at it again." };
  if (keep) await sql`update travel.tip_answers set settled_at = now() where tip_id = ${tip} and not agrees and settled_at is null and answered_at <= ${upTo}::text::timestamptz`;
  else await sql`update travel.tips set status = 'rejected', approved_by = ${String(by)}, approved_at = now() where id = ${tip} and status = 'approved'`;
  return {};
}
/** Use a rider's answer about a road for everybody, or leave it with the rider. */
export async function judgeRoad(id: number, share: boolean): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const by = await me();
  const [r] = await sql`update travel.road_fixes set status = ${share ? "approved" : "rejected"}, approved_by = ${String(by)}, approved_at = now()
    where id = ${Number(id)} and rider_id is distinct from ${by} and status = 'new' returning id`;
  revalidatePath("/", "layout");
  return r ? {} : { error: "The rider changed or removed this answer. Reload the page." };
}
/** Put a town on the list of names, or change it there. All riders see the names, in saved trips too (lib/savedNames.ts). `id` 0: a new one. */
export async function saveTownName(id: number, town: { map: string; lat: number; lon: number } | null, nameIn: string, oldIn: string): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const tidy = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();
  const name = tidy(nameIn), old = tidy(oldIn) || null, bad = [name, old ?? "Town"].find((n) => !TOWN_NAME.test(n));
  const rows = await sql<TownRow[]>`select id::int as id, map_name, name, old_name, also, lat, lon, active from travel.town_names order by id`;
  const at = id ? rows.find((r) => r.id === Number(id) && r.active) : town;
  if (!at || !Number.isFinite(at.lat) || !Number.isFinite(at.lon) || Math.abs(at.lat) > 90 || Math.abs(at.lon) > 180) return { error: id ? "This town is no longer on the list. Reload the page." : "Find the town first." };
  const map = id ? null : tidy(town!.map).slice(0, 80) || name;
  // The same town twice, or two towns close together with one name, and nobody could tell which one is meant.
  const mine = [name, old, map].filter(Boolean).map((n) => n!.toLowerCase());
  const clash = rows.find((r) => r.id !== Number(id) && near(r, at) && [r.name, r.old_name, r.map_name, `${r.name} (${r.old_name})`].some((n) => n && mine.includes(n.toLowerCase())));
  if (clash?.active) return { error: `${clash.old_name ? `${clash.name} (${clash.old_name})` : clash.name} is already on the list. Change it there.` };
  if (!name) return { error: "Type the new name." };
  if (bad) return { error: `"${bad.slice(0, 60)}" can't be used. A name is 2 to 60 letters, without commas or brackets.` };
  if (old && old.toLowerCase() === name.toLowerCase()) return { error: "The new and the old name are the same." };
  const row = id ? rows.find((r) => r.id === Number(id)) : clash;
  if (row) {
    const also = [...new Set([...row.also, row.name, ...(row.old_name ? [row.old_name, `${row.name} (${row.old_name})`] : [])])];
    await sql`update travel.town_names set name = ${name}, old_name = ${old}, also = ${also}, active = true, updated_at = clock_timestamp() where id = ${row.id}`;
  } else await sql`insert into travel.town_names (map_name, name, old_name, lat, lon) values (${map}, ${name}, ${old}, ${at.lat}, ${at.lon})`;
  namesChanged();
  revalidatePath("/", "layout");
  return {};
}
/** Take a town off the list: it gets back the name it has on the map. */
export async function removeTownName(id: number): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const [r] = await sql`update travel.town_names set active = false, also = also || array[name, coalesce(old_name, name)], updated_at = clock_timestamp() where id = ${Number(id)} and active returning id`;
  namesChanged();
  revalidatePath("/", "layout");
  return r ? {} : { error: "This town is no longer on the list. Reload the page." };
}

// ---------- Sign-ups for the beta test ----------
export async function judgeSignup(id: number, status: "waiting" | "declined"): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const ok = (status === "waiting" || status === "declined") && await setSignup(Number(id), status);
  revalidatePath("/", "layout");
  return ok ? {} : { error: "This rider was invited or deleted in the meantime. Reload the page." };
}
export async function inviteFromSignup(id: number): Promise<{ url: string; offer: boolean } | { error: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const r = await inviteSignup(Number(id));
  revalidatePath("/", "layout");
  return "token" in r && r.token ? { url: await linkUrl(r.token), offer: r.offer } : { error: r.error ?? "This didn't work." };
}
export async function removeSignup(id: number): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  await deleteSignup(Number(id));
  revalidatePath("/", "layout");
  redirect("/admin/signups");
}
/** The script for the Google Form, with a new key in it. Shown once, like an invitation. */
export async function connectForm(): Promise<{ script: string } | { error: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const key = await newKey(), url = (await linkUrl("")).replace(/\/join\/$/, "/api/signups");
  revalidatePath("/admin", "layout");
  return { script: formScript(url, key) };
}

// ---------- The beta test ----------
/** "Did you ride today?" `ask`: the day still needs feedback before it counts. */
export async function answerRide(day: string, rode: boolean): Promise<{ ask: boolean } | { error: string }> {
  await me();
  const t = await saveRide(String(day ?? ""), rode === true), d = t?.said.find((x) => x.day === day);
  revalidatePath("/", "layout");
  return t ? { ask: !!d?.rode && (!d.answers || !!d.off) } : { error: "This day can no longer be answered. Reload the page." };
}
/** The feedback on one riding day. Only then it counts. */
export async function sendRideFeedback(day: string, given: Record<string, unknown>): Promise<{ missing?: number; error?: string }> {
  await me();
  const t = await myTest(), d = t?.said.find((x) => x.day === day);
  if (d && counts(d)) return {}; // sent twice
  if (!t || !d || !waiting(t).includes(d)) return { error: "It's too late for feedback on this day." };
  const answers = readAnswers(rideQuestions(d.gpx, d.day === today()), given && typeof given === "object" ? given : {});
  if ("missing" in answers) return answers;
  await saveRideFeedback(t, d.day, answers);
  revalidatePath("/", "layout");
  return {};
}
export async function seenRideRule(): Promise<void> {
  await me();
  await ruleSeen();
  revalidatePath("/", "layout");
}
/** An admin takes a riding day off the count. Without a reason: puts it back. */
export async function takeDayOff(who: number, day: string, reason: string | null): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const why = reason === null ? "" : String(reason).trim().slice(0, 300);
  if (reason !== null && !why) return { error: "Say why, because the rider sees it." };
  if (!Number.isSafeInteger(Number(who)) || !(await dayOff(Number(who), String(day), why))) return { error: "This day is no longer there. Reload the page." };
  revalidatePath("/", "layout");
  return {};
}
export async function sendFeedback(form: string, given: Record<string, unknown>): Promise<{ missing?: number; error?: string }> {
  await me();
  const t = await myTest();
  if (t && isForm(form) && t.feedback[form]) return {}; // sent twice
  if (!t || !isForm(form) || openForm(t) !== form) return { error: "This questionnaire is closed." };
  const answers = readAnswers(FORMS[form].questions, given && typeof given === "object" ? given : {});
  if ("missing" in answers) return answers;
  await saveFeedback(t, form, answers);
  revalidatePath("/", "layout");
  return {};
}

/** Where a rider lives, for the count per continent. */
export async function chooseCountry(who: string, code: string): Promise<{ error?: string }> {
  if (!(await isAdmin())) return { error: "Only an admin can do this." };
  if (!/^[rs]\d{1,12}$/.test(String(who)) || !country(String(code))) return { error: "Choose a country from the list." };
  const saved = await setCountry(String(who), String(code));
  revalidatePath("/admin", "layout");
  return saved ? {} : { error: "This rider is no longer there." };
}
