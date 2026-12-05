import { isGroupComplete } from './groupCompletion'

/** Published groups are ready only when every configured slot and match is valid. */
export function canPublishBrackets(state: unknown, publicFlag?: boolean): boolean {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false
  const st=state as Record<string, any>
  if ((publicFlag ?? st.isPublic) !== true) return false
  const count=Number(st.groupsCount)
  if (!Number.isInteger(count)||count<1||count>26) return false
  const teams=new Set<string>()
  for(let i=0;i<count;i++){
    const letter=String.fromCharCode(65+i)
    const meta=st.meta?.[letter]
    if(!meta||Number(meta.capacity)>100||!Array.isArray(st.scores?.[letter]))return false
    const complete=isGroupComplete(meta,st.scores[letter],slot=>{
      const id=st.assign?.[`${letter}-${slot}`]
      const label=st.labels?.[id]
      if(typeof id!=='string'||!id||typeof label!=='string'||!label.trim()||teams.has(id))return false
      teams.add(id)
      return true
    })
    if(!complete)return false
  }
  return true
}
