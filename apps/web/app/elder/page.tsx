import { redirect } from "next/navigation";

import { AppHeader } from "@/components/AppHeader";
import { ElderAssistantPanel } from "@/components/ElderAssistantPanel";
import {
  fetchCurrentUser,
  listConsents,
  listMemories,
  listRelationships,
} from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";
import type { ProfileType } from "@/types/api";

export type ElderView = "home" | "talk" | "memories" | "help" | "settings";

function normalizeElderView(raw?: string): ElderView {
  if (
    raw === "talk" ||
    raw === "memories" ||
    raw === "help" ||
    raw === "settings"
  ) {
    return raw;
  }
  return "home";
}

export default async function ElderPage({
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

  const [memRes, consentRes, relRes] = await Promise.all([
    listMemories(token, { page_size: 50 }),
    listConsents(token),
    listRelationships(token),
  ]);

  const user = meRes.data;
  const profile = user.profiles[0];
  const displayName = profile?.display_name ?? user.email;
  const role = (profile?.profile_type ?? user.roles[0] ?? "ELDER") as ProfileType;
  const initialView = normalizeElderView(searchParams?.view);

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        userEmail={user.email}
        displayName={displayName}
        userRole={role}
        userRoles={user.roles}
        currentView={initialView}
      />
      <div className="container flex-1 py-6 sm:py-8">
        <ElderAssistantPanel
          userId={user.id}
          displayName={displayName}
          userRole={role}
          initialView={initialView}
          initialMemories={memRes.ok ? memRes.data.items : []}
          initialConsents={consentRes.ok ? consentRes.data : []}
          initialRelationships={relRes.ok ? relRes.data : []}
        />
      </div>
    </div>
  );
}
