import { redirect } from "next/navigation";

import { AppHeader } from "@/components/AppHeader";
import { CaregiverDashboardPanel } from "@/components/CaregiverDashboardPanel";
import {
  fetchCurrentUser,
  fetchDashboardOverview,
  fetchPlayerModel,
  fetchSafetyEvents,
  listGameSessions,
  listMemories,
  listRelationships,
} from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";

export default async function CaregiverPage() {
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

  const relRes = await listRelationships(token);
  const relationships = relRes.ok ? relRes.data : [];
  const firstDependent = relationships.find(
    (r) => r.related_user_id === user.id && r.status === "ACTIVE"
  );
  const subjectId = firstDependent?.subject_user_id ?? user.id;

  const [memRes, pmRes, sessRes, ovRes, safeRes] = await Promise.all([
    listMemories(token, { owner_user_id: subjectId, page_size: 50 }),
    fetchPlayerModel(token, subjectId),
    listGameSessions(token, subjectId),
    fetchDashboardOverview(token, subjectId),
    fetchSafetyEvents(token, subjectId, 20),
  ]);

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader userEmail={user.email} userRole={role} />
      <div className="container flex-1 py-8">
        <CaregiverDashboardPanel
          caregiverId={user.id}
          displayName={profile?.display_name ?? user.email}
          initialRelationships={relationships}
          initialOwnMemories={memRes.ok ? memRes.data.items : []}
          initialPlayerModel={pmRes.ok ? pmRes.data : null}
          initialSessions={sessRes.ok ? sessRes.data : []}
          initialOverview={ovRes.ok ? ovRes.data : null}
          initialSafetyEvents={safeRes.ok ? safeRes.data.items : []}
          initialSafetyForbidden={!safeRes.ok && safeRes.status === 403}
        />
      </div>
    </div>
  );
}
