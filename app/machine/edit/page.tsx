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
import { deleteMachine, releaseNfcKey, saveMachine } from "@/lib/db";
import { WEE_GYM_ID } from "@/lib/gyms";
import { useData } from "@/lib/useData";
import {
  hasQr,
  tagModeOf,
  usesNfc,
  usesQr,
  weeManualKey,
  weeQrKey,
  type TagMode,
} from "@/lib/wee";
import {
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

export default function EditMachinePage() {
  return (
    <Suspense fallback={<Spinner />}>
      <EditMachineForm />
    </Suspense>
  );
}

function EditMachineForm() {
  const router = useRouter();
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const { data, loading, error } = useData();
  const machine = data.machines.find((m) => m.id === id);

  const [name, setName] = useState("");
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>("Bröst");
  const [type, setType] = useState<MachineType>("strength");
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [plates, setPlates] = useState<number[]>([]);
  const [weightStep, setWeightStep] = useState(2.5);
  const [targetSets, setTargetSets] = useState(3);
  const [note, setNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [ready, setReady] = useState(false);
  const [tagMode, setTagMode] = useState<TagMode>("none");
  const [weeQr, setWeeQr] = useState("");
  const [nfcKey, setNfcKey] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const onWee = machine?.gymId === WEE_GYM_ID;

  useEffect(() => {
    if (!machine || ready) return;
    setName(machine.name);
    setMuscleGroup(machine.muscleGroup);
    setType(machine.type);
    setMetrics(machine.metrics);
    setPlates(machine.plateOptions);
    setWeightStep(machine.weightStep);
    setTargetSets(machine.targetSets ?? 3);
    setNote(machine.note ?? "");
    setTagMode(tagModeOf(machine));
    setWeeQr(machine.qrRaw);
    setNfcKey(machine.nfcKey ?? "");
    setReady(true);
  }, [machine, data.gyms, ready]);

  if (loading || error) return <Spinner error={error} />;
  if (!machine) {
    return (
      <div>
        <PageHeader title="Maskinen hittades inte" />
      </div>
    );
  }

  const setCount = data.sets.filter((s) => s.machineId === machine.id).length;

  /**
   * QR- och NFC-nycklarna för en Wee-maskin efter ändringen.
   *
   * Tas QR-koden bort får maskinen en egen nyckel utan kod, så att den gamla
   * koden går att koppla till en annan maskin.
   */
  function weeKeys(current: NonNullable<typeof machine>) {
    const qr = usesQr(tagMode);
    const qrKey = qr
      ? weeQrKey(weeQr)
      : hasQr(current)
        ? weeManualKey()
        : current.qrKey;
    return {
      qrKey,
      qrRaw: qr ? weeQr.trim() : "",
      nfcKey: usesNfc(tagMode) && nfcKey ? nfcKey : undefined,
    };
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!machine) return;
    if (onWee && usesQr(tagMode) && !weeQr.trim()) {
      setSaveError("Skanna maskinens QR-kod först, eller välj ett annat läge.");
      return;
    }
    setSaveError(null);
    const tags = onWee ? weeKeys(machine) : null;
    try {
      await saveMachine({
        ...machine,
        ...(tags ?? {}),
        name: name.trim(),
        muscleGroup,
        type,
        metrics,
        plateOptions: [...plates].sort((a, b) => a - b),
        weightStep,
        targetSets,
        note: note.trim() || undefined,
      });
    } catch (e) {
      setSaveError(
        e instanceof Error && e.name === "ConstraintError"
          ? "Den här QR-koden är redan kopplad till en annan maskin på Wee."
          : "Kunde inte spara ändringarna. Försök igen.",
      );
      return;
    }
    if (tags?.nfcKey) await releaseNfcKey(machine.gymId, tags.nfcKey, machine.id);
    router.replace(`/machine?id=${machine.id}`);
  }

  return (
    <form onSubmit={handleSave} className="pb-6">
      <PageHeader title="Redigera maskin" subtitle={machine.name} />

      <div className="space-y-4">
        <Field label="Maskinnamn">
          <TextInput
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </Field>

        <Field label="Maskintyp">
          <Select value={type} onChange={(e) => setType(e.target.value as MachineType)}>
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
              onClick={() =>
                setMetrics((c) =>
                  active ? c.filter((m) => m !== metric) : [...c, metric],
                )
              }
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
          <SectionTitle>Extra viktplattor</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {PLATE_PRESETS.map((plate) => {
              const active = plates.includes(plate);
              return (
                <button
                  key={plate}
                  type="button"
                  onClick={() =>
                    setPlates((c) =>
                      active ? c.filter((p) => p !== plate) : [...c, plate],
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
          <Field label="Viktsteg">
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
          hint="Visas som “Set 2 av 3” när du loggar."
        >
          <Stepper value={targetSets} onChange={setTargetSets} min={1} max={20} />
        </Field>
      </div>

      <div className="mt-5">
        <Field
          label="Anteckning"
          hint="Inställningar du behöver komma ihåg. Visas när du loggar."
        >
          <TextArea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="T.ex. sits 4, ryggstöd 2, greppet inåt"
          />
        </Field>
      </div>

      {onWee && (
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

      {saveError && (
        <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-400">
          {saveError}
        </p>
      )}

      <Button type="submit" size="lg" className="mt-6 w-full">
        Spara ändringar
      </Button>

      <SectionTitle>Ta bort</SectionTitle>
      {confirmDelete ? (
        <div className="card p-4">
          <p className="text-sm text-muted">
            Maskinen och dess {setCount} loggade set tas bort permanent. Det går
            inte att ångra.
          </p>
          <div className="mt-3 flex gap-2">
            <Button
              variant="danger"
              className="flex-1"
              onClick={async () => {
                await deleteMachine(machine.id);
                router.replace(onWee ? "/wee" : "/settings");
              }}
            >
              Ja, ta bort
            </Button>
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setConfirmDelete(false)}
            >
              Avbryt
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="danger"
          className="w-full"
          onClick={() => setConfirmDelete(true)}
        >
          Ta bort maskin
        </Button>
      )}
    </form>
  );
}
