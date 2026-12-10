import type { User, Student, AcademicYear } from '@/types/models';
import { inTenant, type LoginTenant } from './login';
import { t } from '@/i18n';

export const isChairperson = (user: User | undefined) => user?.role === 'manager' || user?.role === 'school_manager';

/** Resolve only the identity linked by a same-school Chairperson account. */
export function chairpersonAccount(users: readonly User[], student: Student, tenant: LoginTenant | undefined): User | undefined {
  if (!tenant || !inTenant(student, tenant)) return undefined;
  return users.find(user => isChairperson(user) && user.studentId === student.id && user.tenantId === tenant.id && inTenant(user, tenant));
}

/** First free school-local sequence; existing valid student codes are never renumbered. */
function chairpersonCode(students: readonly Student[], tenant: LoginTenant): string {
  const local = students.filter(student => inTenant(student, tenant));
  const prefix = local.map(student => student.code.match(/^(.+)-(\d+)$/)?.[1]).find(Boolean) ?? 'ቅሚ';
  const taken = new Set(local.map(student => student.code));
  let n = 1;
  while (taken.has(`${prefix}-${String(n).padStart(3, '0')}`)) n++;
  return `${prefix}-${String(n).padStart(3, '0')}`;
}

/** Read-only account appointment projection, not a department assignment or permission. */
export function chairpersonHistory(users: readonly User[], student: Student, tenant: LoginTenant | undefined) {
  const account = chairpersonAccount(users, student, tenant);
  return account ? { title: t.roles.manager, startDate: ((account.createdAt as string | undefined) ?? student.joinDate).slice(0, 10), active: account.active } : undefined;
}

const dateWithinYears = (date: string, years: readonly AcademicYear[]) => years.some(year => date >= year.startDate && date <= year.endDate);

/** Keep generated chairperson profiles in one real registration year, including legacy accounts predating all defined years. */
function registrationDate(account: User, years: readonly AcademicYear[]): string {
  const recorded = ((account.createdAt as string | undefined) ?? '').slice(0, 10);
  if (dateWithinYears(recorded, years)) return recorded;
  const target = years.find(year => year.status === 'active') ?? years.find(year => year.status !== 'closed') ?? years[0];
  return target?.startDate ?? recorded;
}

/** Idempotent, non-destructive identity link; never infer identity from a person's name. */
export function ensureChairpersonStudent(data: { users: User[]; students: Student[]; academicYears: AcademicYear[] }, tenant: LoginTenant): void {
  for (const account of data.users) {
    if (!isChairperson(account) || account.tenantId !== tenant.id || !inTenant(account, tenant)) continue;
    const id = account.studentId ?? `chairperson-student-${account.id}`;
    let student = data.students.find(row => row.id === id && inTenant(row, tenant));
    if (!student) {
      // A claimed foreign identity is not a license to create or relink that identity.
      if (data.students.some(row => row.id === id)) continue;
      student = { id, personId: id, code: chairpersonCode(data.students, tenant), username: account.username,
        tenantId: tenant.id, schoolSlug: tenant.slug, fullName: account.fullName,
        christianName: '', gender: 'M', birthDate: '', phone: account.phone, address: '',
        guardianName: '', guardianPhone: '', guardianRelation: '', photoConsent: false,
        classId: '', status: 'active', joinDate: registrationDate(account, data.academicYears), notes: '', enrollments: [] };
      data.students.push(student);
    } else if (id === `chairperson-student-${account.id}` && !student.classId && !student.enrollments.length && !dateWithinYears(student.joinDate, data.academicYears)) {
      // Upgrade only the generated, still-unassigned profile; never rewrite a real student's registration history.
      student.joinDate = registrationDate(account, data.academicYears);
    }
    if (student.code.startsWith('CP-')) student.code = chairpersonCode(data.students, tenant);
    account.studentId = student.id;
    account.schoolSlug ??= tenant.slug;
  }
}

export function chairpersonStudentActor(user: User | undefined, students: readonly Student[], tenant: LoginTenant, sessionSlug: string | null): User | undefined {
  if (!user?.active || !isChairperson(user) || sessionSlug !== tenant.slug || user.tenantId !== tenant.id || !inTenant(user, tenant)) return undefined;
  const student = students.find(row => row.id === user.studentId && inTenant(row, tenant) && row.status === 'active');
  if (!student) return undefined;
  return { ...user, fullName: student.fullName, role: 'student', classIds: student.classId ? [student.classId] : [] };
}
