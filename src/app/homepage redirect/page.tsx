
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    let active = true;

    async function checkLogin() {
      const { data, error } = await supabase.auth.getSession();

      if (!active) return;

      if (error) {
        router.replace("/login");
        return;
      }

      if (data.session) {
        router.replace("/feed");
      } else {
        router.replace("/login");
      }
    }

    checkLogin();

    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080d19] text-white">
      <p className="text-sm text-gray-400">Loading RAPTER...</p>
    </main>
  );
}
