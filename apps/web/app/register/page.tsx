import { redirect } from "next/navigation";

import { AppHeader } from "@/components/AppHeader";
import { AuthForm } from "@/components/AuthForm";
import { fetchCurrentUser } from "@/lib/api-client";
import { getAccessToken } from "@/lib/session";

export default async function RegisterPage() {
  const token = getAccessToken();
  if (token) {
    const me = await fetchCurrentUser(token);
    if (me.ok) {
      const role = me.data.roles[0];
      redirect(role === "CAREGIVER" ? "/caregiver" : "/elder");
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />
      <div className="container flex flex-1 items-center justify-center py-12">
        <AuthForm mode="register" />
      </div>
    </div>
  );
}
