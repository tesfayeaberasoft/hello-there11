import type { Department, RoleHolder, User } from "@/types/models";
import { isAssignmentActive } from "@/lib/rules/leadership-assignments";
import type {
  HandoverAuditLog,
  HandoverFilters,
  HandoverRecord,
  HandoverStatus,
} from "../types/handover.types";
import { HANDOVER_STATUSES } from "../types/handover.types";

export type HandoverRuleError = "denied" | "invalid" | "not_found" | "invalid_transition" | "online_required" | "immutable" | "conflict";
export type HandoverRuleResult<T> = { ok: true; value: T } | { ok: false; error: HandoverRuleError };

export const HANDOVER_TRANSITIONS: Readonly<Record<HandoverStatus, readonly HandoverStatus[]>> = {
  draft: ["submitted"],
  submitted: ["under_review"],
  under_review: ["returned_for_correction", "approved"],
  returned_for_correction: ["submitted"],
  approved: ["accepted"],
  accepted: ["completed"],
  completed: [],
};

const FINAL_TRANSITIONS = new Set<HandoverStatus>(["approved", "accepted", "completed"]);
const CONTENT_IMMUTABLE = new Set<HandoverStatus>(["approved", "accepted", "completed"]);

export function handoverContentMutable(status: HandoverStatus): boolean {
  return !CONTENT_IMMUTABLE.has(status);
}

export function handoverDraftEditable(status: HandoverStatus): boolean {
  return status === "draft" || status === "returned_for_correction";
}

export function transitionHandover(
  record: HandoverRecord,
  from: HandoverStatus,
  to: HandoverStatus,
  at: string,
  online: boolean,
): HandoverRuleResult<HandoverRecord> {
  if (record.status !== from || !HANDOVER_TRANSITIONS[from].includes(to)) return { ok: false, error: "invalid_transition" };
  if (FINAL_TRANSITIONS.has(to) && !online) return { ok: false, error: "online_required" };
  return { ok: true, value: { ...record, status: to, version: record.version + 1, updated_at: at } };
}

const manager = (role: User["role"]) => role === "school_manager" || role === "manager";
const financeReviewer = (role: User["role"]) => role === "finance" || role === "finance_head";

function sameTenant(record: HandoverRecord, tenantId: string, schoolSlug: string): boolean {
  return record.tenant_id === tenantId && record.school_slug === schoolSlug;
}

function personMatches(record: HandoverRecord, actor: User, side: "outgoing" | "incoming"): boolean {
  const userId = side === "outgoing" ? record.outgoing_leader_id : record.incoming_leader_id;
  const studentId = side === "outgoing" ? record.outgoing_student_id : record.incoming_student_id;
  return userId === actor.id || (!!actor.studentId && studentId === actor.studentId);
}

export function handoverVisibleToActor(
  record: HandoverRecord,
  actor: User | undefined,
  departments: readonly Department[],
  holders: readonly RoleHolder[],
  tenant: { id: string; slug: string },
  today: string,
): boolean {
  if (!actor || !sameTenant(record, tenant.id, tenant.slug)) return false;
  if (manager(actor.role)) return true;
  const department = departments.find((row) => row.id === record.department_id && row.tenant_id === tenant.id);
  if (!department) return false;
  if (financeReviewer(actor.role)) return department.standardKey === "finance";
  if (personMatches(record, actor, "outgoing") || personMatches(record, actor, "incoming")) return true;
  if (actor.departmentId === department.id) return true;
  return actor.role === "student" && !!actor.studentId && holders.some((holder) =>
    holder.tenant_id === tenant.id && holder.studentId === actor.studentId && holder.departmentId === department.id && isAssignmentActive(holder, today),
  );
}

export function visibleHandovers(
  records: readonly HandoverRecord[],
  actor: User | undefined,
  departments: readonly Department[],
  holders: readonly RoleHolder[],
  tenant: { id: string; slug: string },
  today: string,
): HandoverRecord[] {
  return records.filter((record) => handoverVisibleToActor(record, actor, departments, holders, tenant, today));
}

export function actorCanSaveDraft(actor: User | undefined, record: HandoverRecord): boolean {
  if (!actor) return false;
  return manager(actor.role) || personMatches(record, actor, "outgoing");
}

export function actorCanTransition(
  actor: User | undefined,
  record: HandoverRecord,
  to: HandoverStatus,
  departments: readonly Department[],
): boolean {
  if (!actor || !HANDOVER_TRANSITIONS[record.status].includes(to)) return false;
  if (manager(actor.role)) return true;
  if (to === "submitted") return personMatches(record, actor, "outgoing");
  if (to === "accepted") return personMatches(record, actor, "incoming");
  const department = departments.find((row) => row.id === record.department_id && row.tenant_id === record.tenant_id);
  return financeReviewer(actor.role) && department?.standardKey === "finance" && ["under_review", "returned_for_correction", "approved"].includes(to);
}

/** An existing incomplete incoming assignment blocks operations but never the separate handover review page. */
export function incomingHandoverGate(
  records: readonly HandoverRecord[],
  actor: User | undefined,
  tenantId: string,
  departmentId: string,
): HandoverRecord | undefined {
  if (!actor) return undefined;
  return records.find((record) =>
    record.tenant_id === tenantId && record.department_id === departmentId && record.status !== "completed" && personMatches(record, actor, "incoming"),
  );
}

export function departmentOperationsAllowed(
  records: readonly HandoverRecord[],
  actor: User | undefined,
  tenantId: string,
  departmentId: string,
): boolean {
  return !incomingHandoverGate(records, actor, tenantId, departmentId);
}

export function filterHandovers(records: readonly HandoverRecord[], filters: HandoverFilters): HandoverRecord[] {
  return records.filter((record) => {
    const date = record.updated_at.slice(0, 10);
    return (!filters.departmentId || record.department_id === filters.departmentId)
      && (!filters.status || record.status === filters.status)
      && (!filters.outgoingLeaderId || record.outgoing_leader_id === filters.outgoingLeaderId || record.outgoing_student_id === filters.outgoingLeaderId)
      && (!filters.incomingLeaderId || record.incoming_leader_id === filters.incomingLeaderId || record.incoming_student_id === filters.incomingLeaderId)
      && (!filters.fromDate || date >= filters.fromDate)
      && (!filters.toDate || date <= filters.toDate)
      && (!filters.handoverType || record.handover_type === filters.handoverType);
  });
}

export function handoverMetrics(records: readonly HandoverRecord[]): Record<"total" | HandoverStatus, number> {
  return {
    total: records.length,
    draft: records.filter((row) => row.status === "draft").length,
    submitted: records.filter((row) => row.status === "submitted").length,
    under_review: records.filter((row) => row.status === "under_review").length,
    returned_for_correction: records.filter((row) => row.status === "returned_for_correction").length,
    approved: records.filter((row) => row.status === "approved").length,
    accepted: records.filter((row) => row.status === "accepted").length,
    completed: records.filter((row) => row.status === "completed").length,
  };
}

export function pendingHandoversByDepartment(records: readonly HandoverRecord[]): Array<{ departmentId: string; count: number }> {
  const counts = new Map<string, number>();
  for (const record of records) {
    if (record.status === "completed") continue;
    counts.set(record.department_id, (counts.get(record.department_id) ?? 0) + 1);
  }
  return [...counts].map(([departmentId, count]) => ({ departmentId, count })).sort((a, b) => b.count - a.count || a.departmentId.localeCompare(b.departmentId));
}

export function scopedHandoverActivity(
  logs: readonly HandoverAuditLog[],
  records: readonly HandoverRecord[],
  tenant: { id: string; slug: string },
  limit = 8,
): HandoverAuditLog[] {
  const visibleIds = new Set(records.filter((record) => sameTenant(record, tenant.id, tenant.slug)).map((record) => record.id));
  return logs.filter((log) => log.tenant_id === tenant.id && log.school_slug === tenant.slug && visibleIds.has(log.handover_id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
}

export function validHandoverStatus(status: string): status is HandoverStatus {
  return (HANDOVER_STATUSES as readonly string[]).includes(status);
}
