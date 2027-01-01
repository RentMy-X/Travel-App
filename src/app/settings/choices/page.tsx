import ActionButton from "@/components/ActionButton";
import { deleteOption } from "@/app/actions";
import { activityNotes, options } from "@/lib/trips";
import { ASK_SLEEPING } from "@/lib/sleeping";

export default async function Choices() {
  const kinds = await options("kind");
  const acts = await options("activity");
  const notes = await activityNotes();
  const accs = await options("accommodation");
  return (
    <>
      {([["accommodation", "Places to sleep", accs], ["activity", "Activities", acts], ["kind", "Trip kinds", kinds]] as const).filter(([type]) => ASK_SLEEPING || type !== "accommodation").map(([type, title, list]) => (
        <section key={type} className="space-y-2.5 pb-3">
          <h2 className="h2">{title}</h2>
          <p className="muted">New ones are added automatically when you type them in a trip.</p>
          <div className="flex flex-wrap gap-2">
            {list.map((o) => (
              <span key={o} className="chip">
                {o}
                <ActionButton action={deleteOption.bind(null, type, o)} confirmTitle={`Remove ${o}?`} confirmText={type === "activity" ? notes[o] ?? "None of your items are only for this activity, so nothing else changes." : `Remove "${o}" from the choices?`} className="text-muted">✕</ActionButton>
              </span>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
