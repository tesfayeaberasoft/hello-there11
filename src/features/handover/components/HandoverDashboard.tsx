import { useMemo, useState } from "react";
import { ArrowRightLeft, ShieldAlert } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { t } from "@/i18n";
import { useDb } from "@/stores/db";
import { useCurrentUser } from "@/hooks/use-session";
import { useTenantContext } from "@/context/tenant";
import { PageHeader } from "@/components/common/PageHeader";
import { RequirePerm } from "@/components/common/RequirePerm";
import { Panel } from "@/components/common/Panel";
import { EmptyState } from "@/components/common/EmptyState";
import { Field } from "@/components/common/Field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Records } from "@/components/finance/ModuleUi";
import { ScrollableStrip } from "@/components/common/ScrollableStrip";
import { useHistoricalDepartments } from "@/features/historical-data/services/useHistoricalDepartments";
import { formatEthDate, formatGregDate, parseCalendarDateInput, todayIso } from "@/lib/ethiopian-calendar";
import { filterHandovers, handoverMetrics, incomingHandoverGate, pendingHandoversByDepartment, scopedHandoverActivity, visibleHandovers } from "../rules/handoverRules";
import { HANDOVER_STATUSES, type HandoverFilters } from "../types/handover.types";

const h = t.handover;
const empty: HandoverFilters = { departmentId: "", status: "", outgoingLeaderId: "", incomingLeaderId: "", fromDate: "", toDate: "", handoverType: "" };
const selectClass = "h-10 w-full min-w-0 rounded-md border bg-background px-3 text-sm";

export function HandoverDashboard() {
  const actor = useCurrentUser();
  const ownDepartments = useHistoricalDepartments();
  const tenantCtx = useTenantContext();
  const tenantId = useDb((s) => s.tenantId);
  const records = useDb((s) => s.handoverRecords);
  const audits = useDb((s) => s.handoverAudits);
  const departments = useDb((s) => s.departments);
  const holders = useDb((s) => s.roleHolders);
  const [filters, setFilters] = useState<HandoverFilters>(empty);
  const [calendar, setCalendar] = useState<"ethiopian" | "gregorian">("ethiopian");
  const [fromText, setFromText] = useState("");
  const [toText, setToText] = useState("");
  const tenant = { id: tenantId ?? "", slug: tenantCtx?.slug ?? "" };
  const fmt = (iso: string) => calendar === "ethiopian" ? formatEthDate(iso.slice(0, 10)) : formatGregDate(iso.slice(0, 10));

  const visible = useMemo(() => tenant.id ? visibleHandovers(records, actor, departments, holders, tenant, todayIso()) : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records, actor, departments, holders, tenant.id, tenant.slug]);
  const filtered = filterHandovers(visible, filters);
  const metrics = handoverMetrics(filtered);
  const pending = pendingHandoversByDepartment(filtered);
  const activity = scopedHandoverActivity(audits, filtered, tenant);
  const gate = visible.find((record) => incomingHandoverGate(visible, actor, tenant.id, record.department_id)?.id === record.id);
  const deptName = (id: string) => departments.find((d) => d.id === id && d.tenant_id === tenant.id)?.name ?? "—";
  const outgoing = [...new Map(visible.map((r) => [r.outgoing_student_id ?? r.outgoing_leader_id, r.outgoing_leader_name])).entries()];
  const incoming = [...new Map(visible.map((r) => [r.incoming_student_id ?? r.incoming_leader_id, r.incoming_leader_name])).entries()];
  const set = (patch: Partial<HandoverFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const setDate = (key: "fromDate" | "toDate", text: string) => {
    if (key === "fromDate") setFromText(text); else setToText(text);
    set({ [key]: text.trim() ? parseCalendarDateInput(text) ?? "" : "" });
  };
  const datePlaceholder = calendar === "ethiopian" ? "ቀን/ወር/ዓመት" : "YYYY-MM-DD";

  const content = <div className="min-w-0 space-y-5" data-testid="handover-dashboard">
    <PageHeader title={h.dashboard} description={h.description} />
    {gate && <div role="alert" data-testid="handover-gate" className="flex min-w-0 items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm leading-relaxed text-warning-foreground">
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /><p className="min-w-0 break-words">{h.gateBlocked}</p></div>}

    <ul className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-4" data-testid="handover-metrics">
      {(["total", ...HANDOVER_STATUSES] as const).map((key) => <li key={key} className="min-w-0 rounded-lg border bg-card p-4 shadow-card">
        <p className="break-words text-xs leading-relaxed text-muted-foreground">{h.metrics[key]}</p>
        <p className="mt-1 text-2xl font-bold text-navy">{metrics[key]}</p></li>)}
    </ul>

    <ScrollableStrip label={h.filters.status}>
      {(["", ...HANDOVER_STATUSES] as const).map((status) => <Button key={status} type="button" variant={filters.status === status ? "default" : "outline"}
        aria-pressed={filters.status === status} onClick={() => set({ status })}>{status ? h.statuses[status] : h.filters.all}</Button>)}
    </ScrollableStrip>

    <Panel title={h.filters.title} actions={<Button type="button" variant="outline" size="sm" onClick={() => { setFilters(empty); setFromText(""); setToText(""); }}>{h.filters.clear}</Button>}>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field label={h.filters.department} htmlFor="hf-dept"><select id="hf-dept" className={selectClass} value={filters.departmentId} onChange={(e) => set({ departmentId: e.target.value })}>
          <option value="">{h.filters.all}</option>{departments.filter((d) => d.tenant_id === tenant.id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        <Field label={h.filters.status} htmlFor="hf-status"><select id="hf-status" className={selectClass} value={filters.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">{h.filters.all}</option>{HANDOVER_STATUSES.map((s) => <option key={s} value={s}>{h.statuses[s]}</option>)}</select></Field>
        <Field label={h.filters.outgoing} htmlFor="hf-out"><select id="hf-out" className={selectClass} value={filters.outgoingLeaderId} onChange={(e) => set({ outgoingLeaderId: e.target.value })}>
          <option value="">{h.filters.all}</option>{outgoing.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
        <Field label={h.filters.incoming} htmlFor="hf-in"><select id="hf-in" className={selectClass} value={filters.incomingLeaderId} onChange={(e) => set({ incomingLeaderId: e.target.value })}>
          <option value="">{h.filters.all}</option>{incoming.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
        <Field label={h.filters.type} htmlFor="hf-type"><select id="hf-type" className={selectClass} value={filters.handoverType} onChange={(e) => set({ handoverType: e.target.value })}>
          <option value="">{h.filters.all}</option>{(Object.keys(h.types) as (keyof typeof h.types)[]).map((k) => <option key={k} value={k}>{h.types[k]}</option>)}</select></Field>
        <Field label={h.filters.calendar} htmlFor="hf-cal"><select id="hf-cal" className={selectClass} value={calendar} onChange={(e) => { setCalendar(e.target.value as "ethiopian" | "gregorian"); setDate("fromDate", ""); setDate("toDate", ""); }}>
          <option value="ethiopian">{h.filters.ethiopian}</option><option value="gregorian">{h.filters.gregorian}</option></select></Field>
        <Field label={h.filters.from} htmlFor="hf-from"><Input id="hf-from" value={fromText} placeholder={datePlaceholder} onChange={(e) => setDate("fromDate", e.target.value)} /></Field>
        <Field label={h.filters.to} htmlFor="hf-to"><Input id="hf-to" value={toText} placeholder={datePlaceholder} onChange={(e) => setDate("toDate", e.target.value)} /></Field>
      </div>
    </Panel>

    <div className="hidden min-w-0 md:block" data-chart-section>
      <Panel title={h.statusChart}>
        <div className="h-64 min-w-0">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={HANDOVER_STATUSES.map((status) => ({ name: h.statuses[status], count: metrics[status] }))} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="name" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} interval={0} tickLine={false} />
            <YAxis allowDecimals={false} width={28} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} />
            <Tooltip contentStyle={{ background: "var(--card)", borderColor: "var(--border)", color: "var(--foreground)" }} />
            <Bar dataKey="count" name={h.metrics.total} fill="var(--chart-1)" maxBarSize={48} isAnimationActive={false} />
          </BarChart></ResponsiveContainer>
        </div>
      </Panel>
    </div>

    <div className="grid min-w-0 gap-5 lg:grid-cols-2">
      <Panel title={h.pendingByDepartment} description={h.pendingHint}>
        {pending.length ? <ul className="min-w-0 divide-y">{pending.map((row) => <li key={row.departmentId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
          <span className="min-w-0 break-words text-sm">{deptName(row.departmentId)}</span>
          <span className="shrink-0 rounded-full bg-accent px-3 py-1 text-sm font-semibold text-brand-deep">{row.count}</span></li>)}</ul>
          : <EmptyState icon={ArrowRightLeft} title={h.empty} hint={h.emptyHint} />}
      </Panel>
      <Panel title={h.recentActivity}>
        {activity.length ? <ul className="min-w-0 divide-y" data-testid="handover-activity">{activity.map((log) => <li key={log.id} className="min-w-0 py-3">
          <p className="break-words text-sm font-medium text-navy">{h.actions[log.action]}</p>
          <p className="break-words text-xs leading-relaxed text-muted-foreground">{log.actor_name} · {fmt(log.created_at)}</p></li>)}</ul>
          : <p className="text-sm text-muted-foreground">{h.noActivity}</p>}
      </Panel>
    </div>

    <Panel title={h.records}>
      <Records headers={[h.form.title, h.fields.department, h.fields.status, h.fields.updated, h.fields.outgoing, h.fields.incoming, h.fields.type, h.fields.notes]}
        rows={filtered.map((r) => ({ id: r.id, cells: [r.title, deptName(r.department_id), h.statuses[r.status], fmt(r.updated_at), r.outgoing_leader_name, r.incoming_leader_name, h.types[r.handover_type], r.notes] }))}
        emptyTitle={h.empty} emptyHint={h.emptyHint} />
    </Panel>
  </div>;
  return actor?.role === "student" && ownDepartments.length > 0 ? content : <RequirePerm perm="handover.view">{content}</RequirePerm>;
}
