"use client";

import { useRouter } from "next/navigation";
import { askConfirm } from "./Confirm";
import Icon from "./Icon";

/** "My Trips" at the bottom left of the new-trip steps, where the main button has the rest of the bar. */
export default function MyTripsButton({ losesAnswers = false }: { losesAnswers?: boolean }) {
  const router = useRouter();
  return (
    <button type="button" className="flex min-h-14 w-[68px] shrink-0 flex-col items-center justify-center gap-0.5 text-[13px] font-semibold text-muted"
      onClick={async () => {
        if (!losesAnswers || await askConfirm({ question: "Go to My Trips?", note: "What you filled in here is not kept." })) router.push("/");
      }}>
      <Icon name="map" size={24} />My Trips
    </button>
  );
}
