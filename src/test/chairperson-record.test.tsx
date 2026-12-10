import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useDb, tenantSeedData } from '@/stores/db';
import { useTenant } from '@/stores/tenant';
import { usePlatform } from '@/stores/platform';
import { useAuth } from '@/stores/auth';
import { managerToUser } from '@/lib/rules/schools';
import { ensureChairpersonStudent, chairpersonHistory } from '@/lib/rules/chairperson-student';
import { studentResponsibilities } from '@/lib/rules/student-years';
import { nextStudentCode } from '@/lib/rules/membership';
import { StudentProfile } from '@/components/students/StudentProfile';
import { StudentsPage } from '@/components/students/StudentsPage';
import { t } from '@/i18n';

vi.mock('@tanstack/react-router', () => ({ useParams: () => ({ schoolSlug: 'chair-refinement' }), useNavigate: () => vi.fn(), useRouterState: () => ({}) }));
const year = { id: 'chair-year', name: '2019', startDate: '2026-09-11', endDate: '2027-09-10', status: 'active' as const };
function register() {
  const school = useTenant.getState().registerSchool({ slug: 'chair-refinement', schoolName: 'ሙከራ', location: '', phone: '', email: '', status: 'active' });
  const manager = usePlatform.getState().assignManager(school.id, { username: 'chair.test', fullName: 'የሙከራ ሰብሳቢ', phone: '' });
  const data = tenantSeedData(school, { ...managerToUser(manager), password: manager.password! });
  data.academicYears = [year];
  ensureChairpersonStudent(data, school);
  useDb.getState().activateTenant(school, data.users[0]);
  useDb.setState({ ...data, tenantId: school.id, tenantSlug: school.slug });
  useAuth.getState().setSession(manager.id, 'test', school.slug);
  return { school, data, student: data.students[0]!, account: data.users[0]! };
}
beforeEach(() => { localStorage.clear(); usePlatform.setState({ managers: [] }); useAuth.getState().clear(); });
afterEach(() => { cleanup(); useAuth.getState().clear(); });
describe('Chairperson student record refinements', () => {
  it('allocates the first standard student code after school registration and manager assignment', () => {
    const { school, student, account } = register();
    expect(student.code).toBe('ቅሚ-001');
    expect(student).toMatchObject({ tenantId: school.id, schoolSlug: school.slug, classId: '', enrollments: [] });
    expect(account.studentId).toBe(student.id);
    expect(nextStudentCode([student])).toBe('ቅሚ-002');
    useDb.getState().activateTenant(null);
    useDb.getState().activateTenant(school);
    expect(useDb.getState().students.find(s => s.id === student.id)?.code).toBe('ቅሚ-001');
  });
  it('upgrades CP codes using the local prefix and first unused number, without changing history or credentials', () => {
    const { school, data, student, account } = register();
    student.code = 'CP-mgr-legacy';
    data.students.push({ ...student, id: 'existing', code: 'ሙከ-001' }, { ...student, id: 'later', code: 'ሙከ-009' }, { ...student, id: 'foreign', tenantId: 'foreign', schoolSlug: 'foreign', code: 'ሙከ-002' });
    const identity = student.id, password = account.password, enrollments = student.enrollments;
    ensureChairpersonStudent(data, school); ensureChairpersonStudent(data, school);
    expect(student.code).toBe('ሙከ-002');
    expect(student.id).toBe(identity); expect(student.enrollments).toBe(enrollments); expect(account.password).toBe(password);
    expect(data.students[3]?.code).toBe('ሙከ-002');
  });
  it('preserves an already valid student code', () => {
    const { data, school, student } = register(); student.code = 'ቅሚ-015';
    ensureChairpersonStudent(data, school); expect(student.code).toBe('ቅሚ-015');
  });
  it('shows Chairperson responsibilities even before class assignment', () => {
    const { data, school, student } = register();
    expect(studentResponsibilities({ ...data, tenantId: school.id, tenantSlug: school.slug }, student, year)).toEqual([t.roles.manager]);
    render(<StudentsPage />);
    const row = screen.getByRole('row', { name: new RegExp(student.fullName) });
    expect(within(row).getByText(t.roles.manager)).toBeInTheDocument();
  });
  it('omits suspend and password reset while exposing recorded appointment history', () => {
    const { student, account } = register(); render(<StudentProfile id={student.id} embedded />);
    expect(screen.queryByRole('button', { name: t.students.suspend })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.admin.resetPassword })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: t.membershipLeadership.profileTabs.leadership }));
    expect(within(screen.getByRole('tabpanel')).getByText(t.roles.manager)).toBeInTheDocument();
    expect(chairpersonHistory([account], student, { id: student.tenantId!, slug: student.schoolSlug! })?.startDate).toBe(account.createdAt.slice(0, 10));
    expect(useDb.getState().leadershipAssignments.filter(a => a.studentId === student.id)).toHaveLength(1);
  });
  it('omits status editing and preserves the Chairperson status on profile save', () => {
    const { student } = register(); render(<StudentProfile id={student.id} embedded />);
    fireEvent.click(screen.getByRole('button', { name: t.students.edit }));
    expect(screen.queryByText(t.students.status, { selector: 'label' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(t.students.notes), { target: { value: 'ማስታወሻ' } });
    fireEvent.click(screen.getByRole('button', { name: t.students.save }));
    expect(useDb.getState().students.find(s => s.id === student.id)).toMatchObject({ status: 'active', notes: 'ማስታወሻ' });
  });
  it('keeps ordinary student account controls and status editing', () => {
    const { data, student } = register();
    const ordinary = { ...student, id: 'ordinary', code: 'ቅሚ-002', username: 'ordinary' };
    useDb.setState({ students: [...data.students, ordinary], users: [...data.users, { ...data.users[0]!, id: 'ordinary-account', role: 'student', studentId: ordinary.id, username: 'ordinary' }] });
    render(<StudentProfile id={ordinary.id} embedded />);
    expect(screen.getByRole('button', { name: t.students.suspend })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.admin.resetPassword })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.students.edit }));
    expect(screen.getByText(t.students.status, { selector: 'label' })).toBeInTheDocument();
  });
  it('does not project a foreign-school or unrelated account as Chairperson history', () => {
    const { school, account, student } = register();
    expect(chairpersonHistory([{ ...account, schoolSlug: 'foreign' }], student, school)).toBeUndefined();
    expect(chairpersonHistory([{ ...account, studentId: 'other' }], student, school)).toBeUndefined();
    expect(chairpersonHistory([account], { ...student, tenantId: 'foreign' }, school)).toBeUndefined();
  });
});
