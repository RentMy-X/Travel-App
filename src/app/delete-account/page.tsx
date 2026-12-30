import type { Metadata } from "next";

export const metadata: Metadata = { title: "Delete your account", description: "How to delete your account and details from Motorcycle Trip Planner (Beta)." };

const EMAIL = "rowe.gks@gmail.com";
const MAIL = `mailto:${EMAIL}?subject=${encodeURIComponent("Delete my trip planner account")}`;

/** For riders who no longer have the app: Google Play wants an open page that names the app as in the store and says how to ask. The facts are those of /privacy: change both. */
export default function DeleteAccount() {
  return (
    <main className="mx-auto -mb-28 max-w-xl space-y-4 px-5 pt-7 pb-[calc(56px+env(safe-area-inset-bottom))] text-[17px] leading-normal break-words">
      <h1 className="text-[36px] leading-none font-extrabold tracking-tight">Delete your account</h1>
      <p className="text-muted">For Motorcycle Trip Planner (Beta), by Jesse Rowe</p>
      <section className="space-y-3 rounded-2xl bg-sand p-4">
        <h2 className="h2">Without the app</h2>
        <p>Write to <b>{EMAIL}</b> from the email address you log in with, and ask for your account to be deleted. You get an answer when it&apos;s done.</p>
        <a href={MAIL} className="btn w-full">Ask by email</a>
      </section>
      <section className="space-y-2">
        <h2 className="h2">In the app</h2>
        <p>Go to My Settings, then Your account, and choose &quot;Delete my account and all my trips&quot;. It happens right away and can&apos;t be undone.</p>
      </section>
      <section className="space-y-2">
        <h2 className="h2">What is deleted</h2>
        <p>Your login, name, trips, bikes, packing lists and settings, your riding days and feedback from the beta test, and your tips that weren&apos;t approved yet.</p>
      </section>
      <section className="space-y-2">
        <h2 className="h2">What stays</h2>
        <ul className="list-disc space-y-1.5 pl-5 marker:text-sea">
          <li>Tips that were already approved, without a link to you.</li>
          <li>Backups of the app, for up to 7 days.</li>
          <li>Your answers on the sign-up form, your number in my contacts and our WhatsApp messages. Ask for those in the same email, and they are deleted too.</li>
        </ul>
      </section>
      <p><a href="/privacy" className="underline">More about your details and your rights</a></p>
    </main>
  );
}
