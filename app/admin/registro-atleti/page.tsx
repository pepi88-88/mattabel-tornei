import { notFound } from 'next/navigation'
import { isSuperAdmin } from '../../../lib/superadmin-session'
import AthleteRegistry from './AthleteRegistry'
export const dynamic='force-dynamic'
export default function Page(){
 if(!isSuperAdmin())notFound()
 return <AthleteRegistry/>
}
