import { redirect } from "next/navigation";

import { AppHeader } from "@/components/AppHeader";
import { CognitiveGamesPanel } from "@/components/CognitiveGamesPanel";
import {
  fetchCurrentUser,
  fetchPlayerModel,
  listGames,
  listGameSessions,
} from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";
import type { ProfileType } from "@/types/api";

export default async function GamesPage() {
  const token = getAccessToken();
  if (!token) {
    redirect("/login");
  }

  const meRes = await fetchCurrentUser(token);
  if (!meRes.ok) {
    redirect("/login");
  }

  const [gamesRes, pmRes, histRes] = await Promise.all([
    listGames(),
    fetchPlayerModel(token),
    listGameSessions(token),
  ]);

  const user = meRes.data;
  const profile = user.profiles[0];
  const displayName = profile?.display_name ?? user.email;
  const role = (profile?.profile_type ?? user.roles[0] ?? "ELDER") as ProfileType;

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        userEmail={user.email}
        displayName={displayName}
        userRole={role}
        userRoles={user.roles}
      />
      <div className="container flex-1 py-6 sm:py-8">
        <CognitiveGamesPanel
          displayName={displayName}
          userRole={role}
          initialGames={gamesRes.ok ? gamesRes.data : []}
          initialPlayerModel={pmRes.ok ? pmRes.data : null}
          initialHistory={histRes.ok ? histRes.data : []}
        />
      </div>
    </div>
  );
}
