export const HANDOVER_STATUSES = [
  "draft",
  "submitted",
  "under_review",
  "returned_for_correction",
  "approved",
  "accepted",
  "completed",
] as const;

export type HandoverStatus = (typeof HANDOVER_STATUSES)[number];
export type HandoverType = "regular" | "term_end" | "transfer" | "emergency";
export type HandoverSourceType = "asset" | "finance_transaction" | "document" | "task" | "department_record" | "other";

interface HandoverScoped {
  id: string;
  tenant_id: string;
  school_slug: string;
}

/** The report owns leadership-name snapshots so later account changes never rewrite history. */
export interface HandoverRecord extends HandoverScoped {
  department_id: string;
  handover_type: HandoverType;
  title: string;
  outgoing_leader_id: string;
  outgoing_student_id?: string;
  outgoing_leader_name: string;
  incoming_leader_id: string;
  incoming_student_id?: string;
  incoming_leader_name: string;
  status: HandoverStatus;
  notes: string;
  version: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/** References operational records; assets and ledger transactions are never copied into handover storage. */
export interface HandoverItem extends HandoverScoped {
  handover_id: string;
  source_record_type: HandoverSourceType;
  source_record_id: string;
  note: string;
}

export interface HandoverVerification extends HandoverScoped {
  handover_id: string;
  handover_item_id: string;
  verifier_id: string;
  verifier_name: string;
  result: "pending" | "verified" | "issue_found";
  notes: string;
  created_at: string;
}

export interface HandoverDiscrepancy extends HandoverScoped {
  handover_id: string;
  handover_item_id?: string;
  author_id: string;
  author_name: string;
  description: string;
  status: "draft" | "open" | "resolved";
  created_at: string;
  updated_at: string;
}

export interface HandoverAttachment extends HandoverScoped {
  handover_id: string;
  file_name: string;
  content_type: string;
  size: number;
  storage_key: string;
  created_at: string;
}

export interface HandoverSignature extends HandoverScoped {
  handover_id: string;
  signer_id: string;
  signer_name: string;
  signer_role: "outgoing" | "incoming" | "reviewer";
  signature_key: string;
  signed_at: string;
}

export interface HandoverAuditLog extends HandoverScoped {
  handover_id: string;
  actor_id: string;
  actor_name: string;
  action: "created" | "updated" | "submitted" | "review_started" | "returned" | "approved" | "accepted" | "completed" | "discrepancy_saved" | "verified";
  from_status?: HandoverStatus;
  to_status?: HandoverStatus;
  details: string;
  created_at: string;
  client_uuid: string;
}

export interface HandoverDraftBundle {
  record: HandoverRecord;
  items: HandoverItem[];
  discrepancies: HandoverDiscrepancy[];
  attachments: HandoverAttachment[];
  expectedVersion?: number;
}

export type HandoverMutation =
  | { kind: "save_draft"; data: HandoverDraftBundle; clientUuid: string }
  | { kind: "transition"; data: { handoverId: string; from: HandoverStatus; to: HandoverStatus; note: string }; clientUuid: string }
  | { kind: "save_discrepancy"; data: HandoverDiscrepancy; clientUuid: string }
  | { kind: "verify"; data: HandoverVerification; clientUuid: string };

export interface HandoverFilters {
  departmentId: string;
  status: string;
  outgoingLeaderId: string;
  incomingLeaderId: string;
  fromDate: string;
  toDate: string;
  handoverType: string;
}
