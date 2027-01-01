import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { TransactionSql } from "postgres";
import { firstDayNeeded, type Counts } from "./active";
import { SESSION_COOKIE } from "./auth";
import { daysBetween, fmtDay, today } from "./dates";
import { EMAIL_JOIN, EMAIL_NOTE, emailNoteText } from "./emailNote";
import { NOTICE, noticeText } from "./notice";
import { raw } from "./rawDb";
import { keepOffer, NO_COUNTRY, offerFor } from "./signups";
import { freshNames } from "./townNames";

/**
 * Riders and their logins: the only code that reads or writes the tables riders, sessions, links, tries, usage and agreements. The
 * database refuses those tables to all other code (the "door" below, db/0026_riders_lock.sql).
 */
export type Rider = { id: number; name: string; email: string | null; is_admin: boolean; welcome: "beta" | "bike" | "tour" | "done"; agreed: boolean; emailOk: boolean; betaOut: boolean };
/** What an admin may see of a rider: never their trips or bikes. `email` only once the rider knows that it is also for keeping in touch (lib/emailNote.ts). */
export type RiderRow = { id: number; name: string; is_admin: boolean; blocked: boolean; betaOut: boolean; joined: string | null; opened: string | null; email: string | null; link: { kind: "invite" | "reset"; expires: string } | null };

const DAY = 24 * 3600;
export const INVITE_DAYS = 7, RESET_HOURS = 24;
const YEAR = 365 * DAY;
/** Wrong passwords within a quarter of an hour, before the app makes someone wait: for one login on one connection, and for all logins from one connection. */
const TRIES = 8, TRIES_IP = 30, WAIT_MIN = 15;

export const door = <T>(work: (tx: TransactionSql) => Promise<T>) => raw.begin(async (tx) => {
  await tx`select set_config('travel.door', 'open', true)`;
  return work(tx);
}) as Promise<T>;
export const scramble = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

// ---------- Passwords ----------
export const MIN_PASSWORD = 10;
const COST = { N: 32768, r: 8, p: 2, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(password.normalize("NFKC"), salt, 32, COST, (e, key) => (e ? no(e) : ok(key))));
async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${(await derive(password, salt)).toString("base64")}`;
}
async function isPassword(password: string, saved: string | null | undefined): Promise<boolean> {
  // Someone without a login takes as long as a wrong password, so that nobody can find out who has one.
  const [, salt, key] = (saved ?? `scrypt$${"A".repeat(22)}==$${"A".repeat(43)}=`).split("$");
  const got = await derive(password, Buffer.from(salt, "base64"));
  return timingSafeEqual(got, Buffer.from(key, "base64")) && !!saved;
}

const cleanEmail = (e: unknown) => String(e ?? "").trim().toLowerCase();
/** What is wrong with a new email or password, in words for the rider. */
function problem(email: string | null, password: string | null): string | null {
  if (email !== null && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200)) return "Type a full email address.";
  if (password !== null && password.length < MIN_PASSWORD) return `Your password needs at least ${MIN_PASSWORD} characters.`;
  if (password !== null && password.length > 200) return "That password is too long.";
  return null;
}
const TAKEN = "That email address can't be used. Choose another one.";
const taken = (e: unknown) => (e as { code?: string }).code === "23505";

// ---------- Slowing down guesses ----------
async function ip(): Promise<string> {
  const h = await headers();
  return (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "").trim() || "unknown";
}
export const WAIT = `Too many tries. Wait ${WAIT_MIN} minutes, then try again.`;
/** Runs a check of a password or passcode; `check` answers whether it was right. Null: too many wrong ones, nothing was checked. */
async function guarded(what: string, check: () => Promise<boolean>): Promise<boolean | null> {
  const from = await ip();
  const one = scramble(`${what}|${from}`), all = scramble(`ip|${from}`);
  // Counted before the check, so that many tries at the same moment don't get around it.
  const wait = await door(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${one}))`; // tries at the same moment are counted one after the other
    await tx`delete from travel.tries where at < now() - interval '1 day'`;
    const [n] = await tx<{ one: number; many: number }[]>`select count(*) filter (where who = ${one})::int as one, count(*) filter (where who = ${all})::int as many
      from travel.tries where who in (${one}, ${all}) and at > now() - make_interval(mins => ${WAIT_MIN})`;
    if (n.one >= TRIES || n.many >= TRIES_IP) return true;
    await tx`insert into travel.tries (who) values (${one}), (${all})`;
    return false;
  });
  if (wait) return null;
  const right = await check();
  if (right) await door((tx) => tx`delete from travel.tries where who in (${one}, ${all})`);
  return right;
}

// ---------- Who is logged in ----------
const known = new WeakMap<object, Promise<Rider | null>>();

async function lookUp(token: string): Promise<Rider | null> {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const key = scramble(token), now = today();
  return door(async (tx) => {
    const [r] = await tx<(Rider & { seen: string })[]>`select r.id, r.name, r.email, r.is_admin, r.welcome, coalesce((to_jsonb(r)->>'beta_out')::boolean, false) as "betaOut", s.seen_on::text as seen,
        exists (select 1 from travel.agreements a where a.rider_id = r.id and a.version >= ${NOTICE.version}) as agreed,
        r.email is null or exists (select 1 from travel.agreements a where a.rider_id = r.id and a.version = ${EMAIL_NOTE.version}) as "emailOk"
      from travel.sessions s join travel.riders r on r.id = s.rider_id
      where s.token = ${key} and not r.blocked and s.created_at > now() - interval '1 year'`;
    if (!r) return null;
    const { seen, ...rider } = r;
    if (seen !== now) await tx`update travel.sessions set seen_on = ${now} where token = ${key}`;
    // Which days the app is used, for the totals and "Last opened" on each rider's page for admins.
    if (seen !== now) await tx`insert into travel.usage (rider_id, day) values (${r.id}, ${now}) on conflict do nothing`;
    return { ...rider, id: Number(rider.id) };
  });
}

/** The rider who is logged in, or null. Looked up once per request. */
export async function currentRider(): Promise<Rider | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  let hit = known.get(jar);
  if (!hit) {
    hit = lookUp(token);
    known.set(jar, hit);
    hit.catch(() => known.delete(jar));
  }
  return hit;
}
/**
 * The rider who is logged in; anybody else goes to the login screen, and a rider who hasn't accepted the safety warning or
 * confirmed the email address (lib/emailNote.ts) goes there first, then back to the screen they wanted. Only for screens and what is tapped on them: addresses that send data (/api, the PDF)
 * go on, so that spoken alerts and tips that wait for signal aren't lost during a ride. The path comes from src/middleware.ts.
 */
export async function rider(): Promise<Rider> {
  const r = (await currentRider()) ?? redirect("/login");
  if (!r.agreed || !r.emailOk) {
    const path = (await headers()).get("x-path") ?? "/";
    if (!/^\/api\/|\/pdf$/.test(path)) redirect(r.welcome === "done" && path !== "/" ? `/welcome?to=${encodeURIComponent(path)}` : "/welcome");
  }
  await freshNames(raw);
  return r;
}
export const me = async (): Promise<number> => (await rider()).id;

/**
 * Whether this phone is logged in, for the pictures of the map only: they are the same for everybody. One look at a map asks for
 * dozens at once, and a trip to the database for each made them wait on one another (Dec 27), so the answer is kept for ten minutes.
 * Somebody who was logged out can get map pictures for that long, and nothing else. Anything of a rider needs me().
 */
const MAP_LOGIN_MS = 10 * 60_000;
const mapLogins = new Map<string, { until: number; answer: Promise<boolean> }>();
export async function mayLoadMap(): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return false;
  const key = scramble(token), hit = mapLogins.get(key);
  if (hit && hit.until > Date.now()) return hit.answer;
  if (mapLogins.size > 500) mapLogins.clear();
  const forget = () => { if (mapLogins.get(key) === entry) mapLogins.delete(key); };
  // A database that doesn't answer must not hold up every later picture too.
  const late = new Promise<never>((_, no) => setTimeout(() => no(new Error("Login check for the map took too long")), 4000).unref());
  const entry = { until: Date.now() + MAP_LOGIN_MS, answer: Promise.race([lookUp(token).then((r) => !!r), late]) };
  mapLogins.set(key, entry);
  entry.answer.then((yes) => { if (!yes) forget(); }, forget);
  return entry.answer;
}

async function startSession(tx: TransactionSql, riderId: number) {
  const token = newToken();
  await tx`insert into travel.sessions (token, rider_id, seen_on) values (${scramble(token)}, ${riderId}, ${today()})`;
  await tx`insert into travel.usage (rider_id, day) values (${riderId}, ${today()}) on conflict do nothing`;
  await tx`delete from travel.sessions where created_at < now() - interval '1 year'`;
  return token;
}
async function keepToken(token: string) {
  const jar = await cookies();
  // Another rider may have used this phone before: their login ends here.
  const old = jar.get(SESSION_COOKIE)?.value;
  if (old) await door((tx) => tx`delete from travel.sessions where token = ${scramble(old)}`);
  known.delete(jar);
  jar.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: YEAR });
}

export async function logIn(emailIn: string, password: string): Promise<string | null> {
  const email = cleanEmail(emailIn);
  if (!email || !password) return "Type your email address and password.";
  let id = 0;
  const right = await guarded(email, async () => {
    const [r] = await door((tx) => tx<{ id: number; password: string | null; blocked: boolean }[]>`select id, password, blocked from travel.riders where lower(email) = ${email}`);
    id = Number(r?.id ?? 0);
    return (await isPassword(password.slice(0, 200), r?.password)) && !r.blocked;
  });
  if (right === null) return WAIT;
  if (!right) return "That email address and password don't belong together.";
  await keepToken(await door((tx) => startSession(tx, id)));
  return null;
}

/** Log out on this phone, or with `everywhere` on every phone. */
export async function logOut(everywhere: boolean) {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  const r = await currentRider();
  if (r && everywhere) await door((tx) => tx`delete from travel.sessions where rider_id = ${r.id}`);
  else if (token) await door((tx) => tx`delete from travel.sessions where token = ${scramble(token)}`);
  known.delete(jar);
  jar.delete(SESSION_COOKIE);
}

// ---------- Your own account ----------
/** Another email address or password: only with the password as it is now. With a new password, other phones have to log in again. */
export const changeLogin = async (now: string, change: { email?: string; password?: string }) => newLogin(await rider(), now, change);
async function newLogin(r: Rider, now: string, change: { email?: string; password?: string }): Promise<string | null> {
  const email = change.email === undefined ? null : cleanEmail(change.email), password = change.password ?? null;
  const wrong = problem(email, password);
  if (wrong) return wrong;
  const right = await guarded(`rider ${r.id}`, () => isRiderPassword(r.id, now));
  if (right === null) return WAIT;
  if (!right) return "Your current password is not right.";
  const hash = password === null ? null : await hashPassword(password);
  try {
    if (email !== null) await door((tx) => tx`update travel.riders set email = ${email} where id = ${r.id}`);
  } catch (e) {
    if (taken(e)) return TAKEN;
    throw e;
  }
  if (hash) {
    await keepToken(await door(async (tx) => {
      await tx`update travel.riders set password = ${hash} where id = ${r.id}`;
      await tx`delete from travel.sessions where rider_id = ${r.id}`;
      await tx`delete from travel.links where rider_id = ${r.id}`;
      return startSession(tx, r.id);
    }));
  }
  return null;
}
async function isRiderPassword(id: number, password: string) {
  const [r] = await door((tx) => tx<{ password: string | null }[]>`select password from travel.riders where id = ${id}`);
  return isPassword(password.slice(0, 200), r?.password);
}

/** Delete your own account and everything in it, for good. */
export async function deleteAccount(password: string): Promise<string | null> {
  const r = await rider();
  const right = await guarded(`rider ${r.id}`, () => isRiderPassword(r.id, password));
  if (right === null) return WAIT;
  if (!right) return "Your password is not right.";
  if (!(await removeAs(r.id, r.id))) return "You are the only admin. Make another rider an admin first.";
  (await cookies()).delete(SESSION_COOKIE);
  return null;
}
async function removeAs(asker: number, who: number): Promise<boolean> {
  return raw.begin(async (tx) => {
    await tx`select set_config('travel.rider', ${String(asker)}, true)`;
    const [r] = await tx<{ gone: boolean }[]>`select travel.remove_rider(${who}) as gone`;
    return r.gone;
  });
}

/** The next step for a new rider: the Beta notice, their first bike, the Welcome Tour, or nothing any more. */
export async function setWelcome(step: Rider["welcome"]) {
  const r = await rider();
  await door((tx) => tx`update travel.riders set welcome = ${step} where id = ${r.id}`);
  r.welcome = step;
}

/** The rider accepts the safety warning. Not saved when they saw an older version than the current one: the screen then shows the new one. */
export async function accept(version: number) {
  const r = (await currentRider()) ?? redirect("/login");
  if (version !== NOTICE.version) return;
  const next = r.welcome === "beta" ? "bike" : r.welcome;
  await door(async (tx) => {
    await tx`insert into travel.agreements (rider_id, version, wording) values (${r.id}, ${version}, ${noticeText()}) on conflict do nothing`;
    if (next !== r.welcome) await tx`update travel.riders set welcome = ${next} where id = ${r.id}`;
  });
  r.agreed = true; r.welcome = next;
}

/** The rider confirms that the email address may be used to keep in touch. Another address: only with the password, because it is the login. */
export async function confirmEmail(emailIn: string, now: string): Promise<string | null> {
  const r = (await currentRider()) ?? redirect("/login"), email = cleanEmail(emailIn);
  if (email !== cleanEmail(r.email)) {
    const error = await newLogin(r, now, { email });
    if (error) return error;
    r.email = email;
  }
  await door((tx) => tx`insert into travel.agreements (rider_id, version, wording) values (${r.id}, ${EMAIL_NOTE.version}, ${emailNoteText()}) on conflict do nothing`);
  r.emailOk = true;
  return null;
}

/** Count a trip PDF, for the totals on the admin page. */
export async function countPdf() {
  const id = await me();
  await door((tx) => tx`insert into travel.usage (rider_id, day, pdfs) values (${id}, ${today()}, 1) on conflict (rider_id, day) do update set pdfs = usage.pdfs + 1`);
}

// ---------- Links that work once ----------
/** `offer`: whether the invitation comes with the 6 free months (lib/offer.ts). */
export type Link = { kind: "invite" | "reset"; name: string; by: string | null; email: string | null; offer: boolean };
const goodToken = (t: string) => /^[\w-]{43}$/.test(t);

/** What an invitation or password link is for, or null when it is used, out of date or cancelled. Looking doesn't use it up. */
export async function readLink(token: string): Promise<Link | null> {
  if (!goodToken(token)) return null;
  const [l] = await door((tx) => tx<Link[]>`select l.kind, r.name, r.email, b.name as by, coalesce((to_jsonb(r)->>'free_offer')::boolean, true) as offer from travel.links l join travel.riders r on r.id = l.rider_id left join travel.riders b on b.id = l.made_by
    where l.token = ${scramble(token)} and l.expires_at > now() and not r.blocked`);
  return l ?? null;
}

/** Use a link: a new rider sets email and password, a rider who forgot it sets a new password. They are logged in at once. */
export async function followLink(token: string, emailIn: string | null, password: string): Promise<string | null> {
  const GONE = "This link doesn't work any more. Already created your account? Then just log in. If not, ask the person who invited you for a new link.";
  const link = await readLink(token);
  if (!link) return GONE;
  const email = link.kind === "invite" ? cleanEmail(emailIn) : null;
  const wrong = problem(email, password);
  if (wrong) return wrong;
  const hash = await hashPassword(password);
  let session: string | null;
  try {
    session = await door(async (tx) => {
      // Taken away first: of two taps at the same moment only one gets it.
      const [l] = await tx<{ rider_id: number; kind: string }[]>`delete from travel.links where token = ${scramble(token)} and expires_at > now() returning rider_id, kind`;
      if (!l) return null;
      const id = Number(l.rider_id);
      if (l.kind === "invite") {
        await tx`update travel.riders set email = ${email}, password = ${hash}, joined_at = now() where id = ${id}`;
        await tx`insert into travel.agreements (rider_id, version, wording) values (${id}, ${EMAIL_NOTE.version}, ${EMAIL_JOIN}) on conflict do nothing`; // read on the invitation screen
        await tx`select set_config('travel.rider', ${String(id)}, true)`;
        await tx`select travel.start_lists()`;
        // One shirt a day to start with (Jesse, Dec 30); the starting set in the database still has Jesse's own 1.5 a day.
        await tx`update travel.clothing_rules set days_per_item = 1, per_day = 1 where rider_id = ${id} and name = 'Shirts / tops'`;
        // The weather that an item on the Default list is for (db/0039); start_lists is from before that.
        await tx`update travel.packing_items p set cond = d.cond, cond_value = d.cond_value from travel.default_items d where p.rider_id = ${id} and d.id = p.default_id and d.cond <> 'always'`;
      } else await tx`update travel.riders set password = ${hash} where id = ${id}`;
      await tx`delete from travel.links where rider_id = ${id}`;
      await tx`delete from travel.sessions where rider_id = ${id}`;
      return startSession(tx, id);
    });
  } catch (e) {
    if (taken(e)) return TAKEN;
    throw e;
  }
  if (!session) return GONE;
  await keepToken(session);
  return null;
}

// ---------- The passcode from before the logins: Jesse's spare key ----------
/** Whether Jesse still has to choose an email address and password (once), after which the passcode is only a spare key. */
export async function ownerLogin(): Promise<{ name: string; email: string | null } | null> {
  const [r] = await door((tx) => tx<{ name: string; email: string | null }[]>`select name, email from travel.riders where id = travel.first_rider() and is_admin`);
  return r ?? null;
}
/** With the right passcode the first rider can set a new email address and password. `knownPhone`: this phone already had the passcode. */
export async function openWithSpareKey(code: string, knownPhone: boolean, emailIn: string, password: string): Promise<string | null> {
  const right = process.env.APP_PASSCODE;
  if (!right) return "There is no spare key set up.";
  const owner = await ownerLogin();
  if (!owner) return "There is no spare key set up.";
  // Only the first time: a phone that already has the passcode doesn't need to type it.
  if (!(knownPhone && !owner.email)) {
    const a = createHash("sha256").update(code.trim()).digest(), b = createHash("sha256").update(right).digest();
    const ok = await guarded("spare key", async () => timingSafeEqual(a, b));
    if (ok === null) return WAIT;
    if (!ok) return "That passcode is not right.";
  }
  const email = cleanEmail(emailIn);
  const wrong = problem(email, password);
  if (wrong) return wrong;
  const hash = await hashPassword(password);
  try {
    const token = await door(async (tx) => {
      const [r] = await tx<{ id: number }[]>`update travel.riders set email = ${email}, password = ${hash}, blocked = false where id = travel.first_rider() and is_admin returning id`;
      await tx`delete from travel.sessions where rider_id = ${r.id}`;
      return startSession(tx, Number(r.id));
    });
    await keepToken(token);
  } catch (e) {
    if (taken(e)) return TAKEN;
    throw e;
  }
  return null;
}

// ---------- For admins ----------
export async function admin(): Promise<Rider | null> {
  const r = await rider();
  return r.is_admin ? r : null;
}
export async function adminDoor<T>(work: (tx: TransactionSql, me: Rider) => Promise<T>): Promise<T> {
  const r = await admin();
  if (!r) throw new Error("Only an admin can do this.");
  return door((tx) => work(tx, r));
}

export async function listRiders(): Promise<RiderRow[]> {
  return adminDoor(async (tx) => (await tx<(Omit<RiderRow, "link"> & { kind: "invite" | "reset" | null; expires: string | null })[]>`
    select r.id, r.name, r.is_admin, r.blocked, coalesce((to_jsonb(r)->>'beta_out')::boolean, false) as "betaOut", r.joined_at::date::text as joined,
      (select max(day)::text from travel.usage where rider_id = r.id) as opened,
      (select r.email from travel.agreements a where a.rider_id = r.id and a.version = ${EMAIL_NOTE.version}) as email, l.kind, l.expires_at::text as expires
    from travel.riders r left join travel.links l on l.rider_id = r.id and l.expires_at > now() order by r.joined_at nulls last, r.id`)
    .map(({ kind, expires, ...r }) => ({ ...r, id: Number(r.id), link: kind && expires ? { kind, expires } : null })));
}

/** "Last opened 3 days ago", or null when they never did (Jesse, Dec 30: per rider, also after the beta test). /privacy says that admins see it. */
export function lastOpened(r: RiderRow): string | null {
  if (!r.opened) return null;
  const n = daysBetween(r.opened, today());
  return `Last opened ${n < 1 ? "today" : n === 1 ? "yesterday" : `${n} days ago`}`;
}

/** For the graphs of active riders: per South African day how many opened the app and how many joined. Admins and blocked riders don't count. */
export async function activeCounts(): Promise<Counts> {
  return adminDoor(async (tx) => {
    const active = await tx<{ day: string; n: number }[]>`select u.day::text as day, count(*)::int as n from travel.usage u join travel.riders r on r.id = u.rider_id
      where u.day >= ${firstDayNeeded(today())} and r.joined_at is not null and not r.blocked and not r.is_admin and u.day >= (r.joined_at at time zone 'Africa/Johannesburg')::date group by u.day`;
    const joined = await tx<{ day: string; n: number }[]>`select (joined_at at time zone 'Africa/Johannesburg')::date::text as day, count(*)::int as n from travel.riders
      where joined_at is not null and not blocked and not is_admin group by 1`;
    const byDay = (rows: { day: string; n: number }[]) => Object.fromEntries(rows.map((x) => [x.day, x.n]));
    // The app goes live before or after db/0036.
    const [{ there }] = await tx<{ there: boolean }[]>`select to_regclass('travel.active_days') is not null as there`;
    const saved = there ? await tx<{ day: string; active: number; riders: number }[]>`select day::text as day, active, riders from travel.active_days where day >= ${firstDayNeeded(today())}` : [];
    return { active: byDay(active), joined: byDay(joined), saved: Object.fromEntries(saved.map(({ day, ...x }) => [day, x])) };
  });
}

/** Per rider who joined: the last version of the safety warning they accepted, and when ("2026-12-28 16:20", South African time). */
export type Agreement = { id: number; name: string; version: number | null; at: string | null };
export const listAgreements = () => adminDoor(async (tx) => (await tx<Agreement[]>`
  select r.id, r.name, a.version, to_char(a.accepted_at at time zone 'Africa/Johannesburg', 'YYYY-MM-DD HH24:MI') as at from travel.riders r
  left join lateral (select version, accepted_at from travel.agreements where rider_id = r.id and version > 0 order by version desc limit 1) a on true
  where r.joined_at is not null order by a.accepted_at desc nulls last, r.id`).map((r) => ({ ...r, id: Number(r.id) })));
export const hasAccepted = (a: Agreement) => (a.version ?? 0) >= NOTICE.version;
export const acceptedAt = (a: Agreement) => {
  if (!a.at) return "Asked the next time they open the app";
  const when = `${fmtDay(a.at.slice(0, 10), { day: "numeric", month: "short", year: "numeric" })} at ${a.at.slice(11)}`;
  return hasAccepted(a) ? `Accepted on ${when}, version ${a.version}` : `Accepted version ${a.version} on ${when}, not the current one yet`;
};

export async function makeLink(tx: TransactionSql, by: number, who: number, kind: "invite" | "reset") {
  const token = newToken();
  await tx`delete from travel.links where rider_id = ${who}`;
  await tx`insert into travel.links (token, rider_id, kind, made_by, expires_at) values (${scramble(token)}, ${who}, ${kind}, ${by}, now() + make_interval(hours => ${kind === "invite" ? INVITE_DAYS * 24 : RESET_HOURS}))`;
  return token;
}
/** Invite a new rider. The link itself is shown once: only a scrambled copy is kept. */
export async function inviteRider(nameIn: string, country: string | null = null): Promise<{ id: number; token: string; offer: boolean } | { error: string }> {
  const name = nameIn.trim().slice(0, 60);
  if (!name) return { error: "Type a name, so that you know who it is." };
  return adminDoor(async (tx, by) => {
    const offer = await offerFor(tx, { country });
    if (offer === null) return { error: NO_COUNTRY };
    const [r] = await tx<{ id: number }[]>`insert into travel.riders (name) values (${name}) returning id`;
    if (country) await tx`update travel.riders set country = ${country} where id = ${r.id}`;
    await keepOffer(tx, r.id, offer);
    return { id: Number(r.id), token: await makeLink(tx, by.id, r.id, "invite"), offer };
  });
}
/** A new link: again an invitation for someone who hasn't joined, else one to choose a new password. The link before it stops working. */
export async function newLink(who: number): Promise<{ token: string; kind: "invite" | "reset"; offer: boolean } | { error: string } | null> {
  return adminDoor(async (tx, by) => {
    const [r] = await tx<{ joined: boolean }[]>`select joined_at is not null as joined from travel.riders where id = ${who} and not blocked`;
    if (!r) return null;
    const kind = r.joined ? "reset" : "invite";
    // Before the new link: it takes the old one away, which may still have the offer.
    const offer = r.joined ? true : await offerFor(tx, { rider: who });
    if (offer === null) return { error: NO_COUNTRY };
    if (!r.joined) await keepOffer(tx, who, offer);
    return { kind, token: await makeLink(tx, by.id, who, kind), offer };
  });
}
/** Block a rider, or let them in again. Their trips stay as they are. */
export async function setBlocked(who: number, blocked: boolean): Promise<string | null> {
  return adminDoor(async (tx, by) => {
    if (who === by.id) return "You can't block yourself.";
    await tx`update travel.riders set blocked = ${blocked} where id = ${who}`;
    if (blocked) await tx`delete from travel.sessions where rider_id = ${who}`;
    if (blocked) await tx`delete from travel.links where rider_id = ${who}`;
    return null;
  });
}
/** Out of the beta test, or back in (Jesse, Dec 30). The login, trips and bikes stay as they are; only what belongs to the test stops. */
export async function setBetaOut(who: number, out: boolean): Promise<string | null> {
  return adminDoor(async (tx) => {
    const [r] = await tx`update travel.riders set beta_out = ${out} where id = ${who} and joined_at is not null and not is_admin returning id`;
    return r ? null : "Only a rider who has joined can be in or out of the test.";
  });
}
export async function setAdmin(who: number, on: boolean): Promise<string | null> {
  return adminDoor(async (tx, by) => {
    if (who === by.id) return "Ask another admin to change this for you.";
    const [r] = await tx`update travel.riders set is_admin = ${on} where id = ${who} and joined_at is not null and not blocked returning id`;
    return r ? null : "Only a rider who has joined can be an admin.";
  });
}
/** Delete a rider with all their data, for good; approved tips stay without a name. Also cancels an invitation. */
export async function removeRider(who: number): Promise<string | null> {
  const by = await admin();
  if (!by) return "Only an admin can do this.";
  if (who === by.id) return "Delete your own account under Your account.";
  return (await removeAs(by.id, who)) ? null : "This rider couldn't be removed.";
}

/** For /api/health: does the database answer? */
export const dbAnswers = async () => { await raw`select 1`; };
