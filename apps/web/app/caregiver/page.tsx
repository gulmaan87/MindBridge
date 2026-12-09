import { redirect } from "next/navigation";

import { AppHeader } from "@/components/AppHeader";
import { CaregiverDashboardPanel } from "@/components/CaregiverDashboardPanel";
import {
  fetchAdaptationSummary,
  fetchCurrentUser,
  fetchDashboardOverview,
  fetchPlayerModel,
  fetchSafetyEvents,
  listConsents,
  listGameSessions,
  listMemories,
  listRelationships,
} from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";

export type CaregiverView =
  | "overview"
  | "verification"
  | "progress"
  | "safety"
  | "settings";

function normalizeCaregiverView(raw?: string): CaregiverView {
  if (
    raw === "verification" ||
    raw === "progress" ||
    raw === "safety" ||
    raw === "settings"
  ) {
    return raw;
  }
  return "overview";
}

export default async function CaregiverPage({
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
  const role = profile?.profile_type ?? user.roles[0] ?? "CAREGIVER";
  const initialView = normalizeCaregiverView(searchParams?.view);

  const [relRes, consentRes] = await Promise.all([
    listRelationships(token),
    listConsents(token),
  ]);
  const relationships = relRes.ok ? relRes.data : [];
  const firstDependent = relationships.find(
    (r) => r.related_user_id === user.id && r.status === "ACTIVE"
  );
  const subjectId = firstDependent?.subject_user_id ?? user.id;

  const [memRes, pmRes, sessRes, ovRes, safeRes, adaptRes] = await Promise.all([
    listMemories(token, { owner_user_id: subjectId, page_size: 50 }),
    fetchPlayerModel(token, subjectId),
    listGameSessions(token, subjectId),
    fetchDashboardOverview(token, subjectId),
    fetchSafetyEvents(token, subjectId, 25),
    fetchAdaptationSummary(token, subjectId),
  ]);

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        userEmail={user.email}
        userRole={role}
        userRoles={user.roles}
        currentView={initialView}
      />
      <div className="container flex-1 py-6 sm:py-8">
        <CaregiverDashboardPanel
          caregiverId={user.id}
          caregiverEmail={user.email}
          displayName={profile?.display_name ?? user.email}
          initialView={initialView}
          initialRelationships={relationships}
          initialConsents={consentRes.ok ? consentRes.data : []}
          initialOwnMemories={memRes.ok ? memRes.data.items : []}
          initialPlayerModel={pmRes.ok ? pmRes.data : null}
          initialSessions={sessRes.ok ? sessRes.data : []}
          initialOverview={ovRes.ok ? ovRes.data : null}
          initialSafetyEvents={safeRes.ok ? safeRes.data.items : []}
          initialSafetyForbidden={!safeRes.ok && safeRes.status === 403}
          initialAdaptation={adaptRes.ok ? adaptRes.data : null}
        />
      </div>
    </div>
  );
}
