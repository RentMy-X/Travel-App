import type { Metadata } from "next";
import Link from "next/link";
import Door, { Sand } from "@/components/Door";
import DoorForm from "@/components/DoorForm";
import { OFFER_FULL } from "@/lib/offer";
import { readLink } from "@/lib/riders";

export const dynamic = "force-dynamic";
// The address is a key: it must not reach other sites or search engines.
export const metadata: Metadata = { title: "Trips", description: "Plan motorcycle trips", referrer: "no-referrer", robots: { index: false } };

/** What an invitation, or a link for a forgotten password, opens. Opening it doesn't use it up. */
export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await readLink(token);
  if (!link) {
    return (
      <Door title="This link doesn't work any more">
        <p className="leading-snug"><b>Already created your account?</b> Then you don&apos;t need this link any more. Just log in.</p>
        <p className="leading-snug"><b>No account yet?</b> The link is out of date or was cancelled. Ask the person who invited you for a new one.</p>
        <Link href="/login" className="btn w-full">Log in</Link>
      </Door>
    );
  }
  if (link.kind === "reset") {
    return (
      <Door title={`Hello, ${link.name}`} sub="Choose a new password. Your trips stay as they are.">
        <DoorForm way={{ on: "reset", token, email: link.email }} button="Save my password" />
      </Door>
    );
  }
  return (
    <Door title={`Welcome, ${link.name}`} sub={`${link.by ?? "The admin"} invited you to join the beta testing group for this motorcycle trip planning app.`}>
      {!link.offer && <p className="leading-snug">{OFFER_FULL}</p>}
      <p className="leading-snug">You only create your account once.</p>
      <DoorForm way={{ on: "join", token }} button="Create my account">
        <Sand title="What others can see"><p>Your trips, bikes and packing list are only for you. The app counts totals for all riders. An admin also sees your email address and when you last opened the app. Tips are shared without your name, after a check.</p></Sand>
      </DoorForm>
    </Door>
  );
}
