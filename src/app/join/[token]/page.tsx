import type { Metadata } from "next";
import Link from "next/link";
import Door, { Sand } from "@/components/Door";
import DoorForm from "@/components/DoorForm";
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
        <p className="leading-snug">It was used already, it is out of date, or it was cancelled. Ask the person who invited you for a new one.</p>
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
    <Door title={`Welcome, ${link.name}`} sub={`${link.by ?? "The admin"} invited you to plan motorcycle trips with this app.`}>
      <p className="leading-snug">Choose how you will log in. You only do this once on this phone.</p>
      <DoorForm way={{ on: "join", token }} button="Create my login">
        <Sand title="What others can see"><p>Your trips, bikes and packing list are only for you. The app counts totals for all riders together, such as trips planned and km. Tips are shared without your name, after a check.</p></Sand>
      </DoorForm>
    </Door>
  );
}
