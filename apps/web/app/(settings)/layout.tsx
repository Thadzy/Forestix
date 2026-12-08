import { forbidden } from "next/navigation";
import { hasRole, settingsRoles } from "@/server/auth/access";
import { pageUser } from "@/server/auth/request";
import ProtectedLayout from "../(app)/layout";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  // Authorize before the shell can stream so a direct request retains its 403 status.
  if (!hasRole(await pageUser(), settingsRoles)) forbidden();
  return <ProtectedLayout>{children}</ProtectedLayout>;
}
