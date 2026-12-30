import AccountRows from "@/components/AccountRows";
import { Sand } from "@/components/Door";
import { rider } from "@/lib/riders";

export default async function Account() {
  const r = await rider();
  return (
    <>
      <p className="-mt-1 text-[15px] text-muted">{r.name}{r.is_admin && ", admin"}</p>
      <AccountRows email={r.email ?? ""}>
        <Sand title="What others can see">
          <p>Your trips, bikes and packing list are only for you. Nobody else sees them in the app, not even the admin.</p>
          <p>The app counts totals for all riders together: trips, km, tips and how often the app is used. With only a few riders, someone could guess your part of a total.</p>
          <p>An admin also sees your email address, how long ago you last opened the app, and the country you live in.</p>
          <p>In the beta test, an admin also sees whether you planned a trip, how many days you rode, whether you opened the route on those days, and your feedback.</p>
          <p>Tips are shared without your name, after a check.</p>
        </Sand>
      </AccountRows>
    </>
  );
}
