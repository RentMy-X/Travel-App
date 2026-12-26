"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { isDoor } from "@/lib/paths";

/** During a trip the app opens on today's ride, once per visit; going back to My Trips afterwards just works. */
export default function OpenToday({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    try {
      if (sessionStorage.getItem("opened")) return;
      sessionStorage.setItem("opened", "1");
    } catch { return; }
    router.push(href);
  }, [href, router]);
  return null;
}

/** Any screen but My Trips counts as opened: the rider is already on the way somewhere. */
export function MarkOpened() {
  useEffect(() => { try { if (location.pathname !== "/" && !isDoor(location.pathname)) sessionStorage.setItem("opened", "1"); } catch { /* private mode */ } }, []);
  return null;
}
