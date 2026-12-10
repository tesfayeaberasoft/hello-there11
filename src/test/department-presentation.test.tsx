import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { numberedDepartments, departmentMemberCount } from '@/lib/rules/department-presentation';
import { defaultOrganization } from '@/lib/rules/organization';
import { tenantSeedData, useDb } from '@/stores/db';
import { DepartmentEditor } from '@/components/organization/DepartmentEditor';
import { t } from '@/i18n';
import type { LeadershipAssignment } from '@/features/leadership/types/leadership.types';

const keys = ['secretary', 'membership', 'education', 'communication', 'development', 'finance', 'assets', 'mezmur', 'arts'];
function fixture(tenantId = 'school-a') {
  const data = tenantSeedData({ id: tenantId, slug: tenantId, schoolName: tenantId });
  const sample = tenantSeedData({ id: 'school-baja', slug: 'baja', schoolName: 'ባጃ' }).students[0];
  if (!sample) throw new Error('Missing fixture student');
  data.students = [{ ...sample, id: 'student-a', tenantId, fullName: 'አባል አንድ', status: 'active' }];
  data.users = [];
  data.departmentMembers = [];
  data.roleHolders = [];
  data.leadershipAssignments = [];
  return { ...data, tenantId };
}
function assignment(tenantId: string, departmentId: string, extras: Partial<LeadershipAssignment> = {}): LeadershipAssignment {
  return { id: 'appointment', tenant_id: tenantId, departmentId, studentId: 'student-a', positionId: 'position', startDate: '2026-01-01', status: 'active', ...extras };
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('school department ordering and membership', () => {
  it.each(['school-a', 'school-b'])('orders and numbers all nine departments for %s without leaking another school', tenantId => {
    const own = defaultOrganization(tenantId).departments.reverse();
    const before = own.map(d => d.id);
    const actual = numberedDepartments([...own, ...defaultOrganization('other').departments], tenantId);
    expect(actual.map(d => d.standardKey)).toEqual(keys);
    expect(actual.map(d => d.serial)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(actual.map(d => d.tenant_id)).toEqual(Array(9).fill(tenantId));
    expect(own.map(d => d.id)).toEqual(before);
  });
  it('keeps custom departments after the nine defaults without deleting records', () => {
    const own = defaultOrganization('school-a').departments;
    const first = own[0];
    if (!first) throw new Error('Missing department');
    const actual = numberedDepartments([{ ...first, id: 'custom', standardKey: 'custom', name: 'ልዩ ክፍል' }, ...own], 'school-a');
    expect(actual.at(-1)?.id).toBe('custom');
    expect(actual.at(-1)?.serial).toBe(10);
  });
  it('counts a live student assignment rather than the stale empty legacy list', () => {
    const data = fixture();
    data.leadershipAssignments = [assignment(data.tenantId, 'org-education')];
    expect(departmentMemberCount(data, 'org-education', data.tenantId)).toBe(1);
    data.leadershipAssignments = [];
    expect(departmentMemberCount(data, 'org-education', data.tenantId)).toBe(0);
  });
  it('counts people once across duplicate appointments, legacy members and account links', () => {
    const data = fixture();
    data.leadershipAssignments = [assignment(data.tenantId, 'org-education'), assignment(data.tenantId, 'org-education', { id: 'second-position' })];
    data.departmentMembers = [{ id: 'legacy', departmentId: 'org-education', name: 'አባል አንድ', phone: '', roleTitle: 'አባል', joinedDate: '2026-01-01' }, { id: 'other-member', departmentId: 'org-education', name: 'አባል ሁለት', phone: '', roleTitle: 'አባል', joinedDate: '2026-01-01' }];
    expect(departmentMemberCount(data, 'org-education', data.tenantId)).toBe(2);
  });
  it('does not revive ended assignments through stale student account links', () => {
    const data = fixture();
    data.leadershipAssignments = [assignment(data.tenantId, 'org-education', { status: 'removed', endDate: '2026-02-01' })];
    data.users = [{ id: 'user', studentId: 'student-a', tenantId: data.tenantId, departmentId: 'org-education', fullName: 'አባል አንድ', username: 'member', email: '', phone: '', role: 'student', active: true, failedLogins: 0, createdAt: '2026-01-01' }];
    expect(departmentMemberCount(data, 'org-education', data.tenantId)).toBe(0);
  });
  it('isolates two schools even when department IDs and student IDs are identical', () => {
    const a = fixture('school-a'); const b = fixture('school-b');
    a.leadershipAssignments = [assignment('school-a', 'org-education'), assignment('school-b', 'org-education')];
    a.departmentMembers = [{ id: 'foreign', tenant_id: 'school-b', departmentId: 'org-education', name: 'ሌላ ትምህርት ቤት', roleTitle: 'አባል', phone: '', joinedDate: '2026-01-01' }];
    b.leadershipAssignments = a.leadershipAssignments;
    expect(departmentMemberCount(a, 'org-education', 'school-a')).toBe(1);
    expect(departmentMemberCount(b, 'org-education', 'school-b')).toBe(1);
    expect(departmentMemberCount(a, 'org-education', 'school-b')).toBe(0);
  });
  it('counts office Chairperson and Secretary from current canonical appointments', () => {
    const data = fixture(); const student = data.students[0];
    if (!student) throw new Error('Missing student');
    data.students.push({ ...student, id: 'secretary-student', fullName: 'ፀሐፊ' });
    data.leadershipAssignments = [assignment(data.tenantId, 'org-secretary'), assignment(data.tenantId, 'org-secretary', { id: 'secretary', studentId: 'secretary-student' })];
    expect(departmentMemberCount(data, 'org-secretary', data.tenantId)).toBe(2);
  });
});

describe('department metadata forms preserve leadership', () => {
  it('creates department metadata without appointing a head', () => {
    const save = vi.fn((_change: Parameters<ReturnType<typeof useDb.getState>['applyOrganizationChange']>[0]) => ({ ok: true as const, value: undefined }));
    useDb.setState({ ...fixture(), applyOrganizationChange: save });
    render(<DepartmentEditor onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(t.organization.department), { target: { value: 'አዲስ ክፍል' } });
    fireEvent.click(screen.getByRole('button', { name: t.actions.save }));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]?.[0]).toMatchObject({ entity: 'department', record: { name: 'አዲስ ክፍል', leaderName: '', tenant_id: 'school-a' } });
    expect(save.mock.calls[0]?.[0]).not.toHaveProperty('record.headUserId');
  });
  it('edits metadata without removing or replacing the existing head', () => {
    const save = vi.fn((_change: Parameters<ReturnType<typeof useDb.getState>['applyOrganizationChange']>[0]) => ({ ok: true as const, value: undefined }));
    useDb.setState({ ...fixture(), applyOrganizationChange: save });
    const base = defaultOrganization('school-a').departments[0];
    if (!base) throw new Error('Missing department');
    render(<DepartmentEditor department={{ ...base, headUserId: 'existing-student-head', leaderName: 'ነባር ኃላፊ' }} onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole('textbox', { name: new RegExp(t.labels.description) }), { target: { value: 'የተሻሻለ መግለጫ' } });
    fireEvent.click(screen.getByRole('button', { name: t.actions.save }));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]?.[0]).toMatchObject({ record: { id: base.id, headUserId: 'existing-student-head', leaderName: 'ነባር ኃላፊ', description: 'የተሻሻለ መግለጫ' } });
  });
});
