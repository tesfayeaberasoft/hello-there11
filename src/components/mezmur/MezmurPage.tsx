import { DepartmentPage } from '@/components/phase3/DepartmentPage';
import type { Quick } from '@/components/quick/quick';
export function MezmurPage({quick}:{quick?:Quick}={}) { return <DepartmentPage module="mezmur" {...(quick?{quick}:{})}/>; }
