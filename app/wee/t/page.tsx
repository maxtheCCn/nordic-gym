"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { UnknownTag } from "@/components/UnknownTag";
import { WeeGate } from "@/components/WeeGate";
import { EmptyState, LinkButton, PageHeader, Spinner } from "@/components/ui";
import { syncNow } from "@/lib/sync";
import { syncConfigured } from "@/lib/supabase";
import { findWeeMachineByNfc } from "@/lib/wee";

/**
 * Hit leder länken i en NFC-tagg på Wee: /wee/t/?k=<tagg-id>.
 *
 * Håller man en iPhone mot taggen öppnas länken, och sidan går direkt vidare
 * till maskinen. En okänd tagg kan kopplas till en maskin på plats.
 */
export default function TagPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <WeeGate>
        <TagLookup />
      </WeeGate>
    </Suspense>
  );
}

function TagLookup() {
  const router = useRouter();
  const params = useSearchParams();
  const tagId = params.get("k") ?? "";
  const [state, setState] = useState<"letar" | "okänd">("letar");

  useEffect(() => {
    if (!tagId) return;
    let cancelled = false;
    void (async () => {
      let machine = await findWeeMachineByNfc(tagId);

      /*
       * Länken öppnas i Safari, som har sin egen lagring skild från appen på
       * hemskärmen. Är Safari nyss inloggat har synken kanske inte hunnit
       * hämta maskinerna än — då synkas det en gång innan taggen räknas som
       * okänd, så att den inte kopplas om i onödan.
       */
      if (!machine && syncConfigured) {
        try {
          await syncNow();
          machine = await findWeeMachineByNfc(tagId);
        } catch {
          // Offline. Det som finns lokalt får räcka.
        }
      }

      if (cancelled) return;
      if (machine) router.replace(`/machine?id=${machine.id}`);
      else setState("okänd");
    })();
    return () => {
      cancelled = true;
    };
  }, [tagId, router]);

  if (!tagId) {
    return (
      <div>
        <PageHeader title="Tom länk" />
        <EmptyState
          title="Länken saknar tagg-id"
          body="Kopiera länken på nytt från maskinen på Wee-sidan och skriv den till taggen igen."
          action={
            <LinkButton href="/wee" variant="primary">
              Till Wee
            </LinkButton>
          }
        />
      </div>
    );
  }

  if (state === "letar") return <Spinner label="Öppnar maskinen…" />;

  return <UnknownTag tag={{ kind: "nfc", key: tagId }} />;
}
