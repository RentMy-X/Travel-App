"use client";

import dynamic from "next/dynamic";
import { MapLoading } from "./Spinner";

const SpotMap = dynamic(() => import("./SpotMap"), { ssr: false, loading: () => <MapLoading className="h-48" /> });

/** The map of a tip's own screen: low, so that the question below it is in view too. */
export default function TipMap(p: { lat: number; lon: number }) {
  return <div className="[&>div]:!h-36"><SpotMap {...p} /></div>;
}
