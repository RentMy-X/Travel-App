import { adminDoor, door, makeLink, newToken, scramble } from "./riders";

/** Riders who filled in the Google Form for the beta test. They come in through /api/signups; only an admin sees them. */
/** new: the first group. listed: signed up after the first group was full. waiting: put on hold by an admin. */
export type State = "new" | "listed" | "waiting" | "invited" | "joined" | "declined";
export type Signup = { id: number; name: string; phone: string | null; answers: [string, string][]; state: State; rider: number | null; sent: string };
/** One rider's answers, as the form's script sends them. */
export type Answers = { id: string; at: string; answers: [string, string][] };

/** Jesse stopped the first group here (Dec 29 2026, 08:59 in South Africa); from then on the form is a waiting list. */
const FULL = "2026-12-29T06:59:16Z";
/** On the waiting list, but with a trip planned in January or February: Jesse moved them to New (Dec 29 2026). Sign-up numbers. */
const MOVED = [73, 78, 82, 85, 86, 87, 89, 91, 93, 95, 96, 98, 100, 103, 107, 112, 113];
/** In the first group, but only "Probably" a trip: Jesse put them on hold (Dec 29 2026). Inviting or declining one still works. */
const HELD = [37, 42, 44, 46, 47, 48, 51, 52, 53, 55, 59, 60, 61, 62, 68, 69, 70];

const find = (a: [string, string][], q: RegExp) => a.find(([question, answer]) => q.test(question) && answer)?.[1] ?? null;
/** The number for a wa.me link: digits with the country code. A number without one is South African. Null when it can't be a phone number. */
export function waNumber(typed: string | null): string | null {
  const plus = /^\s*(\+|00)/.test(typed ?? "");
  let n = (typed ?? "").replace(/\(0\)/g, "").replace(/\D/g, "");
  if (plus) n = n.replace(/^00/, "");
  else if (/^0\d{9}$/.test(n)) n = `27${n.slice(1)}`;
  else if (/^[6-8]\d{8}$/.test(n)) n = `27${n}`;
  n = n.replace(/^270(\d{9})$/, "27$1"); // +27 082 ...
  return /^[1-9]\d{9,14}$/.test(n) ? n : null;
}

/** Null: the database has no sign-ups yet (db/0032_signups.sql). */
async function there<T>(work: () => Promise<T>): Promise<T | null> {
  try { return await work(); } catch (e) { if ((e as { code?: string }).code === "42P01") return null; throw e; }
}
export const listSignups = () => there(() => adminDoor(async (tx) => (await tx<Signup[]>`
  select s.id::int as id, s.name, s.phone, s.answers, s.invited_id::int as rider, (s.sent_at at time zone 'Africa/Johannesburg')::date::text as sent,
    case when r.joined_at is not null then 'joined' when r.id is not null then 'invited' when s.status = 'new' and s.id = any(${HELD}) then 'waiting' when s.status = 'new' and s.sent_at >= ${FULL} and not (s.id = any(${MOVED})) then 'listed' else s.status end as state
  from travel.signups s left join travel.riders r on r.id = s.invited_id where s.status <> 'deleted' order by s.sent_at desc, s.id desc`).map((s) => ({ ...s }))));
/** The WhatsApp number a tester signed up with, or null. */
export const phoneOf = (riderId: number) => there(() => adminDoor(async (tx) =>
  waNumber((await tx<{ phone: string | null }[]>`select phone from travel.signups where invited_id = ${riderId} and status <> 'deleted'`)[0]?.phone ?? null)));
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
  const [r] = await tx<{ id: number }[]>`insert into travel.riders (name) values (${s.name.slice(0, 60)}) returning id`;
  await tx`update travel.signups set invited_id = ${r.id}, status = 'waiting' where id = ${id}`;
  return { token: await makeLink(tx, by.id, r.id, "invite") };
});
/** Delete a rider's answers. The number stays until the script has deleted Google's copy, else the answers would come in again. */
export const deleteSignup = (id: number) => adminDoor(async (tx) => {
  await tx`update travel.signups set status = 'deleted', name = null, phone = null, answers = null, deleted_at = now() where id = ${id}`;
});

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
  const ids = rows.map((r) => r.id), known = new Map((await tx<{ response_id: string; status: string }[]>`select response_id, status from travel.signups`).map((r) => [r.response_id, r.status]));
  for (const r of rows) if (!known.has(r.id)) {
    const name = (find(r.answers, /\bname\b/i) ?? "No name").slice(0, 120), phone = find(r.answers, /whatsapp/i)?.slice(0, 60) ?? null;
    await tx`insert into travel.signups (response_id, name, phone, answers, sent_at) values (${r.id}, ${name}, ${phone}, ${tx.json(r.answers)}, ${r.at}) on conflict (response_id) do nothing`;
  }
  // Google's copy is gone: nothing left to remember. A week of patience, in case Google's list runs behind.
  await tx`delete from travel.signups where status = 'deleted' and deleted_at < now() - interval '7 days' and not (response_id = any(${ids}))`;
  return ids.filter((id) => known.get(id) === "deleted");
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
