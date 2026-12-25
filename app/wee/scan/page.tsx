"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Scanner } from "@/components/Scanner";
import { UnknownTag } from "@/components/UnknownTag";
import { WeeGate } from "@/components/WeeGate";
import { Button, LinkButton, PageHeader, Spinner } from "@/components/ui";
import {
  findWeeMachineByNfc,
  findWeeMachineByQr,
  nfcSupported,
  readNfcTag,
  type ScannedTag,
} from "@/lib/wee";

/**
 * Skannern för Wee.
 *
 * Letar bara bland Wee:s maskiner. Samma maskinmodell kan ha exakt samma
 * QR-kod på Nordic Wellness, och här ska Wee:s maskin öppnas.
 */
export default function WeeScanPage() {
  return (
    <WeeGate>
      <WeeScan />
    </WeeGate>
  );
}

function WeeScan() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState<ScannedTag | null>(null);
  const [nfcReady, setNfcReady] = useState(false);
  const [nfcReading, setNfcReading] = useState(false);
  const [nfcError, setNfcError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => setNfcReady(nfcSupported()), []);
  useEffect(() => () => abortRef.current?.abort(), []);

  const handle = useCallback(
    async (tag: ScannedTag) => {
      setBusy(true);
      const machine =
        tag.kind === "qr"
          ? await findWeeMachineByQr(tag.raw)
          : await findWeeMachineByNfc(tag.key);
      if (machine) {
        router.replace(`/machine?id=${machine.id}`);
        return;
      }
      setUnknown(tag);
      setBusy(false);
    },
    [router],
  );

  const onQr = useCallback((raw: string) => void handle({ kind: "qr", raw }), [handle]);

  async function readNfc() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setNfcReading(true);
    setNfcError(null);
    try {
      const key = await readNfcTag(controller.signal);
      await handle({ kind: "nfc", key });
    } catch (e) {
      if (!controller.signal.aborted) {
        setNfcError(e instanceof Error ? e.message : "Kunde inte läsa taggen.");
      }
    } finally {
      controller.abort();
      setNfcReading(false);
    }
  }

  if (unknown) {
    return <UnknownTag tag={unknown} onRescan={() => setUnknown(null)} />;
  }

  return (
    <div>
      <PageHeader
        title="Skanna på Wee"
        subtitle="QR-koden sitter oftast på ramen. NFC-taggen läser du med telefonens ovansida."
      />

      {busy ? (
        <Spinner label="Öppnar maskinen…" />
      ) : (
        <>
          {nfcReady ? (
            <div className="card mb-4 space-y-2 p-4">
              <p className="font-semibold">NFC-tagg</p>
              <Button className="w-full" disabled={nfcReading} onClick={readNfc}>
                {nfcReading ? "Håll telefonen mot taggen…" : "Läs NFC-tagg"}
              </Button>
              {nfcReading && (
                <Button
                  variant="ghost"
                  className="w-full"
                  onClick={() => abortRef.current?.abort()}
                >
                  Avbryt
                </Button>
              )}
              {nfcError && <p className="text-sm text-warn">{nfcError}</p>}
            </div>
          ) : (
            <p className="card mb-4 px-4 py-3 text-sm text-muted">
              <span className="font-semibold text-white">NFC:</span> håll bara
              telefonen mot taggen, utan att öppna något. Har taggen kopplats
              till appen öppnas maskinen direkt.
            </p>
          )}

          <Scanner onResult={onQr} />

          <div className="mt-4 space-y-2">
            <LinkButton href="/wee" className="w-full">
              Välj maskin i listan i stället
            </LinkButton>
            <LinkButton href="/machine/new?gym=wee" className="w-full">
              Ny maskin utan tagg
            </LinkButton>
          </div>
        </>
      )}
    </div>
  );
}
