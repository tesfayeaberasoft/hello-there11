import type { Department, RoleHolder, User } from "@/types/models";
import type {
  HandoverAttachment,
  HandoverAuditLog,
  HandoverDiscrepancy,
  HandoverItem,
  HandoverMutation,
  HandoverRecord,
  HandoverSignature,
  HandoverVerification,
} from "../types/handover.types";
import {
  actorCanSaveDraft,
  actorCanTransition,
  handoverContentMutable,
  handoverDraftEditable,
  handoverVisibleToActor,
  transitionHandover,
  type HandoverRuleError,
} from "../rules/handoverRules";

export interface HandoverStoreState {
  tenantId: string | null;
  tenantSlug: string | null;
  departments: Department[];
  roleHolders: RoleHolder[];
  handoverRecords: HandoverRecord[];
  handoverItems: HandoverItem[];
  handoverVerifications: HandoverVerification[];
  handoverDiscrepancies: HandoverDiscrepancy[];
  handoverAttachments: HandoverAttachment[];
  handoverSignatures: HandoverSignature[];
  handoverAudits: HandoverAuditLog[];
}

export interface HandoverStorePatch {
  handoverRecords?: HandoverRecord[];
  handoverItems?: HandoverItem[];
  handoverVerifications?: HandoverVerification[];
  handoverDiscrepancies?: HandoverDiscrepancy[];
  handoverAttachments?: HandoverAttachment[];
  handoverSignatures?: HandoverSignature[];
  handoverAudits?: HandoverAuditLog[];
}

export type HandoverStoreResult =
  | { ok: true; value: HandoverRecord | undefined; patch: HandoverStorePatch }
  | { ok: false; error: HandoverRuleError };

const manager = (role: User["role"]) => role === "school_manager" || role === "manager";
const financeReviewer = (role: User["role"]) => role === "finance" || role === "finance_head";
const fail = (error: HandoverRuleError): HandoverStoreResult => ({ ok: false, error });

function audit(
  state: HandoverStoreState,
  record: HandoverRecord,
  actor: User,
  mutation: HandoverMutation,
  action: HandoverAuditLog["action"],
  at: string,
  details: string,
): HandoverAuditLog {
  return {
    id: `handover-audit-${mutation.clientUuid}`,
    tenant_id: state.tenantId ?? "",
    school_slug: state.tenantSlug ?? "",
    handover_id: record.id,
    actor_id: actor.id,
    actor_name: actor.fullName,
    action,
    ...(action === "submitted" || action === "review_started" || action === "returned" || action === "approved" || action === "accepted" || action === "completed"
      ? { from_status: record.status } : {}),
    created_at: at,
    details,
    client_uuid: mutation.clientUuid,
  };
}

function scopeMatches(state: HandoverStoreState, row: { tenant_id: string; school_slug: string }): boolean {
  return !!state.tenantId && !!state.tenantSlug && row.tenant_id === state.tenantId && row.school_slug === state.tenantSlug;
}

export function applyHandoverMutation(
  state: HandoverStoreState,
  actor: User | undefined,
  mutation: HandoverMutation,
  online: boolean,
  at: string,
): HandoverStoreResult {
  if (!actor || !state.tenantId || !state.tenantSlug) return fail("denied");
  const replay = state.handoverAudits.find((row) => row.client_uuid === mutation.clientUuid && scopeMatches(state, row));
  if (replay) return { ok: true, value: state.handoverRecords.find((row) => row.id === replay.handover_id), patch: {} };

  if (mutation.kind === "save_draft") {
    const { record: input, items, discrepancies, attachments, expectedVersion } = mutation.data;
    if (!scopeMatches(state, input) || !input.title.trim() || !input.outgoing_leader_id || !input.incoming_leader_id
      || !input.outgoing_leader_name.trim() || !input.incoming_leader_name.trim() || !input.department_id
      || !state.departments.some((row) => row.id === input.department_id && row.tenant_id === state.tenantId && row.active !== false)
      || !actorCanSaveDraft(actor, input)) return fail("denied");
    const existing = state.handoverRecords.find((row) => row.id === input.id);
    if (existing && !scopeMatches(state, existing)) return fail("denied");
    if (existing && (!handoverContentMutable(existing.status) || !handoverDraftEditable(existing.status))) return fail("immutable");
    if (existing && expectedVersion !== undefined && expectedVersion !== existing.version) return fail("conflict");
    if (!existing && input.status !== "draft") return fail("invalid_transition");
    const children = [...items, ...discrepancies, ...attachments];
    if (children.some((row) => row.handover_id !== input.id || !scopeMatches(state, row))) return fail("denied");
    if (items.some((row) => !row.source_record_type || !row.source_record_id.trim())) return fail("invalid");
    const record: HandoverRecord = {
      ...input,
      title: input.title.trim(),
      notes: input.notes.trim(),
      status: existing?.status ?? "draft",
      version: existing ? existing.version + 1 : 1,
      created_by: existing?.created_by ?? actor.id,
      created_at: existing?.created_at ?? at,
      updated_at: at,
    };
    const event = audit(state, existing ?? record, actor, mutation, existing ? "updated" : "created", at, record.title);
    return {
      ok: true,
      value: record,
      patch: {
        handoverRecords: [record, ...state.handoverRecords.filter((row) => row.id !== record.id)],
        handoverItems: [...state.handoverItems.filter((row) => row.handover_id !== record.id), ...items],
        handoverDiscrepancies: [...state.handoverDiscrepancies.filter((row) => row.handover_id !== record.id), ...discrepancies],
        handoverAttachments: [...state.handoverAttachments.filter((row) => row.handover_id !== record.id), ...attachments],
        handoverAudits: [event, ...state.handoverAudits],
      },
    };
  }

  if (mutation.kind === "transition") {
    const existing = state.handoverRecords.find((row) => row.id === mutation.data.handoverId);
    if (!existing) return fail("not_found");
    if (!scopeMatches(state, existing) || !actorCanTransition(actor, existing, mutation.data.to, state.departments)) return fail("denied");
    const transitioned = transitionHandover(existing, mutation.data.from, mutation.data.to, at, online);
    if (!transitioned.ok) return fail(transitioned.error);
    const record = transitioned.value;
    const action = mutation.data.to === "submitted" ? "submitted"
      : mutation.data.to === "under_review" ? "review_started"
        : mutation.data.to === "returned_for_correction" ? "returned"
          : mutation.data.to === "draft" ? "updated" : mutation.data.to;
    const event: HandoverAuditLog = {
      ...audit(state, existing, actor, mutation, action, at, mutation.data.note.trim()),
      to_status: record.status,
    };
    const needsSignature = ["approved", "accepted", "completed"].includes(record.status);
    const signature: HandoverSignature | undefined = needsSignature ? {
      id: `handover-signature-${mutation.clientUuid}`,
      tenant_id: existing.tenant_id,
      school_slug: existing.school_slug,
      handover_id: existing.id,
      signer_id: actor.id,
      signer_name: actor.fullName,
      signer_role: record.status === "accepted" ? "incoming" : "reviewer",
      signature_key: `local:${mutation.clientUuid}`,
      signed_at: at,
    } : undefined;
    return {
      ok: true,
      value: record,
      patch: {
        handoverRecords: state.handoverRecords.map((row) => row.id === record.id ? record : row),
        handoverAudits: [event, ...state.handoverAudits],
        ...(signature ? { handoverSignatures: [...state.handoverSignatures, signature] } : {}),
      },
    };
  }

  if (mutation.kind === "save_discrepancy") {
    const input = mutation.data;
    const record = state.handoverRecords.find((row) => row.id === input.handover_id);
    if (!record) return fail("not_found");
    if (!scopeMatches(state, input) || !scopeMatches(state, record) || !handoverContentMutable(record.status)
      || !handoverVisibleToActor(record, actor, state.departments, state.roleHolders, { id: state.tenantId, slug: state.tenantSlug }, at.slice(0, 10))
      || !input.description.trim()) return fail("denied");
    const saved: HandoverDiscrepancy = { ...input, author_id: actor.id, author_name: actor.fullName, description: input.description.trim(), updated_at: at };
    const event = audit(state, record, actor, mutation, "discrepancy_saved", at, saved.description);
    return {
      ok: true,
      value: record,
      patch: {
        handoverDiscrepancies: [saved, ...state.handoverDiscrepancies.filter((row) => row.id !== saved.id)],
        handoverAudits: [event, ...state.handoverAudits],
      },
    };
  }

  const input = mutation.data;
  const record = state.handoverRecords.find((row) => row.id === input.handover_id);
  if (!record) return fail("not_found");
  const department = state.departments.find((row) => row.id === record.department_id && row.tenant_id === state.tenantId);
  if (!scopeMatches(state, input) || !scopeMatches(state, record) || record.status !== "under_review"
    || (!manager(actor.role) && !(financeReviewer(actor.role) && department?.standardKey === "finance"))
    || !state.handoverItems.some((row) => row.id === input.handover_item_id && row.handover_id === record.id && scopeMatches(state, row))) return fail("denied");
  const saved: HandoverVerification = { ...input, verifier_id: actor.id, verifier_name: actor.fullName, created_at: at };
  const event = audit(state, record, actor, mutation, "verified", at, saved.notes.trim());
  return {
    ok: true,
    value: record,
    patch: {
      handoverVerifications: [saved, ...state.handoverVerifications.filter((row) => row.id !== saved.id)],
      handoverAudits: [event, ...state.handoverAudits],
    },
  };
}
