import type { AppMode } from '../types/radio';
export function CreativeLanding({onEnter}:{onEnter:(mode:AppMode)=>void}) {
 return <main className="min-h-screen bg-[#151310] text-[#F1EDE3] p-5 sm:p-10 flex flex-col justify-center">
  <div className="max-w-5xl w-full mx-auto border-4 border-[#F1EDE3] p-5 sm:p-10 relative overflow-hidden">
    <div aria-hidden="true" className="absolute -right-20 -top-20 w-64 h-64 rounded-full border-[24px] border-[#F2C21C] border-r-transparent opacity-40 pointer-events-none"/>
    <p className="relative text-xs font-mono tracking-widest">MrJueHang · QoLLeKTiV · LICHTREICH</p>
    <h1 className="relative mt-8 text-4xl sm:text-7xl font-black tracking-tighter break-words leading-none">QuWanten<span className="text-[#F2C21C]">MATThE</span><br/>RADIO.</h1>
    <p className="relative mt-5 text-lg sm:text-2xl font-bold">ONE THOUGHT. MANY FORMS.</p>
    <p className="relative mt-3 max-w-lg text-sm text-[#F1EDE3]">Hören. Mischen. Produzieren. Dein eigener kreativer Signalraum.</p>
    <div className="relative mt-8 grid sm:grid-cols-3 gap-3">
      {([{id:'listen',label:'LISTEN',desc:'Radio öffnen',color:'bg-[#F2C21C] text-[#14110E]'},{id:'jam',label:'JAM',desc:'Zwei Decks · ein Flow',color:'bg-[#DA3B2C] text-white'},{id:'produce',label:'PRODUCE',desc:'Aus einem Werk viele Formen',color:'bg-[#1F4E5A] text-white'}] as const).map(x=><button key={x.id} onClick={()=>onEnter(x.id)} type="button" className={'border-2 border-[#F1EDE3] min-h-20 p-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 '+x.color}><span className="block text-xl font-black">{x.label}</span><span className="block text-xs">{x.desc}</span></button>)}
    </div>
    <p className="relative mt-6 text-xs text-[#F1EDE3]">Browser-Studio · lokale Synthese und Produktion · keine behauptete 24/7-Liveübertragung</p>
  </div>
 </main>;
}
