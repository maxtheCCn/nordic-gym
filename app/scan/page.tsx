"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { Scanner } from "@/components/Scanner";
import { Button, LinkButton, PageHeader, Spinner } from "@/components/ui";
import { adoptFromCatalog } from "@/lib/catalog";
import { findMachineByQr, listMachines, normalizeQr } from "@/lib/db";
import { inMainGym } from "@/lib/gyms";
import type { Machine } from "@/lib/types";
import { findWeeMachineByQr } from "@/lib/wee";

export default function ScanPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <ScanFlow />
    </Suspense>
  );
}

function ScanFlow() {
  const router = useRouter();
  const params = useSearchParams();
  /** Maskinen passet säger att du ska stå vid. Tomt vid vanlig skanning. */
  const expect = params.get("expect") ?? "";

  const [busy, setBusy] = useState(false);
  const [mismatch, setMismatch] = useState<Machine | null>(null);
  /** Koden är okänd här men hör till en maskin på Wee. */
  const [weeMatch, setWeeMatch] = useState<{ machine: Machine; raw: string } | null>(
    null,
  );

  const openMachine = useCallback(
    (id: string) => router.replace(`/machine?id=${id}`),
    [router],
  );

  const handleResult = useCallback(
    async (raw: string) => {
      setBusy(true);
      let machine = await findMachineByQr(raw);

      /*
       * Finns maskinen inte lokalt kan den ändå ligga i den gemensamma parken
       * — den kan ha lagts till efter användarens senaste synk. Att hämta hem
       * den här gör att man slipper fylla i ett formulär för något som redan
       * är ifyllt på servern.
       */
      if (!machine) {
        try {
          machine = (await adoptFromCatalog(normalizeQr(raw))) ?? undefined;
        } catch {
          // Ingen uppkoppling. Registreringen nedan fungerar ändå.
        }
      }

      if (!machine) {
        /*
         * Skannern här är det vanliga gymmets. Står man på Wee och råkade
         * öppna den ska koden inte registreras som en ny Nordic
         * Wellness-maskin utan fråga först.
         */
        const onWee = await findWeeMachineByQr(raw);
        if (onWee) {
          setWeeMatch({ machine: onWee, raw });
          setBusy(false);
          return;
        }

        // Okänd kod. Väntar passet på en viss maskin följer namnet med, så
        // att registreringen blir ett steg i stället för ett sidospår.
        const name = expect ? `&name=${encodeURIComponent(expect)}` : "";
        router.replace(`/machine/new?qr=${encodeURIComponent(raw)}${name}`);
        return;
      }

      const matches =
        !expect ||
        machine.name.trim().toLowerCase() === expect.trim().toLowerCase();

      if (matches) {
        openMachine(machine.id);
        return;
      }

      // Rätt kod, fel maskin enligt passet. Att bara fortsätta hade loggat
      // träningen på fel maskin utan att någon märkte det.
      setMismatch(machine);
      setBusy(false);
    },
    [expect, openMachine, router],
  );

  /**
   * Maskiner utan QR-kod: skivstänger, bänkar, hantlar. Finns maskinen redan
   * i loggen går vi direkt dit, annars till registrering med namnet ifyllt.
   */
  async function skipScan() {
    setBusy(true);
    if (!expect) {
      router.push("/machines");
      return;
    }
    const machines = (await listMachines()).filter(inMainGym);
    const found = machines.find(
      (m) => m.name.trim().toLowerCase() === expect.trim().toLowerCase(),
    );
    if (found) openMachine(found.id);
    else router.replace(`/machine/new?name=${encodeURIComponent(expect)}`);
  }

  if (weeMatch) {
    return (
      <div>
        <PageHeader title="Maskin på Wee" />
        <div className="card px-4 py-4">
          <p className="text-sm text-muted">Koden hör till</p>
          <p className="text-xl font-bold">{weeMatch.machine.name}</p>
          <p className="mt-1 text-sm text-muted">på Wee, inte på det här gymmet.</p>
        </div>
        <div className="mt-4 space-y-2">
          <Button className="w-full" onClick={() => openMachine(weeMatch.machine.id)}>
            Logga på Wee
          </Button>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() =>
              router.replace(`/machine/new?qr=${encodeURIComponent(weeMatch.raw)}`)
            }
          >
            Registrera som ny maskin här
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => setWeeMatch(null)}>
            Skanna om
          </Button>
        </div>
      </div>
    );
  }

  if (mismatch) {
    return (
      <div>
        <PageHeader title="Fel maskin?" />
        <div className="card px-4 py-4">
          <p className="text-sm text-muted">Du skannade</p>
          <p className="text-xl font-bold">{mismatch.name}</p>
          <p className="mt-3 text-sm text-muted">Passet säger</p>
          <p className="text-xl font-bold text-brand">{expect}</p>
        </div>
        <div className="mt-4 space-y-2">
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => setMismatch(null)}
          >
            Skanna om
          </Button>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => openMachine(mismatch.id)}
          >
            Logga på {mismatch.name} ändå
          </Button>
        </div>
        <p className="mt-4 text-xs text-muted">
          Heter maskinen något annat på ditt gym kan du döpa om den under
          Välj maskin, så slipper du frågan nästa gång.
        </p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={expect || "Skanna maskin"}
        subtitle={
          expect
            ? "Skanna maskinens QR-kod så vet appen att du står rätt"
            : "Koden sitter oftast på maskinens ram eller display"
        }
      />
      {busy ? (
        <Spinner label="Öppnar maskinen…" />
      ) : (
        <>
          <Scanner onResult={handleResult} />
          <div className="mt-4 space-y-2">
            <Button variant="secondary" className="w-full" onClick={skipScan}>
              {expect
                ? "Maskinen har ingen QR-kod"
                : "Välj maskin i listan i stället"}
            </Button>
            {!expect && (
              <LinkButton href="/machine/new" className="w-full">
                Ny maskin utan QR-kod
              </LinkButton>
            )}
          </div>
        </>
      )}
    </div>
  );
}
