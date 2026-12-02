// Public registration URLs: accept only the two Google Forms sharing formats.
export function normalizeRegistrationUrl(value:unknown):string|null{
 if(value===null||value===undefined)return null
 if(typeof value!=='string')throw new Error('Il link deve essere un indirizzo Google Forms.')
 const raw=value.trim()
 if(!raw)return null
 if(raw.length>2048||/[\u0000-\u0020\u007f\\]/.test(raw))throw new Error('Link Google Forms non valido.')
 let url:URL
 try{url=new URL(raw)}catch{throw new Error('Inserisci il link completo https:// di Google Forms.')}
 if(url.protocol!=='https:'||url.username||url.password||url.port)throw new Error('Usa un link HTTPS di Google Forms.')
 const short=url.hostname==='forms.gle'&&/^\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)
 const long=url.hostname==='docs.google.com'&&/^\/forms\/(?:u\/[0-9]+\/)?d\/(?:e\/)?[A-Za-z0-9_-]+\/viewform\/?$/.test(url.pathname)
 if(!short&&!long)throw new Error('Usa il link di compilazione Google Forms (non quello di modifica).')
 if(url.href.length>2048)throw new Error('Link troppo lungo.')
 return url.href
}
export function publicRegistrationUrl(value:unknown):string|null{
 try{return normalizeRegistrationUrl(value)}catch{return null}
}
