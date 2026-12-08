"use client";

import { useActionState, useRef, useState } from "react";
import { ArrowUpRight, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { demoAccounts, demoEmail, roleLabels } from "@/shared/domain";
import { login } from "./actions";

export function LoginForm({ demoPassword }: { demoPassword?: string }) {
  const [message, action, pending] = useActionState(login, "");
  const [email, setEmail] = useState("");
  const passwordInput = useRef<HTMLInputElement>(null);
  return (
    <div className="login-form">
      <h1>เข้าสู่ระบบ</h1>
      <form action={action}>
        <label htmlFor="email">อีเมล</label>
        <input id="email" className="field" name="email" type="email" autoComplete="username" required maxLength={254}
          value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="password">รหัสผ่าน</label>
        <input id="password" className="field" ref={passwordInput} name="password" type="password" autoComplete="current-password" required maxLength={72} />
        {message && <p className="form-error" role="alert">{message}</p>}
        <Button type="submit" size="lg" disabled={pending}>
          {pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}
          เข้าสู่ระบบ
        </Button>
      </form>
      <section aria-labelledby="demo-account-title" className="demo-accounts">
        <h2 id="demo-account-title">บัญชีสาธิต</h2>
        {demoPassword && <p>รหัสผ่านสาธิต <code>{demoPassword}</code></p>}
        <div className="demo-account-table">
          <table>
            <thead><tr><th scope="col">บทบาท</th><th scope="col">อีเมล</th></tr></thead>
            <tbody>
              {demoAccounts.map(({ role, account }) => {
                const email = demoEmail(account);
                return (
                <tr key={email}>
                  <td>{roleLabels[role]}</td>
                  <td>
                    <button className="account-link" type="button" onClick={() => {
                      setEmail(email);
                      if (passwordInput.current) {
                        if (demoPassword) passwordInput.current.value = demoPassword;
                        passwordInput.current.focus();
                      }
                    }}>
                      {email}<ArrowUpRight aria-hidden="true" />
                    </button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
