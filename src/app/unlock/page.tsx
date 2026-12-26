import { cookies } from "next/headers";
import Door, { Sand } from "@/components/Door";
import DoorForm from "@/components/DoorForm";
import { PASS_COOKIE, passToken } from "@/lib/auth";
import { ownerLogin } from "@/lib/riders";

export const dynamic = "force-dynamic";

/** Once: Jesse chooses a login, on a phone that already has the passcode. After that: the passcode as a spare key for Jesse's own login. */
export default async function Unlock() {
  const code = process.env.APP_PASSCODE, owner = await ownerLogin();
  const first = !!owner && !owner.email;
  const known = first && !!code && (await cookies()).get(PASS_COOKIE)?.value === (await passToken(code));
  return (
    <Door title={known ? `Hello ${owner.name}` : first ? "The first login" : "Spare key"} sub={first ? "The app now has a login for each rider." : "For the owner of the app only."}>
      <p className="leading-snug">{first ? "Everything that is in the app now stays yours: trips, bikes, packing list, settings and tips." : "With the passcode you set a new email address and password for your own login. Other phones have to log in again."}</p>
      <DoorForm way={{ on: "owner", first, known }} button="Save my login">
        {first && <Sand title="Keep your passcode"><p>It becomes your spare key: with it you can set a new password for your own login, if you ever forget it.</p></Sand>}
      </DoorForm>
    </Door>
  );
}
