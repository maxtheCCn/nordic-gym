"use client";

import { useEffect, useState } from "react";
import { isDemo } from "./demo";
import { currentUserId } from "./leaderboard";
import { supabase, syncConfigured } from "./supabase";

/**
 * Är den inloggade administratör?
 *
 * Svaret kommer från admins-tabellen i Supabase och sparas i telefonen per
 * konto. Gymmet kan sakna täckning, och då ska admin-sidan ändå gå att öppna
 * — med svaret från senast appen var uppkopplad.
 *
 * Det här styr bara vad som visas. Datan på Wee-sidan är ändå privat: den
 * ligger i den inloggades egen logg, som ingen annan kommer åt.
 */
export function useAdmin(): boolean | null {
  const [admin, setAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const answer = await resolveAdmin();
      if (!cancelled) setAdmin(answer);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return admin;
}

async function resolveAdmin(): Promise<boolean> {
  // Under utveckling, utan server, går adminläget att slå på för hand:
  // localStorage.setItem("nw-dev-admin", "1"). Följer aldrig med i bygget.
  if (
    process.env.NODE_ENV !== "production" &&
    window.localStorage.getItem("nw-dev-admin") === "1"
  ) {
    return true;
  }

  const client = supabase();
  if (!syncConfigured || !client || isDemo()) return false;

  const uid = await currentUserId();
  if (!uid) return false;

  const cacheKey = `nw-admin:${uid}`;
  const { data, error } = await client
    .from("admins")
    .select("user_id")
    .eq("user_id", uid)
    .maybeSingle();

  if (error) {
    // Offline eller servern nere: lita på senaste svaret.
    return window.localStorage.getItem(cacheKey) === "1";
  }
  const answer = Boolean(data);
  window.localStorage.setItem(cacheKey, answer ? "1" : "0");
  return answer;
}
