import { t } from '@/i18n';
import type { DbData } from '@/stores/db';
import type { Department } from '@/types/models';

/** Sort a copy, retaining persisted IDs, custom names and custom departments. */
export function numberedDepartments(departments: Department[], tenantId: string) {
  const standards = t.organization.standardDepartments;
  const rank = (d: Department) => standards.findIndex(s => s.key === d.standardKey || s.name === d.name);
  return departments.filter(d => d.tenant_id === tenantId)
    .map((department, index) => ({ department, index }))
    .sort((a, b) => (rank(a.department) < 0 ? standards.length : rank(a.department)) - (rank(b.department) < 0 ? standards.length : rank(b.department)) || a.index - b.index)
    .map(({ department }, index) => ({ ...department, name: standards.find(s => s.key === department.standardKey)?.name ?? department.name, serial: index + 1 }));
}

type MembershipData = Pick<DbData, 'departments' | 'students' | 'users' | 'departmentMembers' | 'leadershipAssignments' | 'roleHolders'> & { tenantId: string | null };

/** Canonical lifecycle wins over stale account/legacy links; count people once. */
export function departmentMemberCount(data: MembershipData, departmentId: string, tenantId: string): number {
  if (data.tenantId !== tenantId || !data.departments.some(d => d.id === departmentId && d.tenant_id === tenantId)) return 0;
  const students = data.students.filter(s => s.tenantId === tenantId && s.status === 'active');
  const history = data.leadershipAssignments.filter(a => a.tenant_id === tenantId);
  const ids = new Set(history.filter(a => a.departmentId === departmentId && a.status === 'active' && !a.endDate && students.some(s => s.id === a.studentId)).map(a => a.studentId));
  for (const holder of data.roleHolders) {
    if (holder.tenant_id === tenantId && holder.departmentId === departmentId && (!holder.status || holder.status === 'active') && !holder.endDate && !history.some(a => a.studentId === holder.studentId) && students.some(s => s.id === holder.studentId)) ids.add(holder.studentId);
  }
  for (const user of data.users) {
    if (user.tenantId === tenantId && user.active && user.departmentId === departmentId && user.studentId && students.some(s => s.id === user.studentId) && !history.some(a => a.studentId === user.studentId)) ids.add(user.studentId);
  }
  // Legacy member rows are owned by the already activated tenant dataset and parent department.
  const names = new Set(students.filter(s => ids.has(s.id)).map(s => s.fullName.trim()));
  const legacy = new Set(data.departmentMembers.filter(m => (!m.tenant_id || m.tenant_id === tenantId) && m.departmentId === departmentId && !names.has(m.name.trim())).map(m => `${m.name.trim()}|${m.phone.trim()}`));
  return ids.size + legacy.size;
}