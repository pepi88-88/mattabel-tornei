'use client'
import * as React from 'react'
import { DragDropContext, Droppable, Draggable, type DropResult } from '@hello-pangea/dnd'

type Item = {
  id: string
  label: string
  segments?: Array<{text:string;count?:number}>
  paid?: boolean
  isWaiting?: boolean
}

type Props = {
  items: Item[]
  onReorder?: (ids: string[]) => Promise<boolean>
  onDelete?: (id: string) => void
  onEdit?: (id: string) => void
}

export function moveRegistration(items: Item[], from: number, to: number): Item[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) ||
      from < 0 || to < 0 || from >= items.length || to >= items.length || from === to) return items
  const confirmedCount = items.filter(item => !item.isWaiting).length
  const reordered = [...items]
  const [moved] = reordered.splice(from, 1)
  reordered.splice(to, 0, moved)
  return reordered.map((item, index) => ({ ...item, isWaiting: index >= confirmedCount }))
}

export default function RegistrationList({ items, onReorder, onDelete, onEdit }: Props) {
  const [local, setLocal] = React.useState(items)
  const [saving, setSaving] = React.useState(false)
  const busy = React.useRef(false)
  const dragging = React.useRef(false)

  React.useEffect(() => {
    if (!busy.current && !dragging.current) setLocal(items)
  }, [items, saving])

  // Membership follows the position, not the team being dragged.
  const confirmedCount = local.filter(item => !item.isWaiting).length

  async function move(from: number, to: number) {
    if (!onReorder || busy.current || from === to ||
        from < 0 || to < 0 || from >= local.length || to >= local.length) return
    const previous = local
    const reordered = moveRegistration(local, from, to)
    if (reordered === local) return
    busy.current = true
    setLocal(reordered)
    setSaving(true)
    try {
      if (!await onReorder(reordered.map(item => item.id))) setLocal(previous)
    } catch {
      setLocal(previous)
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  function onDragEnd(result: DropResult) {
    dragging.current = false
    if (result.reason !== 'DROP' || !result.destination || result.source.index === result.destination.index) {
      setLocal(items)
      return
    }
    // Reject a stale order if registrations changed while dragging.
    if (items.length !== local.length || items.some((item, index) => item.id !== local[index].id)) {
      setLocal(items)
      alert('La lista è cambiata. Riprova lo spostamento.')
      return
    }
    void move(result.source.index, result.destination.index)
  }

  return (
    <DragDropContext onBeforeDragStart={() => { dragging.current = true }} onDragEnd={onDragEnd}>
      <Droppable droppableId="registrations">
        {provided => (
          <div ref={provided.innerRef} {...provided.droppableProps} className="rounded-xl border border-neutral-800 overflow-hidden" aria-busy={saving}>
            {local.length === 0 && (
              <div className="px-4 py-4 text-neutral-400 text-base">Nessun iscritto.</div>
            )}
            {local.map((it, idx) => {
              const waiting = idx >= confirmedCount
              return (
                <Draggable key={it.id} draggableId={it.id} index={idx} isDragDisabled={!onReorder || saving}>
                  {(row, snapshot) => (
                    <div
                      ref={row.innerRef}
                      {...row.draggableProps}
                      {...row.dragHandleProps}
                      draggable={false}
                      className={[
                        'flex items-center justify-between gap-2',
                        'px-4 py-3 border-b border-neutral-800 last:border-b-0',
                        snapshot.isDragging ? 'bg-neutral-800 shadow-lg' : '',
                        !saving && onReorder ? 'cursor-grab' : '',
                      ].join(' ')}
                    >
                      <div className="flex min-w-0 items-center gap-3 flex-wrap">
                        <span className="text-sm px-2 py-0.5 rounded bg-neutral-800 text-neutral-300">
                          #{idx + 1}
                        </span>

                        <span
                          className={[
                            'font-medium text-lg md:text-xl leading-tight break-words min-w-0',
                            waiting ? 'text-amber-400' : 'text-white',
                          ].join(' ')}
                          title={waiting ? 'In attesa' : 'Iscritto'}
                        >
                          {it.segments?it.segments.map((seg,i)=><React.Fragment key={i}>{seg.text}{!!seg.count&&<span className={'mt-registry-count '+(seg.count>=3?'mt-registry-red':seg.count===2?'mt-registry-orange':'mt-registry-yellow')} title={seg.count+' segnalazioni interne attive'} aria-label={seg.count+' segnalazioni interne attive'}>{seg.count}</span>}</React.Fragment>):it.label}
                        </span>

                        {!waiting && !it.paid && <span className="text-xs text-neutral-400">Da pagare</span>}
                        {waiting && <span className="text-xs text-amber-400/80">In attesa</span>}

                        {onReorder && local.length > 1 && (
                          <select
                            aria-label={`Sposta ${it.label} dalla posizione ${idx + 1}`}
                            title="Sposta in una posizione"
                            className="input max-w-full w-auto min-h-9 px-2 py-1 text-base md:text-xs cursor-pointer"
                            value=""
                            disabled={saving || snapshot.isDragging}
                            onChange={event => {
                              if (event.target.value !== '') void move(idx, Number(event.target.value))
                            }}
                          >
                            <option value="" disabled>↕ Sposta</option>
                            {local.map((_, pos) => pos !== idx && (
                              <option key={pos} value={pos}>
                                {pos + 1}°{pos >= confirmedCount ? ' · In attesa' : ' · Iscritto'}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      {(onEdit || onDelete) && (
                        <div className="mt-reg-actions flex items-center gap-2">
                          {onEdit && <button type="button" className="btn" disabled={saving} onClick={() => onEdit(it.id)} title="Modifica squadra">Modifica</button>}
                          {onDelete && <button type="button" className="btn" disabled={saving} onClick={() => onDelete(it.id)} title="Elimina iscrizione">Elimina</button>}
                        </div>
                      )}
                    </div>
                  )}
                </Draggable>
              )
            })}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    </DragDropContext>
  )
}
