// Deterministic local.neutral command boundary. No network, eval or publication.
export type LocalCommand =
  | { kind: 'mode'; mode: 'listen' | 'jam' | 'produce' }
  | { kind: 'volume'; value: number }
  | { kind: 'crossfader'; value: number }
  | { kind: 'bpm'; deck: 'A' | 'B'; value: number }
  | { kind: 'transition'; deck: 'A' | 'B'; bars: 2 | 4 | 8; style: 'blend' | 'bass-swap' | 'filter-drop' }
  | { kind: 'cancel-transition' }
  | { kind: 'record'; active: boolean }
  | { kind: 'social' };
export function parseLocalCommand(input: string): LocalCommand | null {
  const s = input.trim().toLowerCase().replace(/\s+/g,' ');
  if (s.length > 180) return null;
  if (/^(listen|radio|radio öffnen)$/.test(s)) return {kind:'mode',mode:'listen'};
  if (/^(jam|mixer|jam öffnen)$/.test(s)) return {kind:'mode',mode:'jam'};
  if (/^(produce|produktion|produktion öffnen)$/.test(s)) return {kind:'mode',mode:'produce'};
  if (/^(social|social entwurf|social media entwurf)$/.test(s)) return {kind:'social'};
  if (/^(übergang abbrechen|cancel transition)$/.test(s)) return {kind:'cancel-transition'};
  if (/^(aufnahme starten|rec start)$/.test(s)) return {kind:'record',active:true};
  if (/^(aufnahme stoppen|rec stop)$/.test(s)) return {kind:'record',active:false};
  let m = /^(lautstärke|volume|crossfader) (\d{1,3})\s*%?$/.exec(s);
  if(m) { const n=Number(m[2]); return n<=100 ? {kind:m[1]==='crossfader'?'crossfader':'volume',value:n/100}:null; }
  m=/^deck ([ab]) (\d{2,3}) bpm$/.exec(s);
  if(m) { const n=Number(m[2]); return n>=60&&n<=180 ? {kind:'bpm',deck:m[1]==='a'?'A':'B',value:n}:null; }
  m=/^([ab]) (?:nach|→|to) ([ab]) in (2|4|8) takten(?: (blend|bass-swap|filter-drop))?$/.exec(s);
  if(m && m[1]!==m[2]) return {kind:'transition',deck:m[1]==='a'?'A':'B',bars:Number(m[3]) as 2|4|8,style:(m[4]||'blend') as 'blend'|'bass-swap'|'filter-drop'};
  return null;
}
