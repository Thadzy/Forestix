import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requestUser } from "@/server/auth/request";
import { homeFor } from "@/server/auth/access";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "เข้าสู่ระบบ" };

export default async function LoginPage() {
  const user = await requestUser();
  if (user) redirect(homeFor(user));
  const showPassword = process.env.DEMO_SHOW_PASSWORD === "true";
  return (
    <main className="login-layout">
      <div className="login-brand">
        <div>
          <p className="wordmark">WoodSense</p>
          <p>ตรวจสอบแหล่งที่มาข้าวโพดเลี้ยงสัตว์ ด้วยหลักฐานเชิงพื้นที่</p>
        </div>
        <p className="login-demo">ข้อมูลสาธิต</p>
      </div>
      <div className="login-content">
        <LoginForm demoPassword={showPassword ? process.env.SEED_DEMO_PASSWORD : undefined} />
      </div>
    </main>
  );
}
