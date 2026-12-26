import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import DoorForm from "@/components/DoorForm";
import { PASS_COOKIE } from "@/lib/auth";
import { currentRider, ownerLogin } from "@/lib/riders";

export const dynamic = "force-dynamic";
export const metadata = { title: "Log in" };

export default async function Login() {
  if (await currentRider()) redirect("/");
  // Jesse's own phone, the first time after the logins came: choose a login.
  if ((await cookies()).get(PASS_COOKIE) && !(await ownerLogin())?.email) redirect("/unlock");
  return (
    <main className="mx-auto -mb-28 flex min-h-dvh max-w-xl flex-col justify-center gap-5 px-5 py-6">
      <h1 className="text-[32px] leading-tight font-bold tracking-tight">Log in</h1>
      <DoorForm way={{ on: "login" }} button="Log in" />
      <p className="leading-snug text-muted"><b className="text-ink">Forgot your password?</b><br />Ask the person who invited you for a new link. Your trips stay as they are.</p>
      <p className="leading-snug text-muted"><b className="text-ink">No login yet?</b><br />This app is by invitation only.</p>
      <Link href="/unlock" className="text-[15px] text-muted underline">I have the spare key</Link>
    </main>
  );
}
