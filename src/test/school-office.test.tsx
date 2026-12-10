import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { tenantSeedData, useDb } from '@/stores/db';
import { useAuth } from '@/stores/auth';
import { ensureSchoolOffice, officePresentationActor, isOfficeChairperson, type OfficeRole } from '@/lib/rules/school-office';
import { departmentWorkspaceActor, workspaceAssignments } from '@/lib/rules/department-workspace';
import { assignLeader, endLeadershipAssignment, transferLeadershipAssignment } from '@/features/leadership/services/leadershipService';
import { MembershipLifecycle } from '@/components/membership/MembershipLifecycle';
import { can } from '@/lib/permissions';
import { t } from '@/i18n';
import { studentResponsibilities } from '@/lib/rules/student-years';
import { StudentProfile } from '@/components/students/StudentProfile';

vi.mock('@tanstack/react-router', () => ({ useParams: () => ({ schoolSlug: 'office-test' }), useNavigate: () => vi.fn(), useRouterState: () => ({}) }));
const tenant = { id: 'school-office-test', slug: 'office-test', schoolName: 'ሙከራ' };
function fixture() {
  const data = tenantSeedData(tenant);
  const student = { ...tenantSeedData({ id: 'school-baja', slug: 'baja', schoolName: 'ባጃ' }).students[0]!, id: 'office-student', tenantId: tenant.id, schoolSlug: tenant.slug, joinDate: '2026-09-11', status: 'active' as const };
  const user = { id: 'office-user', studentId: student.id, username: 'office-student', fullName: student.fullName, email: '', phone: '', role: 'student' as const, active: true, failedLogins: 0, tenantId: tenant.id, schoolSlug: tenant.slug, createdAt: '2026-09-11', password: 'unchanged' };
  data.students = [student]; data.users = [user]; data.leadershipAssignments = [];
  data.membershipEnrollments = [{ id: 'office-enrollment', tenant_id: tenant.id, studentId: student.id, academicYearId: 'year', classId: student.classId, enrollmentDate: student.joinDate, status: 'active' }];
  ensureSchoolOffice(data, tenant);
  const state = () => ({ tenantId: tenant.id, students: data.students, enrollments: data.membershipEnrollments, positions: data.leadershipPositions, assignments: data.leadershipAssignments, policies: data.leadershipPolicies });
  const position = (role: OfficeRole) => data.leadershipPositions.find(p => p.officeRole === role)!;
  const appoint = (role: OfficeRole) => {
    const p = position(role);
    const result = assignLeader(state(), { id: `assignment-${role}`, studentId: student.id, departmentId: p.departmentId, positionId: p.id, startDate: '2026-09-11' });
    if (!result.ok) throw new Error(result.error);
    data.leadershipAssignments = result.value;
  };
  return { data, student, user, state, position, appoint };
}
beforeEach(() => { localStorage.clear(); useAuth.getState().clear(); });
afterEach(() => { cleanup(); useAuth.getState().clear(); });
describe('school office canonical lifecycle', () => {
  it.each(['office-test', 'second-school'])('seeds exactly three tenant-owned office defaults in %s without duplicating them', slug => {
    const school = { id: `school-${slug}`, slug, schoolName: 'ሙከራ' };
    const data = tenantSeedData(school); ensureSchoolOffice(data, school); ensureSchoolOffice(data, school);
    const office = data.departments.find(d => d.standardKey === 'secretary')!;
    expect(office.name).toBe('የሰንበት ትምህርት ቤቱ ጽሕፈት ቤት');
    expect(data.leadershipPositions.filter(p => p.departmentId === office.id && p.tenant_id === school.id).map(p => p.officeRole).sort()).toEqual(['chairperson', 'secretary', 'vice_chairperson']);
  });
  it('upgrades an existing Secretary position in place and preserves its assignment', () => {
    const { data, position, appoint } = fixture(); appoint('secretary');
    const p = position('secretary'); const id = p.id; delete p.officeRole; p.name = 'ጸሐፊ';
    ensureSchoolOffice(data, tenant); expect(position('secretary').id).toBe(id); expect(data.leadershipAssignments[0]?.positionId).toBe(id);
  });
  it('grants Chairperson presentation without changing student identity, password or saved role', () => {
    const { data, user, appoint } = fixture(); appoint('chairperson');
    const actor = officePresentationActor(user, data, tenant);
    expect(actor).toMatchObject({ id: user.id, studentId: user.studentId, role: 'manager', password: 'unchanged' });
    expect(can(actor?.role, 'leadership.manage')).toBe(true); expect(user.role).toBe('student');
  });
  it('termination revokes Chairperson powers and initialization never revives them', () => {
    const { data, user, state, appoint } = fixture(); appoint('chairperson');
    const ended = endLeadershipAssignment(state(), 'assignment-chairperson', { endDate: '2026-12-01', status: 'removed', reason: 'ሹመት ተቋርጧል' });
    expect(ended.ok).toBe(true); if (!ended.ok) return;
    data.leadershipAssignments = ended.value; ensureSchoolOffice(data, tenant);
    expect(officePresentationActor(user, data, tenant)?.role).toBe('student');
    expect(can(officePresentationActor(user, data, tenant)?.role, 'leadership.manage')).toBe(false);
  });
  it('transfer atomically removes Chairperson access and grants only Secretary workspace access', () => {
    const { data, user, student, state, position, appoint } = fixture(); appoint('chairperson'); const p = position('secretary');
    const transferred = transferLeadershipAssignment(state(), 'assignment-chairperson', { id: 'next-secretary', studentId: student.id, departmentId: p.departmentId, positionId: p.id, transferDate: '2026-12-01' });
    expect(transferred.ok).toBe(true); if (!transferred.ok) return;
    data.leadershipAssignments = transferred.value;
    expect(officePresentationActor(user, data, tenant)?.role).toBe('student');
    const actor = departmentWorkspaceActor(user, workspaceAssignments(data.leadershipAssignments, data.leadershipPositions, []), data.departments, tenant, '2026-12-10', p.departmentId, data.leadershipPolicies);
    expect(actor?.role).toBe('secretary'); expect(can(actor?.role, 'leadership.manage')).toBe(false); expect(can(actor?.role, 'secretary.manage')).toBe(true);
  });
  it('Vice Chairperson retains student identity and cannot enter Secretary tools', () => {
    const { data, user, position, appoint } = fixture(); appoint('vice_chairperson');
    expect(officePresentationActor(user, data, tenant)?.role).toBe('student');
    expect(departmentWorkspaceActor(user, workspaceAssignments(data.leadershipAssignments, data.leadershipPositions, []), data.departments, tenant, '2026-12-10', position('vice_chairperson').departmentId, data.leadershipPolicies)).toBeUndefined();
  });
  it('rejects a second concurrent appointment while allowing reappointment after termination', () => {
    const { data, student, state, position, appoint } = fixture(); appoint('chairperson'); const p = position('secretary');
    const input = { id: 'second', studentId: student.id, departmentId: p.departmentId, positionId: p.id, startDate: '2026-12-01' };
    expect(assignLeader(state(), input)).toMatchObject({ ok: false, error: 'multiple_assignments_forbidden' });
    const ended = endLeadershipAssignment(state(), 'assignment-chairperson', { endDate: '2026-12-01', status: 'completed', reason: 'ተጠናቋል' });
    if (!ended.ok) throw new Error(ended.error); data.leadershipAssignments = ended.value;
    expect(assignLeader(state(), input).ok).toBe(true);
  });
  it('foreign school identifiers never grant office access', () => {
    const { data, user, appoint } = fixture(); appoint('chairperson');
    expect(officePresentationActor(user, data, { id: 'foreign', slug: 'foreign' })).toBeUndefined();
    expect(isOfficeChairperson(data, user.studentId, { id: 'foreign', slug: 'foreign' })).toBe(false);
  });
  it('bootstraps the registered Chairperson in the office roster once and revokes native account powers after ending', () => {
    const { data, user, student } = fixture(); const native = { ...user, role: 'manager' as const }; data.users = [native];
    ensureSchoolOffice(data, tenant); ensureSchoolOffice(data, tenant);
    expect(data.leadershipAssignments).toHaveLength(1); expect(isOfficeChairperson(data, student.id, tenant)).toBe(true);
    data.leadershipAssignments[0]!.status = 'removed'; ensureSchoolOffice(data, tenant);
    expect(officePresentationActor(native, data, tenant)?.role).toBe('student'); expect(data.leadershipAssignments).toHaveLength(1);
    const year = { id: 'year', name: '2019', startDate: '2026-09-11', endDate: '2027-09-10', status: 'active' as const };
    expect(studentResponsibilities({ ...data, tenantId: tenant.id, tenantSlug: tenant.slug }, student, year)).not.toContain(t.organization.officeRoles.chairperson);
  });
  it('office roster shows Chairperson and Secretary while Chairperson detail omits block/reset actions', () => {
    const { data, user, student, position, appoint } = fixture(); appoint('chairperson');
    const secretary = { ...student, id: 'secretary-student', fullName: 'የሙከራ ፀሐፊ' }; data.students.push(secretary);
    const p = position('secretary'); data.leadershipAssignments.push({ id: 'secretary-assignment', tenant_id: tenant.id, studentId: secretary.id, departmentId: p.departmentId, positionId: p.id, startDate: '2026-09-11', status: 'active' });
    useDb.setState({ ...data, tenantId: tenant.id, tenantSlug: tenant.slug }); useAuth.getState().setSession(user.id, 'test', tenant.slug);
    render(<MembershipLifecycle mode="leadership" departmentId={p.departmentId} />);
    expect(screen.getByRole('row', { name: new RegExp(secretary.fullName) })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('row', { name: new RegExp(student.fullName) }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByRole('button', { name: t.admin.deactivate })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: t.admin.resetPassword })).not.toBeInTheDocument();
    expect(useDb.getState().resetLeaderPassword(student.id, 'new-password').ok).toBe(false);
    expect(useDb.getState().setLeaderAccountActive(student.id, false, 'ሙከራ').ok).toBe(false);
  });
  it('revokes store write authority immediately after terminating the signed-in Chairperson', () => {
    const { data, user, appoint, position } = fixture(); appoint('chairperson');
    useDb.setState({ ...data, tenantId: tenant.id, tenantSlug: tenant.slug }); useAuth.getState().setSession(user.id, 'test', tenant.slug);
    expect(useDb.getState().endStudentLeadership('assignment-chairperson', { endDate: '2026-12-01', status: 'removed', reason: 'ሙከራ' }).ok).toBe(true);
    expect(useDb.getState().saveLeadershipPosition(position('secretary')).ok).toBe(false);
  });
  it('protects the Chairperson account in StudentProfile and permits ordinary profile edits without status changes', () => {
    const { data, user, student, appoint } = fixture(); appoint('chairperson');
    const year = { id: 'year', name: '2019', startDate: '2026-09-11', endDate: '2027-09-10', status: 'active' as const };
    data.academicYears = [year];
    student.classId = ''; student.birthDate = ''; student.joinDate = year.startDate;
    student.username = user.username;
    useDb.setState({ ...data, tenantId: tenant.id, tenantSlug: tenant.slug });
    useAuth.getState().setSession(user.id, 'test', tenant.slug);
    render(<StudentProfile id={student.id} embedded academicYearId={year.id} />);
    expect(screen.queryByRole('button', { name: t.students.suspend })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.admin.resetPassword })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.students.edit }));
    fireEvent.change(screen.getByLabelText(t.students.notes), { target: { value: 'ማረጋገጫ' } });
    fireEvent.click(screen.getByRole('button', { name: t.students.save }));
    const saved = useDb.getState().students.find(row => row.id === student.id);
    expect(saved?.notes).toBe('ማረጋገጫ');
    expect(saved?.status).toBe('active');
    expect(useDb.getState().users.find(row => row.id === user.id)?.password).toBe('unchanged');
  });
});
