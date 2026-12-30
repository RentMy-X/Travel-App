"use client";

import dynamic from "next/dynamic";
import { MapLoading } from "./Spinner";

export default dynamic(() => import("./WholeTripMap"), { ssr: false, loading: () => <MapLoading className="flex-1" /> });
