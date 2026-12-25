"use client";

import {
  listMachines,
  newId,
  normalizeQr,
  releaseNfcKey,
  saveMachine,
} from "./db";
import { WEE } from "./gyms";
import type { Machine } from "./types";

/**
 * Wee på Storagatan i Sigtuna — maskinerna och hur de känns igen.
 *
 * På Wee har vissa maskiner en NFC-tagg, vissa en QR-kod, vissa båda och
 * vissa ingetdera. Varje maskin kan därför ha en QR-nyckel, en NFC-nyckel,
 * båda eller ingen, och hittas i listan oavsett.
 */

const PREFIX = `${WEE.key}|`;
const MANUAL = `${PREFIX}manuell:`;

/**
 * QR-nyckeln för en Wee-maskin.
 *
 * Får Wee:s prefix så att den aldrig krockar med samma maskinmodell på Nordic
 * Wellness — Life Fitness-koderna pekar ut modellen, inte den enskilda
 * maskinen, och skulle annars vara identiska på båda gymmen.
 */
export function weeQrKey(raw: string): string {
  const key = normalizeQr(raw);
  return key ? `${PREFIX}${key}` : "";
}

/** Nyckel för en maskin utan QR-kod. Unik, och krockar aldrig med en riktig kod. */
export function weeManualKey(): string {
  return `${MANUAL}${newId()}`;
}

export function hasQr(machine: Machine): boolean {
  return machine.qrKey.startsWith(PREFIX) && !machine.qrKey.startsWith(MANUAL);
}

export function hasNfc(machine: Machine): boolean {
  return Boolean(machine.nfcKey);
}

/* ------------------------------------------------------------ taggläge */

export type TagMode = "qr" | "nfc" | "both" | "none";

export const TAG_MODES: TagMode[] = ["qr", "nfc", "both", "none"];

export const TAG_MODE_LABELS: Record<TagMode, string> = {
  qr: "QR-kod",
  nfc: "NFC-tagg",
  both: "Båda",
  none: "Ingen",
};

export const usesQr = (mode: TagMode) => mode === "qr" || mode === "both";
export const usesNfc = (mode: TagMode) => mode === "nfc" || mode === "both";

export function tagModeOf(machine: Machine): TagMode {
  const qr = hasQr(machine);
  const nfc = hasNfc(machine);
  return qr && nfc ? "both" : qr ? "qr" : nfc ? "nfc" : "none";
}

/* ------------------------------------------------------------- uppslag */

export async function weeMachines(): Promise<Machine[]> {
  return (await listMachines()).filter((m) => m.gymId === WEE.id);
}

export async function findWeeMachineByQr(raw: string): Promise<Machine | undefined> {
  const key = weeQrKey(raw);
  if (!key) return undefined;
  return (await weeMachines()).find((m) => m.qrKey === key);
}

export async function findWeeMachineByNfc(
  nfcKey: string,
): Promise<Machine | undefined> {
  if (!nfcKey) return undefined;
  return (await weeMachines()).find((m) => m.nfcKey === nfcKey);
}

/** En kod som just lästs: QR-kodens text, eller NFC-taggens nyckel. */
export type ScannedTag = { kind: "qr"; raw: string } | { kind: "nfc"; key: string };

/**
 * Kopplar en okänd kod till en maskin som redan finns.
 *
 * Händer när en maskin lades till utan tagg och koden hittas senare, eller
 * när en tagg byts ut. En NFC-tagg släpps från maskinen som hade den förut.
 */
export async function linkTag(machine: Machine, tag: ScannedTag): Promise<Machine> {
  if (tag.kind === "qr") {
    return saveMachine({ ...machine, qrKey: weeQrKey(tag.raw), qrRaw: tag.raw.trim() });
  }
  const saved = await saveMachine({ ...machine, nfcKey: tag.key });
  await releaseNfcKey(machine.gymId, tag.key, machine.id);
  return saved;
}

/* --------------------------------------------------------- taggarnas länk */

/**
 * Ett nytt tagg-id.
 *
 * Åtta tecken håller länken kort nog för de minsta NFC-klistermärkena
 * (NTAG213 rymmer runt 130 tecken), med god marginal mot krockar på ett gym
 * med ett par hundra maskiner.
 */
export function newTagId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join("");
}

/**
 * Länken som ska ligga i NFC-taggen.
 *
 * En iPhone kan inte läsa NFC från en webbsida. Däremot öppnar den en länk
 * som ligger i en tagg, och Genvägar kan öppna en länk när man håller
 * telefonen mot vilken tagg som helst. Båda vägarna landar här, på en sida
 * som slår upp maskinen och öppnar den.
 */
export function tagUrl(tagId: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return `${window.location.origin}${base}/wee/t/?k=${encodeURIComponent(tagId)}`;
}

/** Tagg-id:t ur en länk som lästs från en tagg, eller null om det inte är vår. */
export function tagIdFromUrl(text: string): string | null {
  try {
    const url = new URL(text.trim());
    if (!/\/wee\/t\/?$/.test(url.pathname)) return null;
    return url.searchParams.get("k");
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------- Web NFC */

/*
 * Web NFC finns bara i Chrome på Android. TypeScript saknar typerna, så det
 * lilla som används beskrivs här.
 */
interface NdefRecord {
  recordType: string;
  data?: DataView;
}
interface NdefReadingEvent extends Event {
  serialNumber: string;
  message: { records: NdefRecord[] };
}
interface NdefReader extends EventTarget {
  scan(options?: { signal?: AbortSignal }): Promise<void>;
  write(
    message: { records: { recordType: string; data: string }[] },
    options?: { signal?: AbortSignal },
  ): Promise<void>;
  onreading: ((event: NdefReadingEvent) => void) | null;
  onreadingerror: ((event: Event) => void) | null;
}
type NdefReaderCtor = new () => NdefReader;

function ndefReader(): NdefReaderCtor | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { NDEFReader?: NdefReaderCtor }).NDEFReader ?? null;
}

/** Sant när telefonen kan läsa NFC direkt i appen (Chrome på Android). */
export function nfcSupported(): boolean {
  return ndefReader() !== null;
}

/**
 * Läser en NFC-tagg.
 *
 * Har taggen redan appens länk används id:t i den, annars taggens
 * serienummer. Serienumret fungerar på alla taggar, även gymmets egna som
 * inte går att skriva till.
 */
export function readNfcTag(signal: AbortSignal): Promise<string> {
  const Reader = ndefReader();
  if (!Reader) {
    return Promise.reject(new Error("Den här telefonen kan inte läsa NFC i appen."));
  }
  return new Promise((resolve, reject) => {
    const reader = new Reader();
    reader.onreading = (event) => {
      for (const record of event.message.records) {
        if (record.recordType !== "url" && record.recordType !== "absolute-url") {
          continue;
        }
        const text = record.data ? new TextDecoder().decode(record.data) : "";
        const tagId = tagIdFromUrl(text);
        if (tagId) {
          resolve(tagId);
          return;
        }
      }
      if (event.serialNumber) {
        resolve(`uid:${event.serialNumber.toLowerCase()}`);
      } else {
        reject(new Error("Taggen gick att läsa men saknar serienummer."));
      }
    };
    reader.onreadingerror = () =>
      reject(new Error("Kunde inte läsa taggen. Håll telefonen stilla mot den."));
    reader.scan({ signal }).catch(reject);
  });
}

/** Skriver appens länk till en tagg (Chrome på Android). */
export async function writeNfcLink(url: string, signal: AbortSignal): Promise<void> {
  const Reader = ndefReader();
  if (!Reader) throw new Error("Den här telefonen kan inte skriva NFC i appen.");
  await new Reader().write({ records: [{ recordType: "url", data: url }] }, { signal });
}
