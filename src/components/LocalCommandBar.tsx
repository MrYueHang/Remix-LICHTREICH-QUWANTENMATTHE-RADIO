import { useState } from 'react';
import { parseLocalCommand, type LocalCommand } from '../utils/localCommand';
export function LocalCommandBar({onCommand}:{onCommand:(c:LocalCommand)=>string}) {
 const [input,setInput]=useState('');
 const [status,setStatus]=useState('');
 return <details className="border-b border-[#242422] bg-[#111110] px-4 py-2">
  <summary className="cursor-pointer text-xs font-semibold tracking-wider min-h-11 flex items-center">^COMMAND · lokal.neutral</summary>
  <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();const c=parseLocalCommand(input);setStatus(c?onCommand(c):'Nicht erkannt. Nutze einen der Beispiele; nichts ausgeführt.');}}>
    <input aria-label="Studio-Befehl" value={input} onChange={e=>setInput(e.target.value)} maxLength={180} placeholder="Deck A 128 BPM" className="min-w-0 flex-1 min-h-11 border border-[#787872] bg-[#0A0A0A] px-3 text-sm text-[#F4F4F0]" />
    <button className="min-h-11 px-4 border border-[#D98218] text-[#D98218]" type="submit">GO</button>
  </form>
  <p className="text-xs text-[#A8A8A0] mt-2">JAM · Deck A 128 BPM · Crossfader 35% · A nach B in 8 Takten · Übergang abbrechen · Aufnahme starten · Aufnahme stoppen · Social Entwurf</p>
  <p role="status" className="text-xs text-[#F4F4F0] mt-2">{status}</p>
  <p className="text-[11px] text-[#A8A8A0]">Lokale Befehle, keine externe KI und kein automatisches Posten. Status in den bestehenden Decks prüfen.</p>
 </details>;
}
