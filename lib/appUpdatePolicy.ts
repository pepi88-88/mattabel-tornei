export const STAFF_IDLE_MS = 30_000

export function canAutoUpdate(state: {
  online: boolean; visible: boolean; unsaved: boolean;
  staff: boolean; editing: boolean; idleMs: number;
}) {
  if (!state.online || !state.visible || state.unsaved) return false
  return !state.staff || (!state.editing && state.idleMs >= STAFF_IDLE_MS)
}
