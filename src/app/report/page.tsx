import ReportForm from "@/components/ReportForm";
import { Screen, ScreenHead } from "@/components/Screen";
import { reportNumber } from "@/lib/contact";
import { rider } from "@/lib/riders";

export const dynamic = "force-dynamic";

/** Report a problem: the rider writes it here and sends it with their own WhatsApp. Nothing is saved in the app. */
export default async function Report({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  await rider();
  const { from } = await searchParams, to = reportNumber();
  const screen = typeof from === "string" && /^\/[\w-]+(\/[\w-]+)*$/.test(from) && from.length < 200 ? from : null;
  return (
    <>
      <ScreenHead back={screen ?? "/settings"} title="Report a problem" />
      <Screen>{to ? <ReportForm screen={screen} to={to} /> : <p className="text-[17px] leading-snug">Tell the person who invited you what went wrong. A screenshot helps a lot.</p>}</Screen>
    </>
  );
}
