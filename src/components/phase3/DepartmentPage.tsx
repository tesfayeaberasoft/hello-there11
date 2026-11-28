import { useState } from 'react';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { Plus, Music, CalendarDays, FolderArchive, CheckCheck } from 'lucide-react';
import { useDb } from '@/stores/db';
import { useCurrentUser, useCan } from '@/hooks/use-session';
import { useScopedPath } from '@/hooks/use-scoped-path';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/common/PageHeader';
import { StatCard } from '@/components/common/StatCard';
import { Fab } from '@/components/common/Fab';
import { SearchInput } from '@/components/common/SearchInput';
import { RequirePerm } from '@/components/common/RequirePerm';
import { Records } from '@/components/finance/ModuleUi';
import { DateText } from '@/components/common/DateText';
import { FilterBar } from '@/components/common/FilterBar';
import { Field } from '@/components/common/Field';
import { selectClass } from '@/components/finance/ModuleUi';
import { matchesAny } from '@/lib/amharic-search';
import { emptyRecord, moduleKinds, modulePermission, managePermission, messagePublished, audienceIncludes, pendingMeetingActions } from '@/lib/rules/phase3';
import { todayIso } from '@/lib/ethiopian-calendar';
import type { Phase3Module, Phase3Kind, Phase3Record } from '@/types/phase3';
import type { Quick } from '@/components/quick/quick';
import { useQuickDone } from '@/components/quick/quick';
import { p, sections, sectionLabels, sectionKind, actionLabels } from './config';
import { RecordEditor } from './RecordEditor';
import { RecordDetail } from './RecordDetail';

export function DepartmentPage({module,quick}:{module:Phase3Module;quick?:Quick}) {
  const db=useDb(),user=useCurrentUser(),manage=useCan(managePermission[module]);
  const navigate=useNavigate(),scope=useScopedPath();
  const search=useRouterState({select:s=>s.location.search}) as {tab?:string};
  const tab=search.tab&&sections[module].includes(search.tab)?search.tab:'home';
  const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[status,setStatus]=useState(''),[editor,setEditor]=useState<Phase3Record|null>(null),[detail,setDetail]=useState<string|null>(null);
  const [quickInitial]=useState(()=>quick&&quick.action!=='browse'?emptyRecord(quick.action==='practice'?'practice':'song',db.tenantId??'school-baja',crypto.randomUUID(),user):null);
  const [quickOpen,setQuickOpen]=useState(!!quickInitial);
  useQuickDone(quick,quickOpen||!!detail||!!editor);
  const make=(kind:Phase3Kind,completed=false)=>{const r=emptyRecord(kind,db.tenantId??'school-baja',crypto.randomUUID(),user);r.date=todayIso();r.issueDate=todayIso();if(completed){r.status='completed';r.progress=100;}setEditor(r);};
  if(!user)return null;
  const tenantId=db.tenantId??'school-baja';
  const now=new Date().toISOString();
  const all=db.phase3Records.filter(r=>r.tenant_id===tenantId&&moduleKinds[module].includes(r.kind)&&(manage||r.kind==='song'&&r.status==='approved'||r.kind==='media'&&r.status==='approved'||r.kind==='message'&&messagePublished(r,now)&&audienceIncludes(r,user,db.students,db.roleHolders)));
  const items=all.filter(r=>(tab==='home'||r.kind===sectionKind[tab])&&(tab!=='completed'||r.status==='completed')&&(tab!=='scheduled'||r.status==='scheduled'&&!messagePublished(r,now))&&(tab!=='history'||messagePublished(r,now))&&matchesAny([r.title,r.body,r.category,r.authorName],query)&&(!category||r.category===category)&&(!status||r.status===status));
  const current=all.find(r=>r.id===detail);
  const changeTab=(value:string)=>{setQuery('');setCategory('');setStatus('');void navigate({to:scope(`/${module}`) as '/mezmur',search:value==='home'?{}:{tab:value}});};
  const metric=[{label:module==='communication'?p.announcements:module==='secretary'?p.meetings:module==='arts'?p.programs:p.songs,value:all.filter(r=>r.kind===moduleKinds[module][0]).length,icon:Music},{label:module==='communication'?p.scheduled:p.upcoming,value:all.filter(r=>module==='communication'?r.status==='scheduled'&&!messagePublished(r,now):['practice','rehearsal','meeting'].includes(r.kind)&&r.date>=todayIso()&&r.status!=='completed').length,icon:CalendarDays},{label:module==='secretary'?p.documents:module==='arts'?p.completed:module==='communication'?p.history:p.approved,value:all.filter(r=>module==='secretary'?r.kind==='document':module==='arts'?r.status==='completed':module==='communication'?messagePublished(r,now):r.status==='approved').length,icon:FolderArchive},{label:module==='secretary'?p.pendingActions:module==='communication'?p.read:p.progress,value:module==='secretary'?pendingMeetingActions(all):module==='communication'?all.reduce((n,r)=>n+r.readBy.length,0):`${Math.round(all.length?all.reduce((n,r)=>n+r.progress,0)/all.length:0)}%`,icon:CheckCheck}];
  const primaryKind=tab==='home'?moduleKinds[module][0]??'song':sectionKind[tab]??'song';
  return <RequirePerm perm={modulePermission[module]}><div className="min-w-0 space-y-5">{!quick&&<><PageHeader title={p[module]}/><nav aria-label={p[module]} className="flex max-w-full gap-2 overflow-x-auto pb-2 md:flex-wrap">{['home',...sections[module]].map(s=><Button className="min-h-11 shrink-0" key={s} variant={tab===s?'default':'outline'} aria-pressed={tab===s} onClick={()=>changeTab(s)}>{sectionLabels[s]}</Button>)}</nav>
  {tab==='home'&&<><div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{metric.map(m=><StatCard key={m.label} {...m}/>)}</div>{manage&&<section className="flex flex-wrap gap-2 border-y py-4" aria-label={p.actions}>{moduleKinds[module].map(kind=><Button key={kind} className="min-h-11 h-auto max-w-full whitespace-normal py-3 text-left" onClick={()=>make(kind)}><Plus className="mr-2 h-4 w-4 shrink-0"/>{actionLabels[kind]}</Button>)}{module==='arts'&&<Button variant="outline" className="h-auto min-h-11 whitespace-normal py-3" onClick={()=>make('program',true)}><Plus className="mr-2 h-4 w-4"/>{p.addCompleted}</Button>}</section>}</>}
  {tab!=='home'&&<div className="flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1"><SearchInput value={query} onChange={setQuery}/></div><FilterBar summary={(category?1:0)+(status?1:0)||undefined}><Field label={p.category}><select aria-label={p.category} className={selectClass} value={category} onChange={e=>setCategory(e.target.value)}><option value="">{p.all}</option>{[...new Set(all.map(r=>r.category).filter(Boolean))].map(c=><option key={c} value={c}>{p.artsTypes[c as keyof typeof p.artsTypes]??p.documentTypes[c as keyof typeof p.documentTypes]??c}</option>)}</select></Field><Field label={p.status}><select aria-label={p.status} className={selectClass} value={status} onChange={e=>setStatus(e.target.value)}><option value="">{p.all}</option>{Object.entries(p.statuses).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></Field></FilterBar>{manage&&<Button className="hidden min-h-11 md:inline-flex" onClick={()=>make(primaryKind,tab==='completed')}><Plus className="mr-2 h-4 w-4"/>{tab==='completed'?p.addCompleted:actionLabels[primaryKind]}</Button>}</div>}
  <h2 className="font-display text-lg font-bold">{tab==='home'?p.latest:sectionLabels[tab]}</h2></>}
  <Records headers={[p.title,p.category,p.date,p.status,p.author,p.read,p.unread,p.actions]} emptyTitle={p.none} rows={(tab==='home'&&!quick?items.slice(0,8):items).map(r=>{const audience=db.users.filter(u=>u.active&&audienceIncludes(r,u,db.students,db.roleHolders));const read=audience.filter(u=>r.readBy.includes(u.id)).length;return {id:r.id,onOpen:()=>setDetail(r.id),cells:[r.title,p.artsTypes[r.category as keyof typeof p.artsTypes]??p.documentTypes[r.category as keyof typeof p.documentTypes]??(r.kind==='message'?p.audiences[r.targetType]:r.category),r.date?<DateText iso={r.date}/>:<DateText iso={r.createdAt}/>,p.statuses[r.kind==='message'&&messagePublished(r,now)?'published':r.status],r.authorName,r.kind==='message'?String(read):'',r.kind==='message'?String(Math.max(0,audience.length-read)):'','']};})}/>
  {!quick&&manage&&<Fab label={actionLabels[primaryKind]} onClick={()=>make(primaryKind,tab==='completed')}/>}
  {(editor||(quickOpen&&quickInitial))&&<RecordEditor initial={editor??quickInitial??emptyRecord('song',tenantId,'')} onClose={()=>{setEditor(null);setQuickOpen(false);}}/>}
  {current&&!editor&&<RecordDetail record={current} manage={manage} onClose={()=>setDetail(null)} onEdit={()=>{setEditor({...current,...(current.kind==='message'&&messagePublished(current,now)?{status:'published' as const}:{})});setDetail(null);}}/>}
  </div></RequirePerm>;
}
