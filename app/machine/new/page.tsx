"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  Button,
  Field,
  PageHeader,
  SectionTitle,
  Select,
  Spinner,
  Stepper,
  TextArea,
  TextInput,
} from "@/components/ui";
import { TagPicker } from "@/components/TagPicker";
import {
  currentGym,
  newId,
  normalizeQr,
  releaseNfcKey,
  saveMachine,
  weeGym,
} from "@/lib/db";
import { WEE } from "@/lib/gyms";
import { useData } from "@/lib/useData";
import {
  usesNfc,
  usesQr,
  weeManualKey,
  weeQrKey,
  type TagMode,
} from "@/lib/wee";
import {
  DEFAULT_METRICS,
  MACHINE_TYPE_LABELS,
  MUSCLE_GROUPS,
  type MachineType,
  type Metric,
  type MuscleGroup,
} from "@/lib/types";

const METRIC_LABELS: Record<Metric, string> = {
  weight: "Vikt",
  extraPlate: "Extra viktplatta",
  reps: "Repetitioner",
  time: "Tid",
  speed: "Hastighet",
  distance: "Distans",
  incline: "Lutning",
};

const PLATE_PRESETS = [1.25, 2.5, 3.75, 5, 10];

export default function NewMachinePage() {
  return (
    <Suspense fallback={<Spinner />}>
      <NewMachineForm />
    </Suspense>
  );
}

function NewMachineForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qrRaw = params.get("qr") ?? "";
  /*
   * Namnet kommer med från ett rekommenderat pass. Då vet vi redan vad
   * maskinen ska heta, och namnet måste stämma exakt för att passets rad ska
   * hitta den — låt inte användaren gissa sig till det.
   */
  const suggestedName = params.get("name") ?? "";
  /*
   * Maskinen hör till Wee. Då kan den kännas igen på QR-kod, NFC-tagg, båda
   * eller ingetdera, och sparas på Wee i stället för på det vanliga gymmet.
   */
  const forWee = params.get("gym") === WEE.key;
  const nfcParam = params.get("nfc") ?? "";
  const { data, loading, error: dataError } = useData();

  const [tagMode, setTagMode] = useState<TagMode>(
    qrRaw && nfcParam ? "both" : qrRaw ? "qr" : nfcParam ? "nfc" : "none",
  );
  const [weeQr, setWeeQr] = useState(qrRaw);
  const [nfcKey, setNfcKey] = useState(nfcParam);

  const [name, setName] = useState(suggestedName);
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>("Bröst");
  const [type, setType] = useState<MachineType>("strength");
  const [metrics, setMetrics] = useState<Metric[]>(DEFAULT_METRICS.strength);
  const [plates, setPlates] = useState<number[]>([2.5, 3.75, 5]);
  const [weightStep, setWeightStep] = useState(2.5);
  const [targetSets, setTargetSets] = useState(3);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function changeType(next: MachineType) {
    setType(next);
    setMetrics(DEFAULT_METRICS[next]);
    if (next === "cardio") setMuscleGroup("Kondition");
  }

  function toggleMetric(metric: Metric) {
    setMetrics((current) =>
      current.includes(metric)
        ? current.filter((m) => m !== metric)
        : [...current, metric],
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (forWee && usesQr(tagMode) && !weeQr.trim()) {
      setError("Skanna maskinens QR-kod först, eller välj ett annat läge.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (forWee) {
        const gym = await weeGym();
        const tag = usesNfc(tagMode) ? nfcKey : "";
        const machine = await saveMachine({
          qrKey: usesQr(tagMode) ? weeQrKey(weeQr) : weeManualKey(),
          qrRaw: usesQr(tagMode) ? weeQr.trim() : "",
          nfcKey: tag || undefined,
          gymId: gym.id,
          name: name.trim(),
          muscleGroup,
          type,
          metrics,
          plateOptions: [...plates].sort((a, b) => a - b),
          weightStep,
          targetSets,
          note: note.trim() || undefined,
        });
        await releaseNfcKey(gym.id, tag, machine.id);
        router.replace(`/machine?id=${machine.id}`);
        return;
      }

      const gym = await currentGym();
      const machine = await saveMachine({
        /*
         * Maskiner utan QR-kod får en egen nyckel. Den måste vara unik
         * eftersom qrKey har ett unikt index, och den får aldrig krocka med en
         * riktig kod — därav prefixet. Tidigare kördes strängen genom
         * URL-tolkning, vilket fungerade av en slump snarare än av avsikt.
         */
        qrKey: normalizeQr(qrRaw) || `manuell:${newId()}`,
        qrRaw,
        gymId: gym.id,
        name: name.trim(),
        muscleGroup,
        type,
        metrics,
        plateOptions: [...plates].sort((a, b) => a - b),
        weightStep,
        targetSets,
        note: note.trim() || undefined,
      });
      router.replace(`/machine?id=${machine.id}`);
    } catch (e) {
      setSaving(false);
      setError(
        e instanceof Error && e.name === "ConstraintError"
          ? forWee
            ? "Den här QR-koden är redan kopplad till en annan maskin på Wee."
            : "Den här QR-koden är redan kopplad till en annan maskin."
          : "Kunde inte spara maskinen. Försök igen.",
      );
    }
  }

  if (loading || dataError) return <Spinner error={dataError} />;

  return (
    <form onSubmit={handleSave} className="pb-6">
      <PageHeader
        title={forWee ? "Ny maskin på Wee" : "Ny maskin"}
        subtitle={
          forWee
            ? `${WEE.address}. Fyll i maskinen en gång så känns den igen sedan.`
            : suggestedName
            ? `Från ditt pass. Kontrollera att namnet stämmer med maskinen.`
            : qrRaw
              ? "Koden är okänd — fyll i maskinen en gång så känns den igen sedan"
              : "För löpband, bänkar och annat utan QR-kod. Du hittar den sedan under Välj maskin."
        }
      />

      <div className="space-y-4">
        <Field label="Maskinnamn">
          <TextInput
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Triceps Extension"
            autoFocus
            required
          />
        </Field>

        <Field label="Maskintyp">
          <Select
            value={type}
            onChange={(e) => changeType(e.target.value as MachineType)}
          >
            {Object.entries(MACHINE_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Muskelgrupp">
          <Select
            value={muscleGroup}
            onChange={(e) => setMuscleGroup(e.target.value as MuscleGroup)}
          >
            {MUSCLE_GROUPS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <SectionTitle>Vad ska loggas?</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(METRIC_LABELS) as Metric[]).map((metric) => {
          const active = metrics.includes(metric);
          return (
            <button
              key={metric}
              type="button"
              onClick={() => toggleMetric(metric)}
              className={`tap rounded-xl border px-4 text-[15px] font-semibold ${
                active
                  ? "border-brand bg-brand/15 text-brand"
                  : "border-line bg-surface-2 text-white"
              }`}
            >
              {METRIC_LABELS[metric]}
            </button>
          );
        })}
      </div>

      {metrics.includes("extraPlate") && (
        <>
          <SectionTitle>Extra viktplattor på maskinen</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {PLATE_PRESETS.map((plate) => {
              const active = plates.includes(plate);
              return (
                <button
                  key={plate}
                  type="button"
                  onClick={() =>
                    setPlates((current) =>
                      active
                        ? current.filter((p) => p !== plate)
                        : [...current, plate],
                    )
                  }
                  className={`tap rounded-xl border px-4 text-[15px] font-semibold tabular-nums ${
                    active
                      ? "border-brand bg-brand/15 text-brand"
                      : "border-line bg-surface-2 text-white"
                  }`}
                >
                  +{String(plate).replace(".", ",")} kg
                </button>
              );
            })}
          </div>
        </>
      )}

      {metrics.includes("weight") && (
        <div className="mt-5">
          <Field
            label="Viktsteg"
            hint="Hur mycket vikten ändras per hål i stacken. Styr +/- knapparna."
          >
            <Select
              value={weightStep}
              onChange={(e) => setWeightStep(Number(e.target.value))}
            >
              {[1, 1.25, 2.5, 5].map((step) => (
                <option key={step} value={step}>
                  {String(step).replace(".", ",")} kg
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}

      <div className="mt-5">
        <Field
          label="Antal set du brukar köra"
          hint="Visas som “Set 2 av 3” när du loggar. Går att ändra när som helst."
        >
          <Stepper value={targetSets} onChange={setTargetSets} min={1} max={20} />
        </Field>
      </div>

      <div className="mt-5">
        <Field
          label="Anteckning"
          hint="Inställningar du behöver komma ihåg — sitthöjd, hålläge, greppbredd. Visas när du loggar."
        >
          <TextArea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="T.ex. sits 4, ryggstöd 2, greppet inåt"
          />
        </Field>
      </div>

      {forWee && (
        <>
          <SectionTitle>Så känns maskinen igen</SectionTitle>
          <TagPicker
            mode={tagMode}
            onMode={setTagMode}
            qrRaw={weeQr}
            onQrRaw={setWeeQr}
            nfcKey={nfcKey}
            onNfcKey={setNfcKey}
          />
        </>
      )}

      {qrRaw && !forWee && (
        <p className="mt-5 break-all rounded-xl border border-line bg-surface px-3.5 py-3 text-xs text-muted">
          <span className="font-semibold text-white">QR-kod:</span> {qrRaw}
        </p>
      )}

      {error && (
        <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-400">
          {error}
        </p>
      )}

      <Button
        type="submit"
        size="lg"
        className="mt-6 w-full"
        disabled={saving || !name.trim()}
      >
        {saving ? "Sparar…" : "Spara maskin"}
      </Button>
    </form>
  );
}
