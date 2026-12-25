"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  newTagId,
  nfcSupported,
  readNfcTag,
  TAG_MODE_LABELS,
  TAG_MODES,
  tagUrl,
  usesNfc,
  usesQr,
  writeNfcLink,
  type TagMode,
} from "@/lib/wee";
import dynamic from "next/dynamic";
import { Button, ChipGroup } from "./ui";

// Kameraskannern är tung och behövs bara när en QR-kod ska skannas här —
// formulären för det vanliga gymmet ska inte behöva ladda den.
const Scanner = dynamic(() => import("./Scanner").then((m) => m.Scanner), {
  ssr: false,
});

/**
 * Hur en Wee-maskin känns igen: QR-kod, NFC-tagg, båda eller ingetdera.
 *
 * Används både när en maskin läggs till och när den redigeras. Själva
 * sparandet sköter formuläret — här väljs bara läget, QR-koden skannas och
 * NFC-taggen får sin länk.
 */
export function TagPicker({
  mode,
  onMode,
  qrRaw,
  onQrRaw,
  nfcKey,
  onNfcKey,
}: {
  mode: TagMode;
  onMode: (next: TagMode) => void;
  qrRaw: string;
  onQrRaw: (raw: string) => void;
  nfcKey: string;
  onNfcKey: (key: string) => void;
}) {
  function changeMode(next: TagMode) {
    // En maskin med NFC behöver ett tagg-id direkt, så att länken går att
    // kopiera innan maskinen ens är sparad.
    if (usesNfc(next) && !nfcKey) onNfcKey(newTagId());
    onMode(next);
  }

  return (
    <div className="space-y-3">
      <ChipGroup
        options={TAG_MODES}
        value={mode}
        onChange={changeMode}
        render={(m) => TAG_MODE_LABELS[m]}
      />

      {mode === "none" && (
        <p className="text-sm text-muted">
          Maskinen har varken QR-kod eller NFC-tagg. Du hittar den under Välj
          maskin på Wee-sidan.
        </p>
      )}

      {usesQr(mode) && <QrPart qrRaw={qrRaw} onQrRaw={onQrRaw} />}
      {usesNfc(mode) && nfcKey && <NfcPart nfcKey={nfcKey} onNfcKey={onNfcKey} />}
    </div>
  );
}

/* ---------------------------------------------------------------- QR */

function QrPart({
  qrRaw,
  onQrRaw,
}: {
  qrRaw: string;
  onQrRaw: (raw: string) => void;
}) {
  const [scanning, setScanning] = useState(false);
  // Stabil callback: skannern startar om kameran varje gång den här ändras.
  const onResult = useCallback(
    (raw: string) => {
      onQrRaw(raw);
      setScanning(false);
    },
    [onQrRaw],
  );

  return (
    <div className="card space-y-3 p-4">
      <p className="font-semibold">QR-kod</p>
      {scanning ? (
        <>
          <Scanner onResult={onResult} />
          <Button variant="ghost" className="w-full" onClick={() => setScanning(false)}>
            Avbryt
          </Button>
        </>
      ) : qrRaw ? (
        <>
          <p className="break-all rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-muted">
            {qrRaw}
          </p>
          <Button variant="secondary" className="w-full" onClick={() => setScanning(true)}>
            Skanna om
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">Ingen QR-kod skannad än.</p>
          <Button className="w-full" onClick={() => setScanning(true)}>
            Skanna QR-koden
          </Button>
        </>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- NFC */

function NfcPart({
  nfcKey,
  onNfcKey,
}: {
  nfcKey: string;
  onNfcKey: (key: string) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [busy, setBusy] = useState<"read" | "write" | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Läses efter montering: window finns inte när sidan byggs statiskt.
  useEffect(() => setSupported(nfcSupported()), []);
  useEffect(() => () => abortRef.current?.abort(), []);

  const isUid = nfcKey.startsWith("uid:");
  const link = isUid ? "" : tagUrl(nfcKey);

  function stop() {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(null);
  }

  async function read() {
    stop();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy("read");
    setError(null);
    setStatus("Håll telefonen mot taggen…");
    try {
      const key = await readNfcTag(controller.signal);
      onNfcKey(key);
      setStatus("Taggen är inläst.");
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error ? e.message : "Kunde inte läsa taggen.");
      }
      setStatus(null);
    } finally {
      controller.abort();
      setBusy(null);
    }
  }

  async function write() {
    stop();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy("write");
    setError(null);
    setStatus("Håll telefonen mot taggen…");
    try {
      await writeNfcLink(link, controller.signal);
      setStatus("Länken är skriven till taggen.");
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(
          e instanceof Error
            ? `Kunde inte skriva: ${e.message}. Är taggen låst går det att läsa den i stället.`
            : "Kunde inte skriva till taggen.",
        );
      }
      setStatus(null);
    } finally {
      controller.abort();
      setBusy(null);
    }
  }

  async function copy() {
    await copyText(link);
    setStatus("Länken är kopierad.");
  }

  return (
    <div className="card space-y-3 p-4">
      <p className="font-semibold">NFC-tagg</p>

      {isUid ? (
        <>
          <p className="text-sm text-muted">
            Taggen är inläst. Håll telefonen mot den på Wee-sidans skanner så
            öppnas maskinen.
          </p>
          <p className="break-all rounded-xl border border-line bg-surface-2 px-3 py-2 font-mono text-xs text-muted">
            {nfcKey.slice(4)}
          </p>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => onNfcKey(newTagId())}
          >
            Använd en länk i taggen i stället
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">
            Den här länken öppnar maskinen direkt när du håller telefonen mot
            taggen.
          </p>
          <p className="break-all rounded-xl border border-line bg-surface-2 px-3 py-2 font-mono text-xs">
            {link}
          </p>
          <Button className="w-full" onClick={copy}>
            Kopiera länken
          </Button>

          {supported ? (
            <Button
              variant="secondary"
              className="w-full"
              disabled={busy !== null}
              onClick={write}
            >
              {busy === "write" ? "Håll mot taggen…" : "Skriv länken till taggen"}
            </Button>
          ) : (
            <div className="space-y-2 text-sm text-muted">
              <p className="font-semibold text-white">Så kopplar du taggen på iPhone</p>
              <p>
                <span className="font-semibold text-white">Går taggen att skriva till</span>{" "}
                (t.ex. ett eget NFC-klistermärke): öppna appen NFC Tools, välj
                Skriv → Lägg till post → URL, klistra in länken och håll
                telefonen mot taggen.
              </p>
              <p>
                <span className="font-semibold text-white">Är taggen gymmets och låst:</span>{" "}
                öppna Genvägar → Automatisering → Ny automatisering → NFC, skanna
                taggen och lägg till åtgärden Öppna URL:er med länken. Välj Kör
                omedelbart.
              </p>
              <p>
                Länken öppnas i Safari. Logga in där en gång, så hamnar passen i
                samma logg som i appen.
              </p>
            </div>
          )}
        </>
      )}

      {supported && (
        <Button
          variant="secondary"
          className="w-full"
          disabled={busy !== null}
          onClick={read}
        >
          {busy === "read" ? "Håll mot taggen…" : isUid ? "Läs en annan tagg" : "Läs taggen i stället"}
        </Button>
      )}
      {busy && (
        <Button variant="ghost" className="w-full" onClick={stop}>
          Avbryt
        </Button>
      )}

      {status && <p className="text-sm text-brand">{status}</p>}
      {error && <p className="text-sm text-warn">{error}</p>}
    </div>
  );
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Äldre Safari utan tillgång till urklipp via API:et.
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    document.execCommand("copy");
    el.remove();
  }
}
