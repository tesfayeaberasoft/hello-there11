import { describe, expect, it } from "vitest";
import { navFor } from "@/components/layout/nav-config";
import { can } from "@/lib/permissions";
import { workspaceAllows } from "@/lib/rules/phase3";
import type { Role } from "@/types/models";
import { legacyAuthedRedirectTarget } from "@/lib/rules/tenant-routing";
import { validateSlug } from "@/lib/rules/schools";

const viewers: Role[] = ["manager", "school_manager", "secretary", "membership_head", "education_head", "communication_head", "finance_head", "asset_head", "mezmur_head", "arts_head", "development_head"];

describe("historical navigation and route access", () => {
  it.each(viewers)("%s receives exactly one history menu and can open the dashboard", (role) => {
    expect(can(role, "history.view")).toBe(true);
    expect(navFor(role).filter((item) => item.key === "history")).toHaveLength(1);
    expect(navFor(role).find((item) => item.key === "history")?.to).toBe("/history");
    expect(workspaceAllows(role, "/baja/history")).toBe(true);
    expect(workspaceAllows(role, "/baja/history/timeline")).toBe(true);
    expect(workspaceAllows(role, "/baja/history/report")).toBe(true);
  });

  it.each(["student", "teacher", "department_member"] as Role[])("%s cannot see or open history", (role) => {
    expect(can(role, "history.view")).toBe(false);
    expect(navFor(role).some((item) => item.key === "history")).toBe(false);
    expect(workspaceAllows(role, "/baja/history")).toBe(false);
    expect(workspaceAllows(role, "/baja/history/students")).toBe(false);
    expect(workspaceAllows(role, "/baja/history/timeline")).toBe(false);
    expect(workspaceAllows(role, "/baja/history/report")).toBe(false);
  });

  it("matches category routes to each head's detailed access", () => {
    expect(workspaceAllows("membership_head", "/baja/history/students")).toBe(true);
    expect(workspaceAllows("membership_head", "/baja/history/education")).toBe(false);
    expect(workspaceAllows("education_head", "/baja/history/education")).toBe(true);
    expect(workspaceAllows("finance_head", "/baja/history/departments")).toBe(true);
    expect(workspaceAllows("finance_head", "/baja/history/students")).toBe(false);
    expect(workspaceAllows("school_manager", "/baja/history/education")).toBe(true);
  });

  it("reserves the history root so a school cannot collide with legacy history routes", () => {
    expect(validateSlug("history", [])).toBe("reserved");
  });

  it.each(["", "/timeline", "/report", "/students", "/finance", "/documents", "/closing", "/audit"])("preserves legacy history%s deep links when redirecting into the signed-in school", (suffix) => {
    const result = legacyAuthedRedirectTarget(`/history${suffix}`, { userId: "manager", token: "test-session", tenantSlug: "baja" }, slug => slug === "baja");
    expect(result.target).toEqual({ to: `/$schoolSlug/history${suffix}`, params: { schoolSlug: "baja" } });
  });
});
