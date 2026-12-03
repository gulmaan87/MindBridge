import { redirect } from "next/navigation";

import { AppHeader } from "@/components/AppHeader";
import { ElderAssistantPanel } from "@/components/ElderAssistantPanel";
import {
  fetchAssistantHealth,
  fetchCurrentUser,
  listConsents,
  listMemories,
  listRelationships,
} from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";
import type { ProfileType } from "@/types/api";

export default async function ElderPage() {
  const token = getAccessToken();
  if (!token) {
    redirect("/login");
  }

  const meRes = await fetchCurrentUser(token);
  if (!meRes.ok) {
    redirect("/login");
  }

  const [memRes, consentRes, relRes, healthRes] = await Promise.all([
    listMemories(token, { page_size: 50 }),
    listConsents(token),
    listRelationships(token),
    fetchAssistantHealth(),
  ]);

  const user = meRes.data;
  const profile = user.profiles[0];
  const role = (profile?.profile_type ?? user.roles[0] ?? "ELDER") as ProfileType;

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader userEmail={user.email} userRole={role} />
      <div className="container flex-1 py-8">
        <ElderAssistantPanel
          userId={user.id}
          displayName={profile?.display_name ?? user.email}
          userRole={role}
          initialMemories={memRes.ok ? memRes.data.items : []}
          initialConsents={consentRes.ok ? consentRes.data : []}
          initialRelationships={relRes.ok ? relRes.data : []}
          assistantHealth={healthRes.ok ? healthRes.data : null}
        />
      </div>
    </div>
  );
}
