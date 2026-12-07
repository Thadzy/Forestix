"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";

type RecordMatch = { id: string; code: string; name: string };
type Results = { plots: RecordMatch[]; farmers: RecordMatch[] };
type SearchResponse = { query: string; results?: Results; failed?: true };

export function CommandPalette({ pages, season }: {
  pages: { slug: string; label: string; hint: string }[]; season: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [response, setResponse] = useState<SearchResponse>();
  const needle = query.trim();

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) {
      setQuery("");
      setResponse(undefined);
    }
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    if (!open || !needle) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/search?" + new URLSearchParams({ q: needle }), { signal: controller.signal });
        if (!res.ok) throw new Error("Search failed");
        const results: Results = await res.json();
        if (!controller.signal.aborted) setResponse({ query: needle, results });
      } catch {
        if (!controller.signal.aborted) setResponse({ query: needle, failed: true });
      }
    }, 160);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, needle]);

  const results = response?.query === needle ? response.results : undefined;
  const filteredPages = pages.filter(({ label, hint }) =>
    !needle || (label + " " + hint).toLowerCase().includes(needle.toLowerCase()));
  const statuses = !needle ? "" : response?.query !== needle ? "กำลังค้นหา…" : response.failed ? "ค้นหาไม่สำเร็จ ลองใหม่อีกครั้ง"
    : !filteredPages.length && !results?.plots.length && !results?.farmers.length ? "ไม่พบผลการค้นหา" : "";

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="palette-trigger" aria-label="ค้นหา" title="ค้นหา (Ctrl+K หรือ ⌘K)">
          <Search aria-hidden="true" /><span>ค้นหา</span><kbd>⌘K</kbd>
        </Button>
      </DialogTrigger>
      <DialogContent className="palette">
        <DialogTitle>ค้นหา</DialogTitle>
        <DialogDescription>ไปที่หน้า แปลง หรือเกษตรกร</DialogDescription>
        <input className="field" type="search" aria-label="ค้นหา Plot ID หรือชื่อเกษตรกร"
          placeholder="Plot ID, ชื่อเกษตรกร หรือชื่อหน้า" maxLength={80}
          value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="palette-results">
          {filteredPages.length > 0 && (
            <section>
              <h3>หน้า</h3>
              {filteredPages.map(({ slug, label }) => (
                <Link key={slug} href={`/${slug}?season=${encodeURIComponent(season)}`} onClick={() => changeOpen(false)}>
                  {label}<ArrowRight aria-hidden="true" />
                </Link>
              ))}
            </section>
          )}
          {results?.plots.length ? (
            <section><h3>แปลง</h3>{results.plots.map((result) => (
              <Link key={result.id} href={"/plots/" + result.id + "?" + new URLSearchParams({ season })} onClick={() => changeOpen(false)}>
                <code>{result.code}</code><span>{result.name}</span><ArrowRight aria-hidden="true" />
              </Link>
            ))}</section>
          ) : null}
          {results?.farmers.length ? (
            <section><h3>เกษตรกร</h3>{results.farmers.map((result) => (
              <Link key={result.id} href={"/data?" + new URLSearchParams({ season, farmer: result.id })} onClick={() => changeOpen(false)}>
                <code>{result.code}</code><span>{result.name}</span><ArrowRight aria-hidden="true" />
              </Link>
            ))}</section>
          ) : null}
          {statuses && <p role="status">{statuses}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
