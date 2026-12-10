import { useState, type ReactNode } from 'react';
import { useDb } from '@/stores/db';
import { useCan, useCurrentUser } from '@/hooks/use-session';
import { DEFAULT_TENANT_ID } from '@/lib/rules/tenant-data';
import { departmentMemberCount, numberedDepartments } from '@/lib/rules/department-presentation';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { RequirePerm } from '@/components/common/RequirePerm';
import { EmptyState } from '@/components/common/EmptyState';
import { SearchInput } from '@/components/common/SearchInput';
import { DateText } from '@/components/common/DateText';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Records } from '@/components/finance/ModuleUi';
import { MembershipLifecycle } from '@/components/membership/MembershipLifecycle';
import { DepartmentEditor } from './DepartmentEditor';
import { t } from '@/i18n';
import { community as c } from '@/i18n/am/community';

function DataList({ headers, rows }: { headers: string[]; rows: { id: string; cells: ReactNode[] }[] }) {
  return <Records headers={headers} rows={rows} emptyTitle={c.none} emptyHint={c.emptyHint} />;
}

export function DepartmentDirectory() {
  const db = useDb();
  const manage = useCan('departments.manage');
  const user = useCurrentUser();
  const tenantId = db.tenantId ?? DEFAULT_TENANT_ID;
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [editor, setEditor] = useState<'add' | 'edit' | null>(null);
  const ordered = numberedDepartments(db.departments, tenantId);
  const departments = ordered.filter(d => `${d.name} ${d.leaderName}`.includes(query));
  const current = departments.find(d => d.id === selected) ?? departments[0];
  const members = db.tenantId === tenantId ? db.departmentMembers.filter(m => (!m.tenant_id || m.tenant_id === tenantId) && m.departmentId === current?.id) : [];
  const tasks = db.tasks.filter(task => task.tenant_id === tenantId && task.departmentId === current?.id && (manage || user?.departmentId === current?.id));
  return <RequirePerm perm="departments.view"><div className="min-w-0 space-y-4">
    <PageHeader title={c.departments} description={c.departmentsHint} actions={manage && <Button className="tap" onClick={() => setEditor('add')}>{c.add}</Button>} />
    <SearchInput value={query} onChange={setQuery} />
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <Panel title={c.departments}>{departments.length ? <div className="space-y-2">{departments.map(d => <Button key={d.id} variant="outline" className="tap h-auto w-full flex-col items-start gap-1 whitespace-normal rounded-lg p-3 text-left" onClick={() => setSelected(d.id)} aria-pressed={current?.id === d.id} data-department-id={d.id}>
        <span className="block w-full break-words font-semibold">{d.serial}. {d.name}</span>
        {d.leaderName && <span className="block w-full break-words text-sm text-muted-foreground">{d.leaderName}</span>}
        <span className="text-xs">{c.members}: {departmentMemberCount(db, d.id, tenantId)}</span>
      </Button>)}</div> : <EmptyState title={c.none} hint={c.emptyHint} />}</Panel>
      {current && <div className="min-w-0 space-y-4"><Panel title={`${current.name}${current.active === false ? ` · ${t.organization.deactivate}` : ''}`} description={current.description} actions={manage && <Button className="tap" variant="outline" onClick={() => setEditor('edit')}>{t.actions.edit}</Button>}>
        <MembershipLifecycle mode="leadership" departmentId={current.id} addLabel={`${c.members} — ${c.add}`} />
        {members.length > 0 && <DataList headers={[c.name, c.roleTitle, c.phone, c.joinedDate]} rows={members.map(m => ({ id: m.id, cells: [m.name, m.roleTitle, m.phone, <DateText key={m.id} iso={m.joinedDate} />] }))} />}
      </Panel><Panel title={c.activities}><DataList headers={[c.titleLabel, c.leadName, c.endDate, c.status]} rows={tasks.map(task => ({ id: task.id, cells: [task.title, task.assigneeName, <DateText key={`${task.id}-date`} iso={task.dueDate} />, <StatusBadge key={task.id} status={task.status} />] }))} /></Panel></div>}
    </div>
    {editor && manage && <DepartmentEditor {...(editor === 'edit' && current ? { department: db.departments.find(d => d.id === current.id) ?? current } : {})} onClose={() => setEditor(null)} />}
  </div></RequirePerm>;
}
