import type { TransactionSql } from "postgres";
import { countryOf, whereStats, type Where } from "./country";
import { PLACES, type Full } from "./offer";
import { adminDoor, door, makeLink, newToken, scramble } from "./riders";

/** Riders who filled in the Google Form for the beta test. They come in through /api/signups; only an admin sees them. */
/** new: the first group, and everybody after it with a trip planned, or from another country than South Africa unless they answered No. listed: the others who signed up after the first group was full. waiting: put on hold by an admin. left: joined, and out of the beta test since. */
export type State = "new" | "listed" | "waiting" | "invited" | "joined" | "left" | "declined";
export type Signup = { id: number; name: string; phone: string | null; answers: [string, string][]; state: State; rider: number | null; sent: string };
/** One rider's answers, as the form's script sends them. */
export type Answers = { id: string; at: string; answers: [string, string][] };

/** Jesse stopped the first group here (Dec 29 2026, 08:59 in South Africa); from then on the form is a waiting list, except for riders with a trip planned (Dec 30) and, while their free places last, riders from other countries who don't answer No (Jan 1). */
const FULL = "2026-12-29T06:59:16Z";
/** In the first group, but only "Probably" a trip: Jesse put them on hold (Dec 29 2026). Inviting or declining one still works. */
const HELD = [37, 42, 44, 46, 47, 48, 51, 52, 53, 55, 59, 60, 61, 62, 68, 69, 70];

const find = (a: [string, string][], q: RegExp) => a.find(([question, answer]) => q.test(question) && answer)?.[1] ?? null;
/** The number for a wa.me link: digits with the country code. A number without one is read as South African when it looks like that. Null when it can't be a phone number, or when its country isn't clear: 3055551234 from Miami would reach somebody in Greece. */
export function waNumber(typed: string | null): string | null {
  const plus = /^[\s(]*(\+|00)/.test(typed ?? "");
  let n = (typed ?? "").replace(/\(0\)/g, "").replace(/\D/g, "");
  if (plus) n = n.replace(/^00/, "");
  else if (/^0\d{9}$/.test(n)) n = `27${n.slice(1)}`;
  else if (/^[6-8]\d{8}$/.test(n)) n = `27${n}`;
  n = n.replace(/^270(\d{9})$/, "27$1"); // +27 082 ...
  return (plus ? /^[1-9]\d{9,14}$/ : /^27\d{9}$/).test(n) ? n : null;
}
/** Is this number South African only because no country code was typed? French and Australian numbers can look the same. */
export const countryGuessed = (typed: string | null) => waNumber(typed) !== null && !/^[\s(]*(\+|00|27)/.test(typed ?? "");

/** The email address a rider typed, when it can be one. */
export const emailOf = (a: [string, string][]): string | null => { const m = find(a, /e-?mail/i)?.trim() ?? ""; return /^[^\s@,;?&<>]+@[^\s@,;?&<>]+\.[^\s@,;?&<>]+$/.test(m) ? m : null; };
/** Riders choose WhatsApp or email on the form ("How should I contact you?"; Jesse, Dec 31: a large part of the world has no WhatsApp). No number at all means email too. */
export const wantsEmail = (a: [string, string][]) => !!emailOf(a) && (/^e-?mail/i.test(find(a, /contact you/i) ?? "") || !find(a, /whatsapp/i));

/** Null: the database has no sign-ups yet (db/0032_signups.sql). */
async function there<T>(work: () => Promise<T>): Promise<T | null> {
  try { return await work(); } catch (e) { if ((e as { code?: string }).code === "42P01") return null; throw e; }
}
export const listSignups = () => there(() => adminDoor(async (tx) => { const away = await abroad(tx); return (await tx<Signup[]>`
  with s as (select *, right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 9) as number,
    exists (select 1 from jsonb_array_elements(answers) a where a->>0 ~* 'touring' and a->>1 ~* '^yes') or id = any(${away}) as goes from travel.signups where status <> 'deleted')
  select s.id::int as id, s.name, s.phone, s.answers, s.invited_id::int as rider, (s.sent_at at time zone 'Africa/Johannesburg')::date::text as sent,
    case when r.joined_at is not null and coalesce((to_jsonb(r)->>'beta_out')::boolean, false) then 'left' when r.joined_at is not null then 'joined' when r.id is not null then 'invited' when s.status = 'new' and s.id = any(${HELD}) then 'waiting' when s.status = 'new' and s.sent_at >= ${FULL} and (not s.goes or exists (
      -- The same number signed up twice: only one of the two is there to invite, and nobody comes back whom an admin put on hold or declined.
      select 1 from s o where o.id <> s.id and o.number = s.number and length(s.number) = 9 and (o.invited_id is not null or o.status in ('waiting', 'declined') or (o.goes and o.id < s.id)))) then 'listed' else s.status end as state
  from s left join travel.riders r on r.id = s.invited_id order by s.sent_at desc, s.id desc`).map((s) => ({ ...s })); }));
/** Sign-ups from outside South Africa: invited with a trip planned or probably one, until their 75 free places are taken; with No they go on the Waiting List (Jesse, Jan 1). A country that isn't clear doesn't count: an admin can choose it. */
async function abroad(tx: TransactionSql): Promise<number[]> {
  if (!(await countriesReady(tx)) || (await fullNow(tx)).other) return [];
  const rows = await tx<Row[]>`select s.id::int as id, s.name, s.phone, s.answers, s.invited_id::int as rider, to_jsonb(s)->>'country' as country from travel.signups s where s.status <> 'deleted'`;
  return rows.filter((s) => (s.country ?? guess(s) ?? "ZA") !== "ZA" && !/^no\b/i.test((find(s.answers, /touring/i) ?? "").trim())).map((s) => s.id);
}
const digits = (s: Signup) => { const n = (s.phone ?? "").replace(/\D/g, "").slice(-9); return n.length === 9 ? n : null; };
const mail = (s: Signup) => find(s.answers, /e-?mail/i)?.toLowerCase() ?? null;
export type Twin = { other: Signup; differs: { q: string; here: string; there: string }[] };
/** Other sign-ups with the same number, email address or name, and which answers differ (Jesse, Dec 31: somebody may have put a mistake right, so these stay). */
export function twins(s: Signup, all: Signup[]): Twin[] {
  const name = s.name.trim().toLowerCase();
  return all.filter((o) => o.id !== s.id && ((digits(s) && digits(s) === digits(o)) || (mail(s) && mail(s) === mail(o)) || name === o.name.trim().toLowerCase())).map((other) => {
    const say = (list: [string, string][], q: string) => list.find((a) => a[0] === q)?.[1] ?? "", asked = [...new Set([...s.answers, ...other.answers].map((a) => a[0]))];
    return { other, differs: asked.map((q) => ({ q, here: say(s.answers, q), there: say(other.answers, q) })).filter((d) => d.here !== d.there) };
  });
}
/** How to reach a tester, from the sign-up: by email when they chose that, else the WhatsApp number (null when it can't be used). */
export const reach = (riderId: number) => there(() => adminDoor(async (tx) => {
  const [s] = await tx<{ phone: string | null; answers: [string, string][] }[]>`select phone, answers from travel.signups where invited_id = ${riderId} and status <> 'deleted'`;
  return { phone: waNumber(s?.phone ?? null), email: s && wantsEmail(s.answers) ? emailOf(s.answers) : null };
}));
/** Is the form connected, and when did it last report? */
export const formLink = () => there(() => adminDoor(async (tx) => {
  const [k] = await tx<{ seen: string | null; late: boolean }[]>`select to_char(seen_at at time zone 'Africa/Johannesburg', 'YYYY-MM-DD HH24:MI') as seen, coalesce(seen_at < now() - interval '1 day', false) as late from travel.signup_key`;
  return k ? { seen: k.seen, late: k.late } : { seen: null, late: false };
}));

/** Put a rider aside or say no. Neither sends anything. */
export const setSignup = (id: number, status: "waiting" | "declined") => adminDoor(async (tx) =>
  (await tx`update travel.signups set status = ${status} where id = ${id} and status <> 'deleted' and invited_id is null returning id`).length > 0);
/** An invitation for this rider. Tapped twice, or on two phones: one invitation. */
export const inviteSignup = (id: number) => adminDoor(async (tx, by) => {
  const [s] = await tx<{ name: string; invited_id: number | null }[]>`select name, invited_id from travel.signups where id = ${id} and status <> 'deleted' for update`;
  if (!s) return { error: "This sign-up is no longer there." };
  if (s.invited_id) return { error: "This rider already has an invitation. Reload the page." };
  const offer = await offerFor(tx, { signup: id });
  if (offer === null) return { error: NO_COUNTRY };
  const [r] = await tx<{ id: number }[]>`insert into travel.riders (name) values (${s.name.slice(0, 60)}) returning id`;
  await tx`update travel.signups set invited_id = ${r.id}, status = 'waiting' where id = ${id}`;
  await keepOffer(tx, r.id, offer);
  return { token: await makeLink(tx, by.id, r.id, "invite"), offer };
});
/** Delete a rider's answers. The number stays until the script has deleted Google's copy, else the answers would come in again. */
export const deleteSignup = (id: number) => adminDoor((tx) => wipe(tx, id));
async function wipe(tx: TransactionSql, id: number) {
  if (await countriesReady(tx)) {
    await keepCountry(tx, id);
    await tx`update travel.signups set country = null where id = ${id}`;
  }
  await tx`update travel.signups set status = 'deleted', name = null, phone = null, answers = null, deleted_at = now() where id = ${id}`;
}
/** Filled in twice with every answer the same: the first one stays, the later one goes, also in Google (Jesse, Dec 31). One letter different, no number to go by, or already invited: both stay. */
async function dropCopies(tx: TransactionSql) {
  await tx`select pg_advisory_xact_lock(hashtext('signup_copies'))`;
  const copies = await tx<{ id: number }[]>`select c.id::int as id from travel.signups c where c.status in ('new', 'declined') and c.invited_id is null and length(regexp_replace(coalesce(c.phone, ''), '\\D', '', 'g')) >= 9
    and exists (select 1 from travel.signups f where f.status <> 'deleted' and f.answers = c.answers and f.name = c.name and f.phone = c.phone and (f.sent_at, f.id) < (c.sent_at, c.id)) order by c.id`;
  for (const c of copies) await wipe(tx, c.id);
}

// ---------- Where riders live (Jesse, Dec 30) ----------
/** False until db/0035_countries.sql has run: the rest of the app works without it. */
const countriesReady = async (tx: TransactionSql) => (await tx<{ yes: boolean }[]>`select to_regclass('travel.signup_counts') is not null and to_regclass('travel.signups') is not null as yes`)[0].yes;
/** Somebody in the count: a rider who joined, or a person who signed up (once, however often they filled in the form). */
export type Person = { who: string; name: string; joined: boolean; signedUp: boolean; country: string | null; answer: string | null };
type Row = { id: number; name: string; phone: string | null; answers: [string, string][]; rider: number | null; country: string | null };
const lives = (a: [string, string][]) => find(a, /where do you live/i);
const guess = (s: Row) => countryOf(lives(s.answers), waNumber(s.phone), !/^\s*(\+|00|\(?27)/.test(s.phone ?? ""));
/** The same number, typed in any way, is the same person. */
const same = (s: Row) => waNumber(s.phone) ?? (s.phone?.replace(/\D/g, "") || `sign-up ${s.id}`);

/** What an admin chose comes first, then what the answers say. */
async function people(tx: TransactionSql): Promise<Person[]> {
  const riders = await tx<{ id: number; name: string; joined: boolean; country: string | null }[]>`select id::int as id, name, joined_at is not null as joined, country from travel.riders order by id`;
  const rows = await tx<Row[]>`select id::int as id, name, phone, answers, invited_id::int as rider, country from travel.signups where status <> 'deleted' order by sent_at desc, id desc`;
  const persons = new Map<string, Row[]>(), of = new Map<number, Row[]>(), out: Person[] = [];
  for (const s of rows) persons.set(same(s), [...(persons.get(same(s)) ?? []), s]);
  for (const list of persons.values()) for (const s of list) if (s.rider) of.set(s.rider, list);
  const from = (list: Row[]) => list.find((s) => s.country)?.country ?? list.map(guess).find(Boolean) ?? null;
  const said = (list: Row[]) => list.map((s) => lives(s.answers)).find(Boolean) ?? null;
  for (const r of riders) {
    const list = of.get(r.id) ?? [];
    if (r.joined || list.length) out.push({ who: `r${r.id}`, name: r.name, joined: r.joined, signedUp: false, country: r.country ?? from(list), answer: said(list) });
  }
  for (const list of persons.values()) {
    const rider = list.find((s) => s.rider)?.rider, known = rider && out.find((p) => p.who === `r${rider}`);
    if (known) known.signedUp = true;
    else out.push({ who: `s${list[0].id}`, name: list[0].name, joined: false, signedUp: true, country: from(list), answer: said(list) });
  }
  return out;
}
/** Null: not in the database yet. */
export const listPeople = () => adminDoor(async (tx) => ((await countriesReady(tx)) ? people(tx) : null));
/** Visits to the sign-up page per country, and the first day counted. Null: not in the database yet (db/0044_page_visits.sql). */
export type Visits = { where: Where; since: string | null };
export const pageVisits = () => there(() => adminDoor(async (tx): Promise<Visits> => {
  const rows = await tx<{ country: string; n: number; since: string }[]>`select country, sum(n)::int as n, min(day)::text as since from travel.page_visits group by country`;
  return { where: whereStats(rows), since: rows.map((r) => r.since).sort()[0] ?? null };
}));
/** Somebody opened the sign-up page. `code`: the country that Vercel gives with the request. Only a total per day and country is kept. */
export const countVisit = (code: string | null) => there(() => door((tx) => tx`insert into travel.page_visits (day, country, n) values ((now() at time zone 'Africa/Johannesburg')::date, ${/^[A-Z]{2}$/.test(code ?? "") ? code : ""}, 1) on conflict (day, country) do update set n = page_visits.n + 1`));
export type WhereLive = { joined: Where; signedUp: Where };
export const whereRidersLive = () => adminDoor(async (tx): Promise<WhereLive | null> => {
  if (!(await countriesReady(tx))) return null;
  const all = await people(tx), gone = await tx<{ country: string; n: number }[]>`select country, n from travel.signup_counts`;
  const each = (list: Person[]) => list.map((p) => ({ country: p.country, n: 1 }));
  return { joined: whereStats(each(all.filter((p) => p.joined))), signedUp: whereStats([...each(all.filter((p) => p.signedUp)), ...gone]) };
});
/** An admin says where somebody lives. `who`: r and the rider's number, or s and the sign-up's. */
export const setCountry = (who: string, code: string) => adminDoor(async (tx) => {
  if (!(await countriesReady(tx)) || !(await people(tx)).some((p) => p.who === who)) return false;
  const id = Number(who.slice(1));
  return (who[0] === "r" ? await tx`update travel.riders set country = ${code} where id = ${id} returning id` : await tx`update travel.signups set country = ${code} where id = ${id} and status <> 'deleted' returning id`).length > 0;
});
/** Before answers are deleted: the country stays with the rider's login, and one is added to the count per country, which has nothing else in it. */
async function keepCountry(tx: TransactionSql, id: number) {
  await tx`select pg_advisory_xact_lock(hashtext('signup_counts'))`; // tapped twice: counted once
  const rows = await tx<Row[]>`select id::int as id, name, phone, answers, invited_id::int as rider, country from travel.signups where status <> 'deleted'`;
  const s = rows.find((x) => x.id === id);
  if (!s) return;
  const others = rows.filter((x) => x.id !== id && same(x) === same(s)), rider = s.rider ?? others.find((x) => x.rider)?.rider ?? null;
  const [r] = rider ? await tx<{ country: string | null }[]>`select country from travel.riders where id = ${rider}` : [];
  const code = r?.country ?? s.country ?? guess(s);
  if (rider && code) await tx`update travel.riders set country = ${code} where id = ${rider} and country is null`;
  // The same person's other sign-up still counts, and keeps what an admin chose.
  if (others.length) { if (s.country) await tx`update travel.signups set country = ${s.country} where id = ${others[0].id} and country is null`; return; }
  await tx`insert into travel.signup_counts (country, n) values (${code ?? ""}, 1) on conflict (country) do update set n = signup_counts.n + 1`;
}

// ---------- The 6 free months: Group 1 has the offer, Group 2 joined after it was full (Jesse, Dec 31) ----------
/** The sign-up page said nothing about a number of places until this evening: who signed up before keeps the offer (Jesse, Dec 31). */
const LIMIT_SINCE = "2026-12-31T22:00:00Z";
export const NO_COUNTRY = "The free months are full for one of the two groups, so the app must know where this rider lives. Choose the country first.";
/** False until db/0040_free_offer.sql has run: then everybody has the offer. */
const offerReady = async (tx: TransactionSql) => (await tx<{ yes: boolean }[]>`select to_regclass('travel.offer_full') is not null as yes`)[0].yes;
/** Counts the riders of Group 1 who joined, and closes a part that has reached its number. Once closed it stays closed, also when somebody leaves. */
async function fullNow(tx: TransactionSql): Promise<Full> {
  if (!(await offerReady(tx))) return { za: false, other: false };
  const shut = new Set((await tx<{ part: string }[]>`select part from travel.offer_full`).map((r) => r.part));
  if (shut.size < 2) {
    const ids = new Set((await tx<{ id: number }[]>`select id::int as id from travel.riders where joined_at is not null and not is_admin and not blocked and not beta_out and free_offer is distinct from false`).map((r) => `r${r.id}`));
    const lived = (await people(tx)).filter((p) => ids.has(p.who) && p.country);
    for (const part of ["za", "other"]) if (!shut.has(part) && lived.filter((p) => (p.country === "ZA") === (part === "za")).length >= PLACES) {
      await tx`insert into travel.offer_full (part) values (${part}) on conflict do nothing`;
      shut.add(part);
    }
  }
  return { za: shut.has("za"), other: shut.has("other") };
}
/** Open to everybody, for the sign-up page: only whether there are places left. */
export const offerFull = () => door(fullNow);
/** Does an invitation made now come with the offer? Null: that depends on the country, and it isn't known. `rider`: a new link for somebody who was invited before. */
export async function offerFor(tx: TransactionSql, who: { signup?: number; rider?: number; country?: string | null }): Promise<boolean | null> {
  const full = await fullNow(tx);
  if (!full.za && !full.other) return true;
  // An invitation with the offer that still works: the new link replaces it, and the promise stays.
  if (who.rider && (await tx`select 1 from travel.riders r join travel.links l on l.rider_id = r.id and l.expires_at > now() where r.id = ${who.rider} and r.free_offer is distinct from false`).length) return true;
  const rows = who.signup || who.rider ? await tx<(Row & { early: boolean })[]>`select id::int as id, name, phone, answers, invited_id::int as rider, country, sent_at < ${LIMIT_SINCE} as early from travel.signups where status <> 'deleted' order by sent_at desc, id desc` : [];
  const own = rows.find((s) => (who.signup ? s.id === who.signup : s.rider === who.rider)), all = own ? rows.filter((s) => same(s) === same(own)) : [];
  if (all.some((s) => s.early)) return true;
  if (full.za && full.other) return false;
  const [r] = who.rider ? await tx<{ country: string | null }[]>`select country from travel.riders where id = ${who.rider}` : [];
  const code = who.country ?? r?.country ?? all.find((s) => s.country)?.country ?? all.map(guess).find(Boolean) ?? null;
  return code ? !(code === "ZA" ? full.za : full.other) : null;
}
/** Kept with the invitation, so that what it said is what the rider gets. */
export async function keepOffer(tx: TransactionSql, rider: number, offer: boolean) {
  if (await offerReady(tx)) await tx`update travel.riders set free_offer = ${offer} where id = ${rider}`;
}

// ---------- The connection with the form ----------
/** A new key; the one before it stops working. */
export const newKey = () => adminDoor(async (tx) => {
  const key = newToken();
  await tx`insert into travel.signup_key (key) values (${scramble(key)}) on conflict (only_one) do update set key = excluded.key, made_at = now(), seen_at = null`;
  return key;
});
/** What the form's script sends: all answers there are, each time, so that one that got lost comes in later. Gives back which ones Google must delete; null: a wrong key. */
export const takeIn = (key: string, rows: Answers[]) => door(async (tx) => {
  if (!(await tx`update travel.signup_key set seen_at = now() where key = ${scramble(key)} returning only_one`).length) return null;
  const ids = rows.map((r) => r.id), states = async () => new Map((await tx<{ response_id: string; status: string }[]>`select response_id, status from travel.signups`).map((r) => [r.response_id, r.status])), known = await states();
  for (const r of rows) if (!known.has(r.id)) {
    const name = (find(r.answers, /\bname\b/i) ?? "No name").slice(0, 120), phone = find(r.answers, /whatsapp/i)?.slice(0, 60) ?? null;
    await tx`insert into travel.signups (response_id, name, phone, answers, sent_at) values (${r.id}, ${name}, ${phone}, ${tx.json(r.answers)}, ${r.at}) on conflict (response_id) do nothing`;
  }
  await dropCopies(tx);
  // Google's copy is gone: nothing left to remember. A week of patience, in case Google's list runs behind.
  await tx`delete from travel.signups where status = 'deleted' and deleted_at < now() - interval '7 days' and not (response_id = any(${ids}))`;
  const now = await states();
  return ids.filter((id) => now.get(id) === "deleted");
});

/** The script that Jesse pastes into the form (Google Apps Script). It can only reach this one form. */
export const formScript = (url: string, key: string) => `/**
 * Sends the answers of this form to the trip planner's Admin page, and deletes answers here that were deleted there.
 * @OnlyCurrentDoc
 */
const APP = "${url}";
const KEY = "${key}"; // Keep this to yourself.

function connect() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("send").forForm(FormApp.getActiveForm()).onFormSubmit().create();
  ScriptApp.newTrigger("send").timeBased().everyHours(1).create();
  send();
}

function send() {
  const lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    const form = FormApp.getActiveForm();
    const rows = form.getResponses().map((r) => ({
      id: r.getId(),
      at: r.getTimestamp().toISOString(),
      answers: r.getItemResponses().map((i) => [i.getItem().getTitle(), String(i.getResponse())]),
    }));
    const answer = UrlFetchApp.fetch(APP, { method: "post", contentType: "application/json", payload: JSON.stringify({ key: KEY, rows: rows }), muteHttpExceptions: true });
    if (answer.getResponseCode() !== 200) throw new Error("The app answered " + answer.getResponseCode() + ". Connect the form again on the Admin page.");
    JSON.parse(answer.getContentText()).remove.forEach((id) => form.deleteResponse(id));
  } finally {
    lock.releaseLock();
  }
}
`;
