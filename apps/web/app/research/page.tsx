import { redirect } from "next/navigation";

import { AppHeader } from "@/components/AppHeader";
import { ResearchExportPanel } from "@/components/ResearchExportPanel";
import { fetchCurrentUser, fetchResearchDatasets } from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";

export default async function ResearchPage() {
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

  const catalogRes = await fetchResearchDatasets(token);

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader userEmail={user.email} userRole={role} />
      <div className="container flex-1 py-8">
        <ResearchExportPanel
          userEmail={user.email}
          userRole={role}
          initialCatalog={catalogRes.ok ? catalogRes.data : null}
          forbidden={!catalogRes.ok && catalogRes.status === 403}
        />
      </div>
    </div>
  );
}
