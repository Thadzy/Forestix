"use client";

import { useRef, useState } from "react";
import { Controls, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps, type ReactFlowInstance } from "@xyflow/react";
import { Factory, Network, Search, Sprout, Truck, Unlink2, UserRound, Warehouse } from "lucide-react";
import { BalanceRisk } from "@/components/monitoring/balance-risk";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { percent, quantity, url } from "@/shared/monitoring";
import { optionsOf, traceKinds } from "@/shared/operations";
import type { traceGraph, traceSearch } from "@/server/trace/service";
import { Notice, OpsTable, Pager, SelectField } from "./ui";

type Graph = Awaited<ReturnType<typeof traceGraph>>;
type SearchResults = Awaited<ReturnType<typeof traceSearch>>;
type TraceNode = Graph["nodes"][number];
type FlowNode = Node<TraceNode, "traceNode">;
const stages = ["แปลง", "เกษตรกร", "จุดรับซื้อ", "ไซโล / ผู้รวบรวม", "รถขนส่ง", "โรงงาน"];
const stageIcons = [Sprout, UserRound, Warehouse, Warehouse, Truck, Factory];

function TraceCard({ data, selected }: NodeProps<FlowNode>) {
  const broken = data.kind === "UNKNOWN";
  const Icon = broken ? Unlink2 : stageIcons[data.lane] ?? Network;
  return <div className="ops-trace-node" data-active={!!selected} data-broken={broken}>
    {!broken && <Handle type="target" position={Position.Left} isConnectable={false} />}
    <span className="inline-flex items-center gap-1"><Icon size={16} aria-hidden="true" />
      <span className="mono">{data.code || data.label}</span></span>
    <span className="muted">{broken ? "เส้นทางขาดหาย" : (data.kind === "RESTRICTED" ? data.label
      : stages[data.lane] + (data.lotRisk?.level === "HIGH" ? " · เสี่ยงสูง" : ""))}</span>
    <Handle type="source" position={Position.Right} isConnectable={false} />
  </div>;
}
const nodeTypes = { traceNode: TraceCard };
const initialOrigins = 6;
const fitOptions = { padding: { left: 48, right: 24, y: 16 }, maxZoom: 1 };

function Tree({ graph, active, select }: { graph: Graph; active: string; select: (id: string) => void }) {
  const map = new Map(graph.nodes.map((n) => [n.id, n]));
  function branch(id: string, forward: boolean, visited: Set<string>, units?: number) {
    const node = map.get(id);
    if (!node) return null;
    const repeated = visited.has(id);
    visited.add(id);
    const next = new Map<string, number>();
    if (!repeated) for (const edge of graph.edges) {
      if ((forward ? edge.source : edge.target) !== id) continue;
      const connected = forward ? edge.target : edge.source;
      next.set(connected, (next.get(connected) ?? 0) + edge.kg);
    }
    return <li key={id}>
      <button type="button" aria-pressed={active === id} onClick={() => select(id)}>
        {node.code || node.label}{node.kind === "UNKNOWN" && " · เส้นทางขาดหาย"}
      </button>
      {units !== undefined && <span className="mono muted">{quantity(units)} kg</span>}
      {repeated && <span className="muted">เชื่อมกับเส้นทางที่แสดงแล้ว</span>}
      {next.size > 0 && <ul>{[...next].map(([connected, weight]) => branch(connected, forward, visited, weight))}</ul>}
    </li>;
  }
  return <div className="work-panel ops-trace-tree" aria-label="เส้นทางแบบต้นไม้">
    {([false, true] as const).map((forward) => graph.edges.some((edge) => forward ? edge.source === graph.root : edge.target === graph.root)
      ? <section key={String(forward)}><h3 className="font-semibold">{forward ? "เส้นทางไปปลายทาง" : "ย้อนกลับไปต้นทาง"}</h3>
        <ul>{branch(graph.root, forward, new Set())}</ul></section> : null)}
    {!graph.edges.length && <ul>{branch(graph.root, true, new Set())}</ul>}
  </div>;
}

function GraphView({ graph, season, shownTree }: { graph: Graph; season?: string; shownTree: boolean }) {
  const [active, setActive] = useState(graph.root);
  const [showOrigins, setShowOrigins] = useState(false);
  const flow = useRef<ReactFlowInstance<FlowNode, Edge>>(null);
  const selected = graph.nodes.find((n) => n.id === active) ?? graph.nodes.find((n) => n.id === graph.root);
  const attribution = active === graph.root ? graph.attribution : graph.attributionByNode[active] ?? [];
  const origins = graph.nodes.filter((node) => node.kind === "PLOT" && node.id !== graph.root);
  const collapsed = new Set(showOrigins ? [] : origins.slice(initialOrigins).map(({ id }) => id));
  for (const edge of graph.edges) {
    if (edge.kind === "HARVEST" && collapsed.has(edge.source)) collapsed.add(edge.target);
  }
  const lanes = new Map<number, number>();
  const flowNodes: FlowNode[] = graph.nodes.filter(({ id }) => !collapsed.has(id)).map((data) => {
    const row = lanes.get(data.lane) ?? 0;
    lanes.set(data.lane, row + 1);
    return { id: data.id, type: "traceNode", position: { x: data.lane * 225, y: row * 74 },
      data, selected: active === data.id, draggable: false, selectable: true, ariaLabel: data.code || data.label };
  });
  const edges: Edge[] = graph.edges.filter(({ source, target }) => !collapsed.has(source) && !collapsed.has(target))
    .map(({ id, source, target, kg, broken, kind }) => ({
    id, source, target, type: "smoothstep",
    label: source === active || target === active ? quantity(kg) + " kg" : undefined,
    style: { stroke: broken ? "#A31F16" : "#64748B", strokeDasharray: broken ? "6 4" : undefined, strokeWidth: 1.5 },
    labelStyle: { fill: broken ? "#A31F16" : "#334155", fontSize: 13 },
    ariaLabel: `${kind} ${quantity(kg)} kg`, labelBgStyle: { fill: "#FFFFFF", fillOpacity: 0.94 },
  }));
  const nodeLink = selected?.kind === "PLOT" ? url("/plots/" + selected.entityId, { season })
    : selected?.kind === "FARMER" ? url("/data", { season, farmer: selected.entityId })
    : selected?.kind === "LOT" ? url("/purchasing", { season, tab: "quota", view: "balance", level: "LOT", ledger: selected.entityId })
    : selected?.kind === "VEHICLE" ? url("/data", { season, tab: "vehicles", id: selected.entityId })
    : selected?.kind === "TRANSACTION" ? url("/purchasing", { tab: "transactions", season, txn: selected.entityId }) : undefined;
  return <div className="ops-trace">
    <div>
      {!shownTree && <><div className="ops-trace-desktop">
        <div className="ops-actions mb-2">
          <Button variant="outline" onClick={() => void flow.current?.fitView(fitOptions)}>พอดีกราฟ</Button>
          {origins.length > initialOrigins && <Button variant="outline" onClick={() => {
            if (showOrigins) setActive(graph.root);
            setShowOrigins(!showOrigins);
          }}>{showOrigins ? "ย่อแปลงต้นทาง" : `+ ${origins.length - initialOrigins} แปลงต้นทาง`}</Button>}
        </div>
        <div className="work-panel ops-trace-canvas" aria-label="กราฟเส้นทางล็อต">
          <ReactFlow nodes={flowNodes} edges={edges} nodeTypes={nodeTypes}
            onNodeClick={(_, node) => setActive(node.id)} onSelectionChange={({ nodes }) => { if (nodes[0]) setActive(nodes[0].id); }}
            fitView fitViewOptions={fitOptions}
            onInit={(instance) => { flow.current = instance; }}
            minZoom={0.08} maxZoom={1.6}
            nodesConnectable={false} nodesDraggable={false} proOptions={{ hideAttribution: true }} aria-label="กราฟเส้นทางล็อต">
            <Controls showInteractive={false} showFitView={false} />
          </ReactFlow>
        </div>
      </div><div className="ops-trace-mobile"><Tree graph={graph} active={active} select={setActive} /></div></>}
      {shownTree && <Tree graph={graph} active={active} select={setActive} />}
    </div>
    <aside className="work-panel ops-side">
      <h2 className="font-semibold">รายละเอียดเส้นทาง</h2>
      {selected && <div className="ops-trace-summary">
        <strong className="mono ops-id">{selected.code || selected.label}</strong>
        {selected.code && selected.label !== selected.code && <p>{selected.label}</p>}
        {selected.kind === "UNKNOWN" && <Notice warning>ไม่ทราบที่มา
          <a className="work-link block" href={url("/cases", { season, type: "MISSING_TRACEABILITY" })}>ดูเคสเส้นทางขาดหาย</a>
        </Notice>}
        {selected.kind === "LOT" && <div className="ops-stack mt-2">
          <div>ความเสี่ยงล็อต <BalanceRisk risk={selected.lotRisk} /></div>
          <div>ความเสี่ยงผู้ถือ <BalanceRisk risk={selected.holderRisk} /></div>
        </div>}
        {nodeLink && <a href={nodeLink} className="work-link">{selected?.kind === "PLOT" ? "เปิดหน้าแปลง" : selected?.kind === "TRANSACTION" ? "เปิดธุรกรรม" : selected?.kind === "LOT" ? "เปิดล็อต" : selected?.kind === "FARMER" ? "เปิดข้อมูลเกษตรกร" : "เปิดข้อมูลรถ"}</a>}
      </div>}
      <h3 className="font-semibold">สัดส่วนจากแปลงต้นทาง</h3>
      {attribution.length ? <OpsTable label="น้ำหนักและสัดส่วนรายแปลง" rows={attribution} columns={[
        { key: "plot", label: "รหัสแปลง", cell: (r) => r.plotId
          ? <a className="work-link mono" href={url("/plots/" + r.plotId, { season })}>{graph.plotCodes[r.plotId] ?? r.plotId}</a> : "ไม่ทราบที่มา / นอกขอบเขต" },
        { key: "kg", label: "น้ำหนัก (kg)", priority: true, numeric: true, cell: (r) => quantity(r.kg) },
        { key: "share", label: "สัดส่วน", priority: true, numeric: true, cell: (r) => percent(r.sharePct) },
      ]} /> : <p className="muted">ไม่มีข้อมูลสัดส่วนแปลงต้นทาง</p>}
    </aside>
  </div>;
}

export function TraceView({ results, graph, params, selectedKind, selectedId, missing }: {
  results: SearchResults; graph?: Graph; params: Record<string, string | number | undefined>;
  selectedKind?: keyof typeof traceKinds; selectedId?: string; missing: boolean;
}) {
  const link = (patch: typeof params = {}) => url("/purchasing", { ...params, ...patch, tab: "trace" });
  const season = String(params.season ?? "");
  return <>
    <form action="/purchasing" className="ops-filter" key={JSON.stringify(params)}>
      <input type="hidden" name="tab" value="trace" />
      <input type="hidden" name="season" value={season} />
      <label className="ops-field ops-search">ค้นหาเส้นทาง<input className="field" name="q" maxLength={150}
        defaultValue={String(params.q ?? "")} placeholder="รหัสล็อต, ธุรกรรม, แปลง หรือรับเข้าโรงงาน" /></label>
      <SelectField name="kindFilter" label="ประเภทข้อมูล" choices={optionsOf(traceKinds)} defaultValue={String(params.kindFilter ?? "")} blank="ทุกประเภท" />
      <Button variant="outline" type="submit"><Search />ค้นหา</Button>
    </form>
    <div className="ops-stack">
      {missing && <Notice warning>ไม่พบรายการในฤดูกาลนี้</Notice>}
      {graph && <section className="ops-stack">
        <div className="ops-actions">
          {selectedKind !== "PLOT" && selectedKind !== "INTAKE" && (["backward", "both", "forward"] as const).map((direction) =>
            <Button key={direction} asChild size="sm" variant={(params.direction ?? "both") === direction ? "default" : "outline"}>
              <a aria-current={(params.direction ?? "both") === direction ? "page" : undefined} href={link({ id: selectedId, kind: selectedKind, direction })}>
                {direction === "both" ? "ทั้งสองทิศ" : direction === "backward" ? "ย้อนต้นทาง" : "ไปปลายทาง"}
              </a>
            </Button>)}
          <Button asChild size="sm" variant="outline" className="ops-trace-mode"><a href={link({ id: selectedId, kind: selectedKind, view: params.view === "tree" ? undefined : "tree" })}>
            {params.view === "tree" ? "ดูกราฟ" : "ดูแบบต้นไม้"}
          </a></Button>
        </div>
        <GraphView key={selectedId + String(params.direction ?? "")} graph={graph} season={season} shownTree={params.view === "tree"} />
      </section>}
      {(!graph || params.q || params.kindFilter) && <>
        {results.items.length ? <OpsTable label="รายการสำหรับตรวจเส้นทาง" rows={results.items} columns={[
          { key: "code", label: "รหัสรายการ", cell: (r) => <a className="work-link mono" href={link({ kind: r.kind, id: r.id, direction: undefined })}>{r.code}</a> },
          { key: "kind", label: "ประเภทข้อมูล", priority: true, cell: (r) => traceKinds[r.kind as keyof typeof traceKinds] },
        ]} /> : <div className="work-panel"><EmptyState title="ไม่พบรายการสำหรับตรวจเส้นทาง" /></div>}
        <Pager {...results} href={(offset) => link({ offset })} />
      </>}
    </div>
  </>;
}
