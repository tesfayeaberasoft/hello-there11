import { describe, expect, it } from "vitest";
import type { User } from "@/types/models";
import type { HandoverRecord } from "@/features/handover/types/handover.types";
import { actorCanTransition, departmentOperationsAllowed, filterHandovers, handoverMetrics, pendingHandoversByDepartment, transitionHandover, visibleHandovers } from "@/features/handover/rules/handoverRules";
import type { Department } from "@/types/models";
import { workspaceNavFor, workspacePrimaryNavFor } from "@/components/layout/nav-config";
import type { RoleHolder } from "@/types/models";

const base: HandoverRecord = {
  id: "h1", tenant_id: "t1", school_slug: "baja", department_id: "d1", handover_type: "regular", title: "ርክክብ",
  outgoing_leader_id: "u-out", outgoing_leader_name: "አስረካቢ", incoming_leader_id: "u-in", incoming_leader_name: "ተረካቢ",
  status: "approved", notes: "", version: 1, created_by: "m", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
};
const incoming = { id: "u-in", role: "finance_head", departmentId: "d1" } as User;
const manager = { id: "m", role: "school_manager" } as User;

describe("handover part 1", () => {
  it("blocks incoming leader operations until completed", () => {
    expect(departmentOperationsAllowed([base], incoming, "t1", "d1")).toBe(false);
    const department = { id: "d1", tenant_id: "t1", standardKey: "finance" } as Department;
    expect(visibleHandovers([base], incoming, [department], [], { id: "t1", slug: "baja" }, "2026-12-10").map(r => r.id)).toEqual(["h1"]);
    expect(actorCanTransition(incoming, base, "accepted", [department])).toBe(true);
    const holder: RoleHolder = { id: "a1", tenant_id: "t1", studentId: "s-in", departmentId: "d1", status: "active", since: "2026-01-01", roleTitle: "ኃላፊ", meetingsHeld: 0, meetingsAttended: 0 };
    const pending = [{ ...base, incoming_student_id: "s-in" }];
    for (const nav of [workspaceNavFor, workspacePrimaryNavFor]) {
      expect(nav("student", true, holder, [department], "2026-12-10", false, pending).map(item => item.key)).toEqual(["ld-handover", "ld-historical", "ld-back"]);
      expect(nav("student", false, holder, [department], "2026-12-10", false, pending).some(item => item.group === "department")).toBe(false);
    }
    expect(departmentOperationsAllowed([{ ...base, status: "completed" }], incoming, "t1", "d1")).toBe(true);
  });
  it("requires a live connection for approval, acceptance and completion", () => {
    for (const [from, to] of [["under_review", "approved"], ["approved", "accepted"], ["accepted", "completed"]] as const) {
      const record = { ...base, status: from };
      expect(transitionHandover(record, from, to, "x", false)).toEqual({ ok: false, error: "online_required" });
      expect(transitionHandover(record, from, to, "x", true)).toMatchObject({ ok: true, value: { status: to, version: 2 } });
    }
  });
  it("counts metrics and pending queues only for the active school", () => {
    const foreign = { ...base, id: "h2", tenant_id: "t2", school_slug: "other" };
    const foreignSlug = { ...base, id: "h4", school_slug: "other" };
    const done = { ...base, id: "h3", status: "completed" as const };
    const visible = visibleHandovers([base, foreign, foreignSlug, done], manager, [], [], { id: "t1", slug: "baja" }, "2026-12-10");
    expect(visible.map((r) => r.id)).toEqual(["h1", "h3"]);
    const m = handoverMetrics(visible);
    expect([m.total, m.approved, m.completed]).toEqual([2, 1, 1]);
    expect(pendingHandoversByDepartment(visible)).toEqual([{ departmentId: "d1", count: 1 }]);
    expect(filterHandovers(visible, { departmentId: "", status: "completed", outgoingLeaderId: "", incomingLeaderId: "", fromDate: "", toDate: "", handoverType: "" })).toHaveLength(1);
  });
});
