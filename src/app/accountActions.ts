"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { PASS_COOKIE, passToken } from "@/lib/auth";
import { sql } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import {
  changeLogin, currentRider, deleteAccount, followLink, inviteRider, logIn, logOut, me, newLink, openWithSpareKey, removeRider, setAdmin, setBlocked, setWelcome,
} from "@/lib/riders";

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
/** The rider read the Beta notice. */
export async function understood() {
  if ((await currentRider())?.welcome === "beta") await setWelcome("bike");
  revalidatePath("/", "layout");
}
/** The tour was seen, stopped or skipped. */
export async function tourDone() {
  await me();
  if ((await currentRider())?.welcome === "tour") await setWelcome("done");
  revalidatePath("/", "layout");
}
export type FirstBike = { name: string; icon: string; color: string; max: number; refuel: number; day: number };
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

export async function invite(name: string): Promise<{ id: number; url: string } | { error: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const r = await inviteRider(String(name ?? ""));
  revalidatePath("/admin", "layout");
  return "error" in r ? r : { id: r.id, url: await linkUrl(r.token) };
}
export async function freshLink(id: number): Promise<{ url: string; kind: "invite" | "reset" } | { error: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const l = await newLink(Number(id));
  revalidatePath("/admin", "layout");
  return l ? { url: await linkUrl(l.token), kind: l.kind } : { error: "This rider is blocked or no longer there." };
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
/** Use a rider's answer about a road for everybody, or leave it with the rider. */
export async function judgeRoad(id: number, share: boolean): Promise<{ error?: string }> {
  if (!(await isAdmin())) return NOT_ADMIN;
  const by = await me();
  const [r] = await sql`update travel.road_fixes set status = ${share ? "approved" : "rejected"}, approved_by = ${String(by)}, approved_at = now()
    where id = ${Number(id)} and rider_id is distinct from ${by} and status = 'new' returning id`;
  revalidatePath("/", "layout");
  return r ? {} : { error: "The rider changed or removed this answer. Reload the page." };
}
