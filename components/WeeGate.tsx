"use client";

import { useAdmin } from "@/lib/admin";
import { EmptyState, LinkButton, PageHeader, Spinner } from "./ui";

/** Släpper bara in administratören på Wee-sidorna. */
export function WeeGate({ children }: { children: React.ReactNode }) {
  const admin = useAdmin();

  if (admin === null) return <Spinner />;

  if (!admin) {
    return (
      <div>
        <PageHeader title="Wee" />
        <EmptyState
          title="Bara för admin"
          body="Den här delen av appen är bara öppen för administratören."
          action={
            <LinkButton href="/" variant="primary">
              Till startsidan
            </LinkButton>
          }
        />
      </div>
    );
  }

  return <>{children}</>;
}
