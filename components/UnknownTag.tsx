"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Machine } from "@/lib/types";
import { hasNfc, hasQr, linkTag, weeMachines, type ScannedTag } from "@/lib/wee";
import { Button, PageHeader, SectionTitle, Spinner } from "./ui";

/**
 * En QR-kod eller NFC-tagg på Wee som inte hör till någon maskin än.
 *
 * Antingen är maskinen ny, eller så finns den redan men lades till utan den
 * här koden. Båda vägarna ska vara ett tryck bort, annars blir det dubbletter.
 */
export function UnknownTag({
  tag,
  onRescan,
}: {
  tag: ScannedTag;
  onRescan?: () => void;
}) {
  const router = useRouter();
  const [machines, setMachines] = useState<Machine[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void weeMachines().then(setMachines);
  }, []);

  const isQr = tag.kind === "qr";
  const what = isQr ? "QR-koden" : "NFC-taggen";
  const newHref = isQr
    ? `/machine/new?gym=wee&qr=${encodeURIComponent(tag.raw)}`
    : `/machine/new?gym=wee&nfc=${encodeURIComponent(tag.key)}`;

  // En QR-kod kan bara kopplas till en maskin som saknar en. En NFC-tagg kan
  // ersätta en annan — taggar byts, klistermärken lossnar.
  const candidates = (machines ?? [])
    .filter((m) => (isQr ? !hasQr(m) : true))
    .sort((a, b) => Number(hasNfc(a)) - Number(hasNfc(b)));

  async function link(machine: Machine) {
    setBusy(true);
    setError(null);
    try {
      await linkTag(machine, tag);
      router.replace(`/machine?id=${machine.id}`);
    } catch (e) {
      setBusy(false);
      setError(
        e instanceof Error && e.name === "ConstraintError"
          ? "Koden är redan kopplad till en annan maskin."
          : "Kunde inte koppla koden. Försök igen.",
      );
    }
  }

  return (
    <div className="pb-4">
      <PageHeader
        title={isQr ? "Okänd QR-kod" : "Okänd NFC-tagg"}
        subtitle={`${what} är inte kopplad till någon maskin på Wee än.`}
      />

      <Button
        size="lg"
        className="w-full"
        disabled={busy}
        onClick={() => router.replace(newHref)}
      >
        Ny maskin med {what}
      </Button>

      {machines === null ? (
        <Spinner />
      ) : (
        candidates.length > 0 && (
          <>
            <SectionTitle>Eller koppla till en maskin som redan finns</SectionTitle>
            <ul className="card divide-y divide-line">
              {candidates.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => link(m)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left active:bg-surface-2 disabled:opacity-60"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold leading-tight">
                        {m.name}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        {m.muscleGroup}
                        {!isQr && hasNfc(m) && " · har redan en tagg, den byts ut"}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold text-brand">
                      Koppla
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )
      )}

      {error && <p className="mt-3 text-sm text-warn">{error}</p>}

      {onRescan && (
        <Button variant="ghost" className="mt-3 w-full" onClick={onRescan}>
          Skanna om
        </Button>
      )}
    </div>
  );
}
