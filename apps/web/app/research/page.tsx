import { redirect } from "next/navigation";

import { AppHeader } from "@/components/AppHeader";
import { ResearchExportPanel } from "@/components/ResearchExportPanel";
import {
  fetchApiHealth,
  fetchAssistantHealth,
  fetchCurrentUser,
  fetchReadiness,
  fetchResearchDatasets,
} from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";

export type ResearchView =
  | "overview"
  | "explorer"
  | "evaluation"
  | "diagnostics"
  | "settings";

function normalizeResearchView(raw?: string): ResearchView {
  if (
    raw === "explorer" ||
    raw === "evaluation" ||
    raw === "diagnostics" ||
    raw === "settings"
  ) {
    return raw;
  }
  return "overview";
}

export default async function ResearchPage({
  searchParams,
}: {
  searchParams?: { view?: string };
}) {
  const token = getAccessToken();
  if (!token) {
    redirect("/login");
  }

  const meRes = await fetchCurrentUser(token);
  if (!meRes.ok) {
    redirect("/login");
  }

  const user = meRes.data;
  const profile = user.profiles[0];
  const role = profile?.profile_type ?? user.roles[0] ?? "USER";
  const initialView = normalizeResearchView(searchParams?.view);

  const [catalogRes, readinessRes, apiHealthRes, assistantHealthRes] =
    await Promise.all([
      fetchResearchDatasets(token),
      fetchReadiness(),
      fetchApiHealth(),
      fetchAssistantHealth(),
    ]);

  const forbidden = !catalogRes.ok && catalogRes.status === 403;

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        userEmail={user.email}
        userRole={role}
        userRoles={user.roles}
        currentView={initialView}
      />
      <div className="container flex-1 py-6 sm:py-8">
        <ResearchExportPanel
          userEmail={user.email}
          userRole={role}
          initialView={initialView}
          initialCatalog={catalogRes.ok ? catalogRes.data : null}
          forbidden={forbidden}
          readiness={!forbidden && readinessRes.ok ? readinessRes.data : null}
          apiHealth={!forbidden && apiHealthRes.ok ? apiHealthRes.data : null}
          assistantHealth={
            !forbidden && assistantHealthRes.ok
              ? assistantHealthRes.data
              : null
          }
        />
      </div>
    </div>
  );
}
