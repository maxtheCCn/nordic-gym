"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { WeeGate } from "@/components/WeeGate";
import { EmptyState, LinkButton, Spinner, TextInput } from "@/components/ui";
import { endSession } from "@/lib/db";
import { formatClock, formatDuration, relativeDay } from "@/lib/format";
import { WEE, WEE_GYM_ID } from "@/lib/gyms";
import type { Machine } from "@/lib/types";
import { useData, useTicker } from "@/lib/useData";
import { hasNfc, hasQr } from "@/lib/wee";

/**
 * Wee på Storagatan i Sigtuna — bara för admin.
 *
 * Ett eget gym med egna maskiner. Inget här blandas med det vanliga gymmet:
 * skannern letar bara bland Wee:s maskiner, och de delas aldrig i den
 * gemensamma maskinparken. Passen hamnar i samma historik och statistik som
 * allt annat, märkta med Wee.
 */
export default function WeePage() {
  return (
    <WeeGate>
      <WeeHome />
    </WeeGate>
  );
}

function WeeHome() {
  const { data, loading, error, reload } = useData();
  const [query, setQuery] = useState("");

  const machines = useMemo(
    () => data.machines.filter((m) => m.gymId === WEE_GYM_ID),
    [data.machines],
  );

  const activeSession =
    data.activeSession?.gymId === WEE_GYM_ID ? data.activeSession : undefined;
  useTicker(Boolean(activeSession));

  const activeSets = useMemo(
    () =>
      activeSession ? data.sets.filter((s) => s.sessionId === activeSession.id) : [],
    [data.sets, activeSession],
  );

  const lastUsed = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of data.sets) {
      const prev = map.get(s.machineId) ?? 0;
      if (s.timestamp > prev) map.set(s.machineId, s.timestamp);
    }
    return map;
  }, [data.sets]);

  const counts = useMemo(
    () => ({
      nfc: machines.filter(hasNfc).length,
      qr: machines.filter(hasQr).length,
      none: machines.filter((m) => !hasNfc(m) && !hasQr(m)).length,
    }),
    [machines],
  );

  /** Muskelgrupp först, senast använda överst inom gruppen. */
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const byGroup = new Map<string, Machine[]>();
    for (const m of machines) {
      if (q && !m.name.toLowerCase().includes(q) && !m.muscleGroup.toLowerCase().includes(q)) {
        continue;
      }
      const list = byGroup.get(m.muscleGroup) ?? [];
      list.push(m);
      byGroup.set(m.muscleGroup, list);
    }
    for (const list of byGroup.values()) {
      list.sort(
        (a, b) =>
          (lastUsed.get(b.id) ?? 0) - (lastUsed.get(a.id) ?? 0) ||
          a.name.localeCompare(b.name, "sv"),
      );
    }
    return [...byGroup.entries()].sort((a, b) => a[0].localeCompare(b[0], "sv"));
  }, [machines, query, lastUsed]);

  if (loading || error) return <Spinner error={error} />;

  return (
    <div className="pb-4">
      <header className="mb-5">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-warn">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          Bara för admin
        </p>
        <h1 className="text-2xl font-bold tracking-tight">{WEE.name}</h1>
        <p className="text-sm text-muted">{WEE.address}</p>
      </header>

      <div className="space-y-3">
        <Link
          href="/wee/scan"
          className="flex w-full items-center gap-4 rounded-2xl bg-brand px-5 py-6 text-ink active:bg-brand-dim"
        >
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
            <path d="M7 12h10" />
          </svg>
          <span>
            <span className="block text-2xl font-extrabold leading-tight">
              Skanna maskin
            </span>
            <span className="block text-sm font-medium opacity-80">
              QR-kod eller NFC-tagg
            </span>
          </span>
        </Link>

        {activeSession && (
          <section className="card p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-brand">
                  Pågående pass på Wee
                </p>
                <p className="mt-1 text-3xl font-bold tabular-nums leading-none">
                  {formatDuration((Date.now() - activeSession.startedAt) / 1000)}
                </p>
                <p className="mt-1.5 text-sm text-muted">
                  start {formatClock(activeSession.startedAt)} · {activeSets.length} set
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await endSession(activeSession.id);
                  await reload();
                }}
                className="tap shrink-0 rounded-xl border border-line bg-surface-2 px-3 text-sm font-semibold active:bg-line"
              >
                Avsluta
              </button>
            </div>
            <Link
              href={`/session?id=${activeSession.id}`}
              className="mt-3 block text-sm font-semibold text-brand"
            >
              Visa passet →
            </Link>
          </section>
        )}
      </div>

      <div className="mb-2 mt-6 flex items-baseline justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-muted">
          Maskiner på Wee
        </h2>
        {machines.length > 0 && (
          <p className="text-xs text-muted">
            {counts.nfc} NFC · {counts.qr} QR · {counts.none} utan tagg
          </p>
        )}
      </div>

      {machines.length === 0 ? (
        <EmptyState
          title="Inga maskiner än"
          body="Skanna QR-koden eller NFC-taggen på en maskin, eller lägg till en som saknar båda."
          action={
            <LinkButton href="/machine/new?gym=wee" variant="primary">
              Lägg till maskin
            </LinkButton>
          }
        />
      ) : (
        <>
          {machines.length > 6 && (
            <TextInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Sök maskin eller muskelgrupp"
              autoComplete="off"
              className="mb-4"
            />
          )}

          {groups.length === 0 && (
            <p className="card px-4 py-3 text-sm text-muted">
              Ingen maskin matchar ”{query}”.
            </p>
          )}

          {groups.map(([group, list]) => (
            <section key={group} className="mb-5">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted">
                {group}
              </h3>
              <ul className="card divide-y divide-line">
                {list.map((machine) => {
                  const used = lastUsed.get(machine.id);
                  return (
                    <li key={machine.id} className="flex items-stretch">
                      <Link
                        href={`/machine?id=${machine.id}`}
                        className="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 py-3.5 active:bg-surface-2"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold leading-tight">
                            {machine.name}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-muted">
                            {used ? relativeDay(used) : "Inte använd"}
                          </span>
                        </span>
                        <TagBadges machine={machine} />
                      </Link>
                      <Link
                        href={`/machine/edit?id=${machine.id}`}
                        aria-label={`Redigera ${machine.name}`}
                        className="flex w-11 shrink-0 items-center justify-center text-muted active:bg-surface-2"
                      >
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
                        </svg>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          <LinkButton href="/machine/new?gym=wee" variant="secondary" className="w-full">
            Lägg till maskin
          </LinkButton>
        </>
      )}

      {/* Tillbaka till den vanliga appen, med samma knapp som ledde hit. */}
      <Link
        href="/"
        className="mt-8 flex items-center gap-4 rounded-2xl border-2 border-dashed border-warn/60 bg-warn/10 px-5 py-4 active:bg-warn/20"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-extrabold leading-tight text-warn">
            Switch to Nordic Wellness
          </span>
          <span className="mt-0.5 block text-sm text-muted">Tillbaka till vanliga appen</span>
        </span>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-warn" aria-hidden="true">
          <path d="M7 7h10l-3-3M17 17H7l3 3" />
        </svg>
      </Link>
    </div>
  );
}

/** Hur maskinen känns igen, så att man ser vad som saknas när man går runt. */
function TagBadges({ machine }: { machine: Machine }) {
  const nfc = hasNfc(machine);
  const qr = hasQr(machine);
  const pill = "rounded-md px-1.5 py-0.5 text-[11px] font-bold tracking-wide";
  if (!nfc && !qr) {
    return (
      <span className={`${pill} shrink-0 border border-line text-muted`}>
        Ingen tagg
      </span>
    );
  }
  return (
    <span className="flex shrink-0 gap-1">
      {nfc && <span className={`${pill} bg-brand/15 text-brand`}>NFC</span>}
      {qr && <span className={`${pill} bg-surface-2 text-white`}>QR</span>}
    </span>
  );
}
