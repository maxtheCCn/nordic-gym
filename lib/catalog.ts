"use client";

import { currentGym, knownQrKeys, listMachines, saveMachine } from "./db";
import { inMainGym } from "./gyms";
import { supabase } from "./supabase";
import type { Machine, MachineType, Metric, MuscleGroup } from "./types";

/** En maskin i den gemensamma parken, som den ser ut på servern. */
export interface SharedMachine {
  id: string;
  qr_key: string;
  qr_raw: string | null;
  name: string;
  muscle_group: string;
  type: string;
  metrics: Metric[];
  plate_options: number[];
  weight_step: number;
  target_sets: number | null;
  note: string | null;
  image_path: string | null;
  updated_at: number;
}

export async function fetchCatalog(): Promise<SharedMachine[]> {
  const client = supabase();
  if (!client) return [];
  const { data, error } = await client
    .from("shared_machines")
    .select("*")
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []) as SharedMachine[];
}

/**
 * Hämtar hem den gemensamma parken till den egna loggen.
 *
 * Maskiner man redan har rörs inte — varken namn, inställningar eller
 * historik. Det som saknas läggs till, matchat på QR-nyckeln, så att en maskin
 * man själv skannat inte får en dubblett från katalogen. En maskin man tagit
 * bort läggs inte tillbaka.
 *
 * Katalogen hör till det vanliga gymmet. Namnen jämförs bara mot det, så att
 * en maskin med samma namn på Wee inte hindrar att den kommer med.
 */
export async function pullCatalog(): Promise<number> {
  const shared = await fetchCatalog();
  if (shared.length === 0) return 0;

  const mine = (await listMachines()).filter(inMainGym);
  const gym = await currentGym();
  const keys = await knownQrKeys();
  const names = new Set(mine.map((m) => m.name.trim().toLowerCase()));

  let added = 0;
  for (const s of shared) {
    if (keys.has(s.qr_key) || names.has(s.name.trim().toLowerCase())) continue;
    await saveMachine({
      qrKey: s.qr_key,
      qrRaw: s.qr_raw ?? "",
      gymId: gym.id,
      name: s.name,
      muscleGroup: s.muscle_group as MuscleGroup,
      type: s.type as MachineType,
      metrics: s.metrics,
      plateOptions: s.plate_options,
      weightStep: s.weight_step,
      targetSets: s.target_sets ?? 3,
      note: s.note ?? undefined,
      imagePath: s.image_path ?? undefined,
      deletedAt: null,
    });
    keys.add(s.qr_key);
    names.add(s.name.trim().toLowerCase());
    added++;
  }
  return added;
}

/**
 * Publicerar de egna maskinerna till den gemensamma parken.
 *
 * Bara administratörer släpps igenom av databasen. Maskiner som redan finns
 * skrivs över med den publicerande versionen — det är så en admin rättar ett
 * namn eller en inställning för alla.
 */
export async function publishMachines(machines: Machine[]): Promise<number> {
  const client = supabase();
  if (!client) throw new Error("Inte inloggad.");

  // Maskiner på separata gym som Wee delas aldrig — de är bara för admin.
  const rows = machines.filter(inMainGym).map((m) => ({
    id: m.qrKey,
    qr_key: m.qrKey,
    qr_raw: m.qrRaw || null,
    name: m.name,
    muscle_group: m.muscleGroup,
    type: m.type,
    metrics: m.metrics,
    plate_options: m.plateOptions,
    weight_step: m.weightStep,
    target_sets: m.targetSets ?? 3,
    note: m.note ?? null,
    updated_at: Date.now(),
  }));

  const { error } = await client
    .from("shared_machines")
    .upsert(rows, { onConflict: "qr_key" });
  if (error) throw new Error(error.message);
  return rows.length;
}

/**
 * Letar upp en enskild maskin i den gemensamma parken och lägger den i den
 * egna loggen.
 *
 * Används när en skanning inte hittar maskinen lokalt. Utan det här hamnar
 * den som skannar en maskin som lagts till i katalogen efter hens senaste
 * synk i registreringsformuläret — trots att allt redan är ifyllt på servern.
 */
export async function adoptFromCatalog(
  qrKey: string,
): Promise<Machine | null> {
  const client = supabase();
  if (!client || !qrKey) return null;

  const { data, error } = await client
    .from("shared_machines")
    .select("*")
    .eq("qr_key", qrKey)
    .maybeSingle();
  if (error || !data) return null;

  const s = data as SharedMachine;
  const gym = await currentGym();
  return saveMachine({
    qrKey: s.qr_key,
    qrRaw: s.qr_raw ?? "",
    gymId: gym.id,
    name: s.name,
    muscleGroup: s.muscle_group as MuscleGroup,
    type: s.type as MachineType,
    metrics: s.metrics,
    plateOptions: s.plate_options,
    weightStep: s.weight_step,
    targetSets: s.target_sets ?? 3,
    note: s.note ?? undefined,
    imagePath: s.image_path ?? undefined,
    deletedAt: null,
  });
}

export async function removeFromCatalog(qrKey: string): Promise<void> {
  const client = supabase();
  if (!client) return;
  const { error } = await client
    .from("shared_machines")
    .delete()
    .eq("qr_key", qrKey);
  if (error) throw new Error(error.message);
}

/** Publik adress till en maskinbild. */
export function machineImageUrl(path: string | null | undefined): string | null {
  const client = supabase();
  if (!client || !path) return null;
  return client.storage.from("machine-images").getPublicUrl(path).data.publicUrl;
}

/**
 * Laddar upp en maskinbild.
 *
 * Krymps till 800 pixlar innan den lämnar telefonen. En kamerabild är flera
 * megabyte och visas i en ruta på ett par hundra pixlar — utan nedskalningen
 * skulle katalogen bli tung att ladda på mobildata.
 */
export async function uploadMachineImage(
  qrKey: string,
  blob: Blob,
): Promise<string> {
  const client = supabase();
  if (!client) throw new Error("Inte inloggad.");

  const safe = qrKey.replace(/[^a-zA-Z0-9._-]+/g, "_");
  const path = `${safe}.jpg`;
  const { error } = await client.storage
    .from("machine-images")
    .upload(path, blob, { upsert: true, contentType: "image/jpeg" });
  if (error) throw new Error(error.message);

  const { error: linkError } = await client
    .from("shared_machines")
    .update({ image_path: path, updated_at: Date.now() })
    .eq("qr_key", qrKey);
  if (linkError) throw new Error(linkError.message);

  return path;
}
