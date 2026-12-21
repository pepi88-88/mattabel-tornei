/** Match all search terms, regardless of first/last-name order. */
export function normalizePlayerSearch(value:string){
 return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’‘]/g,"'").toLowerCase().replace(/[-‐‑–—]+/g,' ').trim().replace(/\s+/g,' ')
}
export function matchesPlayerSearch(value:string,query:string){
 const target=normalizePlayerSearch(value)
 return normalizePlayerSearch(query).split(' ').filter(Boolean).every(term=>target.includes(term))
}
