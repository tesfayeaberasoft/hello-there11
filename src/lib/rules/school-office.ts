import type { Department, Student, User } from '@/types/models';
import type { LeadershipAssignment, LeadershipPosition } from '@/features/leadership/types/leadership.types';
import { inTenant, type LoginTenant } from './login';
import { t } from '@/i18n';

export type OfficeRole = 'chairperson' | 'vice_chairperson' | 'secretary';
export interface OfficeState {
  departments: Department[]; leadershipPositions: LeadershipPosition[];
  leadershipAssignments: LeadershipAssignment[]; students: Student[]; users: User[];
}
export function officeRole(position: LeadershipPosition | undefined): OfficeRole | undefined {
  return position?.officeRole;
}
export function activeOfficeAssignment(state: OfficeState, studentId: string | undefined, tenant: LoginTenant) {
  return state.leadershipAssignments.find(a => a.tenant_id === tenant.id && a.studentId === studentId && a.status === 'active' &&
    a.startDate <= new Date().toISOString().slice(0, 10) && (!a.endDate || a.endDate >= new Date().toISOString().slice(0, 10)) &&
    state.departments.some(d => d.id === a.departmentId && d.tenant_id === tenant.id && d.standardKey === 'secretary' && d.active !== false) &&
    state.leadershipPositions.some(p => p.id === a.positionId && p.tenant_id === tenant.id && p.departmentId === a.departmentId && p.active && p.officeRole));
}
/** Additive tenant upgrade: keep IDs/history and never revive a terminated appointment. */
export function ensureSchoolOffice(state: Partial<OfficeState>, tenant: LoginTenant): void {
  const department = state.departments?.find(d => d.tenant_id === tenant.id && d.standardKey === 'secretary');
  if (!department) return;
  state.leadershipPositions ??= [];
  state.leadershipAssignments ??= [];
  state.students ??= [];
  state.users ??= [];
  department.name = t.organization.officeName;
  const roles: OfficeRole[] = ['chairperson', 'vice_chairperson', 'secretary'];
  for (const role of roles) {
    const aliases = role === 'secretary' ? ['ፀሐፊ', 'ጸሐፊ'] : [t.organization.officeRoles[role]];
    let position = state.leadershipPositions.find(p => p.tenant_id === tenant.id && p.departmentId === department.id && (p.officeRole === role || aliases.includes(p.name)));
    if (!position) {
      position = { id: `${tenant.id}-office-${role}`, tenant_id: tenant.id, departmentId: department.id, name: t.organization.officeRoles[role], active: true, studentRequired: true, officeRole: role };
      state.leadershipPositions.push(position);
    } else Object.assign(position, { name: t.organization.officeRoles[role], officeRole: role, active: true, studentRequired: true });
  }
  const chair = state.leadershipPositions.find(p => p.tenant_id === tenant.id && p.departmentId === department.id && p.officeRole === 'chairperson');
  for (const user of state.users) {
    if (!chair || !user.active || !['manager', 'school_manager'].includes(user.role) || !inTenant(user, tenant) || !user.studentId) continue;
    const student = state.students.find(s => s.id === user.studentId && inTenant(s, tenant));
    if (!student || state.leadershipAssignments.some(a => a.tenant_id === tenant.id && a.studentId === student.id)) continue;
    state.leadershipAssignments.push({ id: `${tenant.id}-office-initial-${user.id}`, tenant_id: tenant.id, studentId: student.id, departmentId: department.id, positionId: chair.id, startDate: student.joinDate, status: 'active', appointmentMethod: 'appointment' });
  }
}
/** Same saved identity; current canonical lifecycle decides Chairperson powers on every read/write. */
export function officePresentationActor(user: User | undefined, state: OfficeState, tenant: LoginTenant): User | undefined {
  if (!user || !inTenant(user, tenant)) return undefined;
  if (!user.active || !user.studentId) return user;
  const student = state.students.find(s => s.id === user.studentId && s.status === 'active' && inTenant(s, tenant));
  const assignment = student ? activeOfficeAssignment(state, student.id, tenant) : undefined;
  const role = officeRole(state.leadershipPositions.find(p => p.id === assignment?.positionId && p.tenant_id === tenant.id));
  if (role === 'chairperson' && (user.role === 'student' || user.role === 'manager' || user.role === 'school_manager')) return { ...user, role: 'manager' };
  if (['manager', 'school_manager'].includes(user.role) && state.leadershipAssignments.some(a => a.tenant_id === tenant.id && a.studentId === user.studentId)) return { ...user, role: 'student' };
  return user;
}
export function isOfficeChairperson(state: OfficeState, studentId: string, tenant: LoginTenant): boolean {
  const assignment = activeOfficeAssignment(state, studentId, tenant);
  return state.leadershipPositions.some(p => p.tenant_id === tenant.id && p.id === assignment?.positionId && p.officeRole === 'chairperson');
}
