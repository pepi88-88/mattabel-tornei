'use client'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { score, type ImportStage, type ImportRow, type ScoreCurve } from '../lib/stageImport'

type Event = {id:string;name:string;date:string|null;status:string;has_groups:boolean}
type Context = {stage:ImportStage; tournaments:Event[]; other:ImportStage[];existingCount:number}
type Preview = {stage:ImportStage;targets:ImportStage[];events:{id:string;name:string;count:number;offset:number;proposed:number;provisional:number}[];rows:ImportRow[];curves:(ScoreCurve&{bucket:string})[];totalTeams:number;duplicateIds:string[];fingerprint:string;existingColumns:{id:string;name:string;gender:string;count:number}[]}
const genderLabel=(g:string)=>g==='M'?'Maschile':'Femminile'
async function request(body:object){
  const r=await fetch('/api/ranking/import-stage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const j=await r.json().catch(()=>({}))
  if(!r.ok)throw new Error(j.error||'Impossibile caricare l’importazione')
  return j
}

export default function StageImportDialog({stageId,onClose,onSaved}:{stageId:string;onClose:()=>void;onSaved:()=>Promise<void>}){
  const [ctx,setCtx]=useState<Context|null>(null)
  const [first,setFirst]=useState('')
  const [second,setSecond]=useState('')
  const [other,setOther]=useState('')
  const [mode,setMode]=useState<'names'|'results'>('results')
  const [data,setData]=useState<Preview|null>(null)
  const [draft,setDraft]=useState<Record<string,{include:boolean;pos:string}>>({})
  const [busy,setBusy]=useState(true)
  const [error,setError]=useState('')
  const [acceptDifferentTotal,setAcceptDifferentTotal]=useState(false)
  const [saved,setSaved]=useState<{added:number;results:number}|null>(null)
  useEffect(()=>{
    let live=true
    request({action:'list',stageId}).then((j:Context)=>{
      if(!live)return
      setCtx(j)
      const same=j.tournaments.filter(t=>t.has_groups&&Number(t.date?.slice(5,7))===j.stage.month&&Number(t.date?.slice(8,10))===j.stage.day)
      const exact=same.filter(t=>t.name.toLowerCase()===j.stage.name.toLowerCase())
      if(exact.length===1)setFirst(exact[0].id)
      else if(same.length===1)setFirst(same[0].id)
      const matching=j.other.filter(s=>s.name.toLowerCase()===j.stage.name.toLowerCase())
      if(matching.length===1)setOther(matching[0].id)
    }).catch(e=>{if(live)setError(e.message)}).finally(()=>{if(live)setBusy(false)})
    return()=>{live=false}
  },[stageId])
  useEffect(()=>{
    const old=document.body.style.overflow
    document.body.style.overflow='hidden'
    return()=>{document.body.style.overflow=old}
  },[])
  const payload=()=>({stageId,tournamentIds:[first,second].filter(Boolean),otherStageId:other||null,mode})
  const load=async()=>{
    setBusy(true);setError('');setData(null);setAcceptDifferentTotal(false)
    try{
      const j:Preview=await request({action:'preview',...payload()})
      const initial:typeof draft={}
      const seen=new Set<string>()
      for(const r of j.rows){
        const eligible=r.members.filter(p=>p.stageId)
        const include=!!eligible.length&&!r.issue&&!eligible.some(p=>p.issue||seen.has(p.id))
        if(include)eligible.forEach(p=>seen.add(p.id))
        initial[r.id]={include,pos:r.position===null||r.position>j.stage.total_teams?'':String(r.position)}
      }
      setDraft(initial);setData(j)
    }catch(e:any){setError(e.message)}finally{setBusy(false)}
  }
  const selected=data?.rows.filter(r=>draft[r.id]?.include)||[]
  const members=selected.flatMap(r=>r.members.filter(p=>p.stageId))
  const duplicate=new Set(members.map(p=>p.id)).size!==members.length||new Set(members.map(p=>p.stageId+':'+(p.rankId||p.name.toUpperCase()))).size!==members.length
  const invalid=selected.some(r=>draft[r.id].pos!==''&&(!/^\d+$/.test(draft[r.id].pos)||Number(draft[r.id].pos)<1||Number(draft[r.id].pos)>(data?.stage.total_teams||0)))
  const mismatched=data&&data.totalTeams!==data.stage.total_teams
  const replacements=selected.reduce((n,r)=>n+r.members.filter(p=>p.stageId&&p.existingPosition!==null&&draft[r.id].pos!==''&&Number(draft[r.id].pos)!==p.existingPosition).length,0)
  const provisionalSelected=selected.filter(r=>r.provisional&&draft[r.id].pos!=='').length
  const save=async()=>{
    if(!data||busy||invalid||duplicate||(mismatched&&!acceptDifferentTotal)||!members.length)return
    if(provisionalSelected>0&&!window.confirm('ATTENZIONE: '+provisionalSelected+' coppie hanno piazzamenti provvisori. I punti salvati entreranno nella classifica stagionale. Vuoi proseguire?'))return
    const existing=data.existingColumns||[]
    if(existing.length){
      const targets=existing.map(c=>c.name+' · '+genderLabel(c.gender)+' ('+c.count+' piazzamenti)').join('\n')
      if(!window.confirm('ATTENZIONE: stai importando in una classifica già iniziata.\n\n'+targets+'\n\nHai selezionato la colonna giusta?'))return
      if(!window.confirm('ULTIMA CONFERMA\n\n'+targets+'\n\n'+(replacements>0?replacements+' piazzamenti esistenti verranno aggiornati.':'I piazzamenti esistenti non modificati saranno conservati.')+'\n\nVuoi salvare comunque?'))return
    }
    setBusy(true);setError('')
    try{
      const j=await request({action:'confirm',...payload(),fingerprint:data.fingerprint,acceptDifferentTotal,acknowledgeExisting:existing.length>0,acknowledgeProvisional:provisionalSelected>0,items:selected.map(r=>({id:r.id,position:draft[r.id].pos===''?null:Number(draft[r.id].pos)}))})
      setSaved(j)
      await onSaved()
    }catch(e:any){setError(e.message)}finally{setBusy(false)}
  }
  const setSelection=(fn:()=>void)=>{fn();setData(null);setError('')}
  const options=(exclude:string)=>ctx?.tournaments.filter(t=>t.id!==exclude).map(t=><option value={t.id} key={t.id} disabled={!t.has_groups}>{t.date?t.date.split('-').reverse().join('/')+' · ':''}{t.name}{!t.has_groups?' (senza gironi)':''}</option>)
  return createPortal(<div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 p-2 sm:p-5" role="dialog" aria-modal="true" aria-label="Importa da torneo">
    <div className="card flex flex-col w-full max-w-4xl max-h-[92dvh] overflow-hidden shadow-2xl">
      <header className="flex items-start justify-between border-b border-slate-600/50 px-4 py-4 gap-3">
        <div><div className="text-orange-400 text-xs font-bold uppercase tracking-wider">Classifica stagionale</div><h2 className="text-xl font-bold">Importa da torneo</h2>{ctx&&<div className="text-sm opacity-75">{ctx.stage.name} · {genderLabel(ctx.stage.gender)} · {ctx.stage.total_teams} coppie · x{Number(ctx.stage.multiplier)}</div>}</div>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={onClose}>Chiudi</button>
      </header>
      <div className="overflow-y-auto overscroll-contain p-4 space-y-4">
        {saved?<div className="p-5 rounded-xl border border-emerald-500/50 bg-emerald-500/10"><h3 className="font-bold text-lg text-emerald-400">Importazione completata</h3><p>{saved.added} nuovi atleti aggiunti · {saved.results} piazzamenti salvati.</p><p className="mt-2 text-sm">Puoi modificare tutti i risultati direttamente nella classifica.</p></div>:<>
        {ctx&&<div className="space-y-3">
          {!data&&ctx.existingCount>0&&<div role="alert" className="rounded-lg border border-amber-400/70 bg-amber-400/10 p-3 text-sm"><strong>Attenzione: colonna già iniziata.</strong> {ctx.existingCount} piazzamenti presenti in {ctx.stage.name}. Per salvare servirà una doppia conferma.</div>}
          {!ctx.tournaments.length&&<div className="rounded-lg border border-slate-600/70 p-3 text-sm">Nessun torneo ancora aperto in questo tour.</div>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm space-y-1"><span className="font-semibold">1 · Torneo principale / livello superiore</span><select className="input w-full" disabled={busy} value={first} onChange={e=>setSelection(()=>{setFirst(e.target.value);if(e.target.value===second)setSecond('')})}><option value="">Seleziona torneo</option>{options('')}</select></label>
            <label className="text-sm space-y-1"><span className="font-semibold">2 · Secondo torneo (facoltativo)</span><select className="input w-full" disabled={busy} value={second} onChange={e=>setSelection(()=>setSecond(e.target.value))}><option value="">Nessuno</option>{options(first)}</select></label>
          </div>
          <div className="text-xs opacity-75">Sono visibili solo i tornei ancora aperti. Se usi due tornei, il secondo inizia dopo l’ultima coppia del primo. Le coppie in attesa non vengono importate.</div>
          <div className="grid sm:grid-cols-2 gap-2">
            {(['results','names'] as const).map(m=><button type="button" key={m} onClick={()=>setSelection(()=>setMode(m))} disabled={busy} className={'text-left border rounded-xl px-3 py-3 '+(mode===m?'border-orange-400 bg-orange-500/10':'border-slate-600/60')}><span className="font-bold block">{m==='results'?'🏆 Importa risultati':'👥 Importa partecipanti'}</span><span className="text-xs opacity-80">{m==='results'?'Propone piazzamenti e punti, anche provvisori; tutti modificabili.':'Solo i nomi delle coppie; piazzamenti facoltativi.'}</span></button>)}
          </div>
          <label className="text-sm block space-y-1"><span className="font-semibold">Per i misti · tappa dell’altra classifica</span><select className="input w-full" disabled={busy} value={other} onChange={e=>setSelection(()=>setOther(e.target.value))}><option value="">Solo classifica {genderLabel(ctx.stage.gender).toLowerCase()}</option>{ctx.other.map(s=><option key={s.id} value={s.id}>{genderLabel(s.gender)} · {s.name} · x{Number(s.multiplier)}</option>)}</select><span className="text-xs opacity-75 block">{ctx.other.length?'Per importare uomini e donne in una sola operazione seleziona la colonna corrispondente. Se non esiste ancora, crea una nuova colonna nell’altra classifica con la stessa data e lo stesso totale coppie, poi riapri l’importazione.':'Per importare uomini e donne insieme, crea prima una nuova colonna nell’altra classifica con la stessa data e lo stesso totale coppie, poi riapri l’importazione.'}</span></label>
          <button className="btn w-full sm:w-auto" disabled={busy||!first} onClick={load}>{busy?'Caricamento…':data?'Ricarica anteprima':'Carica anteprima'}</button>
        </div>}
        {data&&<>
          {data.existingColumns.length>0&&<div role="alert" className="rounded-lg border border-amber-400/70 bg-amber-400/10 p-3 text-sm"><strong>Attenzione: classifica già iniziata.</strong>{data.existingColumns.map(c=><div key={c.id} className="mt-1">{c.name} · {genderLabel(c.gender)}: {c.count} piazzamenti già inseriti.</div>)}<div className="mt-1">Verifica la colonna selezionata. Prima di salvare ti verrà chiesta una doppia conferma.</div></div>}
          <div className="grid gap-2 sm:grid-cols-2">{data.events.map((e,i)=><div key={e.id} className="rounded-lg border border-slate-600/70 p-3"><div className="text-xs text-orange-400 font-semibold">LIVELLO {i+1}</div><div className="font-bold">{e.name}</div><div className="text-sm opacity-80">{e.count} coppie · posizioni {e.offset+1}–{e.offset+e.count}{mode==='results'?' · '+(e.proposed-e.provisional)+' definitive · '+e.provisional+' provvisorie':''}</div></div>)}</div>
          {data.events.some(e=>e.provisional>0)&&<div role="alert" className="rounded-lg border border-amber-400/70 bg-amber-400/10 p-3 text-sm"><strong>Classifica provvisoria.</strong> Le posizioni e i punti in giallo sono una proposta basata sui tabelloni e possono cambiare. Puoi correggerli, lasciarli vuoti o ricaricare l’anteprima a torneo concluso.</div>}
          {mismatched&&<div className="rounded-lg border border-amber-400/70 bg-amber-400/10 p-3 text-sm">Attenzione: {data.totalTeams} coppie effettive, ma la colonna è impostata a {data.stage.total_teams}. I punti saranno calcolati con il totale impostato nella colonna. <label className="flex items-center gap-2 mt-2"><input type="checkbox" checked={acceptDifferentTotal} onChange={e=>setAcceptDifferentTotal(e.target.checked)} disabled={busy}/>Mantieni il totale della colonna</label></div>}
          {data.duplicateIds.length>0&&<div className="rounded-lg border border-amber-400/70 p-3 text-sm">Alcuni atleti partecipano a più coppie: le righe duplicate sono deselezionate. Puoi scegliere quale risultato importare.</div>}
          <div className="text-sm opacity-80">{members.length} atleti selezionati · {members.filter(p=>!p.rankId).length} nuovi · {selected.filter(r=>draft[r.id].pos!=='').length} coppie con piazzamento. I campi vuoti non modificano risultati esistenti.</div>
          {data.events.map(ev=><section key={ev.id} className="space-y-2">
            <h3 className="text-sm font-bold">{ev.name}</h3>
            {data.rows.filter(r=>r.tournamentId===ev.id).slice().sort((a,b)=>(a.position??999)-(b.position??999)||a.label.localeCompare(b.label)).map(r=>{
              const d=draft[r.id],eligible=r.members.filter(p=>p.stageId),blocked=!!r.issue||!eligible.length||eligible.some(p=>p.issue)
              const pts=eligible.filter((p,i,a)=>a.findIndex(x=>x.stageId===p.stageId)===i).map(p=>{
                const s=data.targets.find(t=>t.id===p.stageId)!
                const bucket=s.total_teams<=8?'S':s.total_teams<=16?'M':s.total_teams<=32?'L':'XL'
                const c=data.curves.find(c=>c.bucket===bucket)
                return Number(d.pos)>=1&&Number(d.pos)<=s.total_teams?score(Number(d.pos),s.total_teams,Number(s.multiplier),c?{base:Number(c.base),min_last:Number(c.min_last),curve_percent:Number(c.curve_percent)}:undefined):null
              })
              return <div key={r.id} className={'flex gap-3 items-center rounded-lg border border-slate-600/50 p-2 sm:p-3 '+(!d.include?'opacity-60':'')}>
                <input type="checkbox" aria-label={'Includi '+r.label} checked={d.include} disabled={busy||blocked} onChange={e=>setDraft(prev=>({...prev,[r.id]:{...d,include:e.target.checked}}))}/>
                <div className="flex-1 min-w-0"><div className="font-semibold text-sm break-words">{r.label}{r.provisional&&<span className="ml-2 text-[11px] font-normal text-amber-300">Provvisoria</span>}</div>{r.members.map(p=><div key={p.id} className="text-xs opacity-80 break-words">{p.name} · {p.stageId?(p.rankId?'in classifica':'nuovo'):'altra classifica'}{p.existingPosition!==null?' · già '+p.existingPosition+'°':''}{p.issue?' · '+p.issue:''}</div>)}{r.issue&&<div className="text-amber-300 text-xs">{r.issue}</div>}</div>
                <label className="text-xs shrink-0 text-center"><span className="block opacity-75">Pos.</span><select className="input text-center w-16" disabled={busy||!d.include} value={d.pos} onChange={e=>setDraft(prev=>({...prev,[r.id]:{...d,pos:e.target.value}}))}><option value="">—</option>{Array.from({length:data.stage.total_teams},(_,i)=><option key={i} value={i+1}>{i+1}°</option>)}</select></label>
                <div className="text-xs text-right min-w-[42px]"><div className="opacity-75">Punti</div><strong className={(r.provisional?'text-amber-300':'text-orange-400')+' text-sm'}>{pts.filter(p=>p!==null).join('/')||'—'}</strong></div>
              </div>
            })}
          </section>)}
          {replacements>0&&<div className="text-sm text-amber-300">La conferma aggiornerà {replacements} piazzamenti già presenti.</div>}
          {duplicate&&<div className="text-sm text-amber-300">Rimuovi una delle righe duplicate prima di confermare.</div>}
        </>}
        {!ctx&&busy&&<p>Caricamento tornei…</p>}
        </>}
        {error&&<div role="alert" className="text-sm text-red-300 border border-red-400/50 p-3 rounded-lg">{error}</div>}
      </div>
      <footer className="border-t border-slate-600/50 p-3 flex justify-between items-center gap-2">
        <span className="text-xs opacity-75">{saved?'Risultati salvati.':'Nessuna scrittura prima della conferma.'}</span>
        {saved?<button className="btn" onClick={onClose}>Torna alla classifica</button>:<button className="btn bg-orange-500 text-black font-bold" onClick={save} disabled={busy||!data||!members.length||!!(mismatched&&!acceptDifferentTotal)||duplicate||invalid}>{busy?'Attendi…':'Conferma importazione'}</button>}
      </footer>
    </div>
  </div>,document.body)
}
