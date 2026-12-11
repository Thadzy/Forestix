"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeftRight, ChevronDown, CircleUserRound, ClipboardCheck, Database, FileText,
  LayoutDashboard, Map, Menu, ScanLine, Settings,
} from "lucide-react";
import { logout } from "../../app/(auth)/login/actions";
import { navigation } from "@/shared/navigation";
import { Button } from "./ui/button";
import { DemoBanner } from "./demo-banner";
import { CommandPalette } from "./command-palette";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";
import { ReviewAlerts } from "./review/alerts";

import { roleLabels, type Role } from "@/shared/domain";

const icons = {
  "": LayoutDashboard, map: Map, plots: ScanLine, cases: ClipboardCheck,
  purchasing: ArrowLeftRight, data: Database, reports: FileText, settings: Settings,
};

export function AppShell({ children, userId, userName, roles, settingsAccess, seasons, version, mode, reviewCount }: {
  children: React.ReactNode;
  userId: string;
  userName: string;
  roles: Role[];
  settingsAccess: boolean;
  seasons: { code: string; name: string }[];
  version: string;
  mode: string;
  reviewCount: number;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState<boolean>();
  const [mobileNav, setMobileNav] = useState(false);
  useEffect(() => {
    setCollapsed(window.localStorage.getItem("woodsense.nav.v1") === "collapsed");
  }, []);
  const requestedSeason = params.get("season");
  const season = seasons.find(({ code }) => code === requestedSeason)?.code ?? seasons[0]?.code ?? "";
  const roleName = roles.map((role) => roleLabels[role]).join(" · ");
  const heading = navigation.find(({ slug }) => `/${slug}` === pathname || !!slug && pathname.startsWith(`/${slug}/`))?.label;
  const commandPages = navigation.filter(({ slug }) => slug !== "settings" || settingsAccess);
  const nav = (
    <nav className="nav-list" aria-label="เมนูหลัก">
      {navigation.map(({ slug, label }) => {
        if (slug === "settings" && !settingsAccess) return null;
        const Icon = icons[slug];
        const active = pathname === `/${slug}` || !!slug && pathname.startsWith(`/${slug}/`);
        return (
          <Link key={slug} href={`/${slug}${season ? "?" + new URLSearchParams({ season }) : ""}`} title={label}
            aria-label={label} aria-current={active ? "page" : undefined} onClick={() => setMobileNav(false)}
            className={slug === "data" ? "nav-break" : undefined}>
            <Icon aria-hidden="true" />
            <span className="nav-label">{label}</span>
            {slug === "cases" && reviewCount > 0 && <span className="review-count" title="เคสที่มอบหมายให้คุณ">{reviewCount}</span>}
          </Link>
        );
      })}
    </nav>
  );

  function toggleNav() {
    const next = !collapsed;
    setCollapsed(next);
    window.localStorage.setItem("woodsense.nav.v1", next ? "collapsed" : "expanded");
  }

  return (
    <div className="app-shell" data-collapsed={collapsed}>
      <a href="#content" className="skip-link">ข้ามไปยังเนื้อหา</a>
      <aside className="sidebar" id="desktop-nav">
        <div className="sidebar-brand" title="WoodSense">
          <span className="nav-label">WoodSense</span><span className="rail-mark" aria-hidden="true">W</span>
        </div>
        {nav}
        <footer className="sidebar-footer" title={`v0.1 · ${version} · ${mode}`}>
          <span className="nav-label">v0.1 · {version} · {mode}</span>
          <span className="rail-mark" aria-hidden="true">v0.1</span>
        </footer>
      </aside>
      <div className="app-body" data-map-page={pathname === "/map" || undefined}>
        <header className="topbar">
          <Button className="desktop-nav-toggle" type="button" variant="ghost" size="icon" title="สลับเมนู" aria-label="สลับเมนู" onClick={toggleNav}><Menu aria-hidden="true" /></Button>
          <Dialog open={mobileNav} onOpenChange={setMobileNav}>
            <DialogTrigger asChild>
              <Button className="mobile-nav-toggle" type="button" variant="ghost" size="icon" aria-label="เปิดเมนู"><Menu aria-hidden="true" /></Button>
            </DialogTrigger>
            <DialogContent className="mobile-nav">
              <DialogTitle>WoodSense</DialogTitle>
              <DialogDescription className="sr-only">เมนูหลัก</DialogDescription>
              {nav}
            </DialogContent>
          </Dialog>
          <span className="topbar-title">{heading}</span>
          <div className="topbar-controls">
            <label className="season-control">
              <span>ฤดูกาล</span>
              <select className="field" aria-label="ฤดูกาล" value={season} disabled={!seasons.length} onChange={(event) => {
                const next = new URLSearchParams(params.toString());
                next.set("season", event.target.value);
                router.push(pathname + "?" + next.toString());
              }}>
                {!seasons.length && <option value="">ยังไม่มีฤดูกาล</option>}
                {seasons.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label>
            <CommandPalette pages={commandPages} season={season} />
            <ReviewAlerts key={userId} userId={userId} season={season} />
            <details className="user-menu">
              <summary className="icon-button" title="บัญชีผู้ใช้" aria-label="บัญชีผู้ใช้">
                <CircleUserRound aria-hidden="true" />
                {userName !== roleName && <span className="user-name">{userName}</span>}
                <span className="user-role">{roleName}</span><ChevronDown aria-hidden="true" />
              </summary>
              <div className="user-popover">
                <p>{userName}</p><p className="muted">{roleName}</p>
                <form action={logout}><Button type="submit" variant="outline">ออกจากระบบ</Button></form>
              </div>
            </details>
          </div>
        </header>
        <DemoBanner />
        <main id="content" className={pathname === "/map" ? "map-page-content" : "page-content"}>{children}</main>
      </div>
    </div>
  );
}
