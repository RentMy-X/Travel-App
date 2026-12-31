import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import { Fragment } from "react";
import type { Full } from "@/lib/offer";
import { offerFull } from "@/lib/signups";
import css from "./beta.module.css";

export const dynamic = "force-dynamic";

/** The Google Form where riders sign up. Their answers arrive on the Admin page (lib/signups.ts). */
const FORM = "https://forms.gle/3tL89VyHz1sHb2GG6";

const title = "Riders wanted", description = "Help test a trip planner made for motorcycle travel. Free beta test: the full app, at no cost.";
export const metadata: Metadata = {
  metadataBase: new URL("https://travel-app-935k.vercel.app"),
  title, description,
  // What Facebook and WhatsApp show with the link.
  openGraph: { title, description, url: "/beta", type: "website", images: [{ url: "/beta/shared.jpg", width: 1200, height: 630, alt: "A motorcycle on a gravel road, with the trip planner on the phone" }] },
};

// The screens are the real app with a sample trip.
const PARTS = [
  { look: css.orange, turn: -5, img: "trip", alt: "The app: a trip from Bloemfontein to L'Agulhas in four riding days", head: "Your trip, split into riding days",
    text: "Fill in where you want to go and what you ride. The app splits the route into days that suit your bike, and suggests towns to sleep in." },
  { look: `${css.yellow} ${css.flip}`, turn: 4, img: "day", alt: "The app: a day from Beaufort West to Montagu, with a map and a fuel stop in Laingsburg", head: "Fuel stops planned around your tank",
    text: "Each day shows where to refuel, and points out twisty roads. In Southern Africa it shows gravel sections too. Then send the day's route to Beeline, a separate app that does the navigating." },
  { look: css.stone, turn: -4, img: "pack", alt: "The app: a packing list with documents ticked off", head: "A packing list that knows the weather",
    text: "You get a list for this trip, with clothes based on the weather. Tick things off as you pack." },
];

// A riding day in each part of the world, from real trips.
const WORLD = [
  { img: "day", place: "South Africa", alt: "The app: a riding day from Beaufort West to Montagu" },
  { img: "usa", place: "USA", alt: "The app: a riding day in the USA" },
  { img: "europe", place: "Europe", alt: "The app: a riding day in Europe" },
];

/** Looked up while the page is built: without all three pictures the page leaves this part out. */
const READY = WORLD.every((w) => existsSync(join(process.cwd(), "public/beta", `${w.img}.webp`)));

const SignUp = () => <a className={css.btn} href={FORM}>Sign up to test</a>;

const World = () => (
  <section className={css.world}>
    <div className={css.in}>
      <h2>Plan a trip in your part of the world</h2>
      <div className={css.three}>
        {WORLD.map((w) => (
          <figure key={w.img}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className={css.small}><img src={`/beta/${w.img}.webp`} width={780} height={1600} alt={w.alt} /></div>
            <figcaption>{w.place}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  </section>
);

/** Are there free months left? Looked up once a minute at most. When the database can't be reached: what it said before, else the offer with its numbers, which is true either way. */
let known: { full: Full; at: number } | null = null;
async function placesLeft(): Promise<Full> {
  if (known && Date.now() - known.at < 60_000) return known.full;
  try { known = { full: await offerFull(), at: Date.now() }; } catch (e) { console.error("Sign-up page: places not counted", e); }
  return known?.full ?? { za: false, other: false };
}

/** The 6 free months, and what is left of the offer once 75 riders have joined (Jesse, Dec 31). Never a word about groups. */
function Offer({ full }: { full: Full }) {
  if (full.za && full.other) {
    return (
      <section className={css.offer}>
        <div className={css.in}>
          <h2>You&apos;re still welcome to join</h2>
          <p className={css.lead}>Our program for riders who receive a free benefit is full. Unfortunately we can&apos;t give the 6 free months any more: that offer has ended.</p>
          <p className={css.last}>You can still join the beta test and use the full app, at no cost during the test.</p>
        </div>
      </section>
    );
  }
  const [gone, open] = full.za ? ["South Africa", "other countries"] : ["other countries", "South Africa"], one = full.za || full.other;
  return (
    <section className={css.offer}>
      <div className={css.in}>
        <h2>Finish the test and get 6 months free</h2>
        {one && <p className={css.lead}><b>For riders from {gone} this offer is full, but you&apos;re still welcome to join and use the app.</b></p>}
        <p className={css.lead}>{one ? `It's still open for the first 75 riders who join from ${open}.` : "This is for the first 75 riders who join from South Africa and the first 75 from other countries."} Your free membership starts when the app officially opens. To get it, do these three things by 28 February 2027:</p>
        <ol>
          <li>Plan at least one real trip in the app</li>
          <li>Ride at least two days, using the app</li>
          <li>Give feedback in one or more short questionnaires</li>
        </ol>
      </div>
    </section>
  );
}

/** Where riders land from the Facebook posts. Open to everybody, so nothing of a rider may ever be shown here. */
export default async function Beta() {
  const full = await placesLeft();
  return (
    <div className={css.page}>
      <header className={css.hero}>
        <div className={`${css.in} ${css.top}`}>
          <h1>Riders wanted</h1>
          <p>Help test a trip planner made for motorcycle travel</p>
        </div>
        <div className={css.bottom}>
          <div className={css.in}>
            <p className={css.free}>Free beta test</p>
            <p className={css.cost}>The full app, at no cost. Open to riders in any country.</p>
            <SignUp />
          </div>
        </div>
      </header>
      <main>
        {PARTS.map((p) => (
          <Fragment key={p.img}>
            {READY && p.img === "pack" && <World />}
            <section className={`${css.part} ${p.look}`}>
              <div className={css.in}>
                <div className={css.text}><h2>{p.head}</h2><p>{p.text}</p></div>
                <div className={css.shot}>
                  <div className={css.phone} style={{ transform: `translateX(-50%) rotate(${p.turn}deg)` }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/beta/${p.img}.webp`} width={780} height={1600} alt={p.alt} />
                  </div>
                </div>
              </div>
            </section>
          </Fragment>
        ))}
        <Offer full={full} />
        <section className={css.how}>
          <div className={css.in}>
            <div>
              <h2>How to join</h2>
              <p className={css.me}>Fill in the short form. I ride myself, and I invite everyone personally, on WhatsApp or by email, in small groups, so it may take a few days before it&apos;s your turn.</p>
              <p className={css.me}>Jesse</p>
            </div>
            <div>
              <h2>Good to know</h2>
              <p><b>Nothing to download from a store.</b> The app runs in your phone&apos;s browser. For navigation you also need the free Beeline app.</p>
              <p><b>It&apos;s still a beta.</b> Expect mistakes, and always check fuel and road conditions yourself.</p>
            </div>
          </div>
        </section>
        <section className={css.end}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/beta/riders.jpg" width={1620} height={1200} alt="Three riders on loaded bikes looking out over a mountain valley" />
          <div className={css.in}><h2>Got a trip coming up?</h2><SignUp /></div>
        </section>
      </main>
      <footer className={css.foot}><div className={css.in}><span>The screens show a sample trip.</span><span>Photos made with AI.</span><span>Map data © OpenStreetMap contributors.</span><a href="/privacy" className="underline">Privacy</a></div></footer>
    </div>
  );
}
