"use client";

import dynamic from "next/dynamic";

const CircuitEditor = dynamic(() => import("@/components/CircuitEditor"), {
  ssr: false,
  loading: () => (
    <div className="flex h-dvh w-full items-center justify-center bg-[#f4f4f4] dark:bg-[#070707]" />
  ),
});

export default function Home() {
  return <CircuitEditor />;
}
