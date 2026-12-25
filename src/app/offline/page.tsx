import { Screen, ScreenHead } from "@/components/Screen";
import TipsWaiting from "@/components/TipRows";
import TryAgain from "@/components/TryAgain";

/** Shown by public/sw.js when a page can't be loaded for lack of signal. Kept on the phone, so nothing here may need the server. */
export default function Offline() {
  return (
    <>
      <ScreenHead title="No signal" />
      <Screen>
        <p className="text-[17px] leading-snug">Your trips need signal to open. You can still add a tip: it stays on your phone and is sent later.</p>
        <TipsWaiting all />
        <TryAgain />
      </Screen>
    </>
  );
}
