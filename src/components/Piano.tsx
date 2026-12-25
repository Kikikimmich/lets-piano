import { useCallback, useEffect, useRef } from 'react';
import { noteName } from '../lib/score';

const whites = Array.from({length: 29}, (_, i) => {
  const octave = Math.floor(i / 7) + 2, step = [0,2,4,5,7,9,11][i % 7];
  return (octave + 1) * 12 + step;
});
const keyboard: Record<string, number> = {a:60,w:61,s:62,e:63,d:64,f:65,t:66,g:67,y:68,h:69,u:70,j:71,k:72,o:73,l:74,p:75,';':76};
export default function Piano({active, expected, onDown, onUp, enabled=true}: {active: Set<number>; expected: Set<number>; onDown: (n: number) => void; onUp: (n: number) => void; enabled?:boolean}) {
  const contacts=useRef(new Map<string,number>());
  const press=useCallback((id:string,midi:number)=>{if(!enabled || contacts.current.has(id))return;contacts.current.set(id,midi);onDown(midi);},[enabled,onDown]);
  const release=useCallback((id:string)=>{const midi=contacts.current.get(id);if(midi===undefined)return;contacts.current.delete(id);if(![...contacts.current.values()].includes(midi))onUp(midi);},[onUp]);
  const clear=useCallback(()=>{const notes=new Set(contacts.current.values());contacts.current.clear();notes.forEach(n=>onUp(n));},[onUp]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!enabled || (e.target as HTMLElement)?.matches?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      const midi = keyboard[e.key.toLowerCase()];
      if (midi && !e.repeat) { e.preventDefault(); press(`key:${e.code || e.key.toLowerCase()}`,midi); }
    };
    const up = (e: KeyboardEvent) => release(`key:${e.code || e.key.toLowerCase()}`);
    const visibility=()=>{if(document.hidden)clear();};
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange',visibility);
    return () => { clear(); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear); document.removeEventListener('visibilitychange',visibility); };
  }, [enabled,press,release,clear]);
  const key = (midi: number, black: boolean, left?: number) => <button
    key={midi} type="button" aria-label={`琴键 ${noteName(midi)}`} title={`${noteName(midi)}${Object.entries(keyboard).find(([, n]) => n === midi)?.[0] ? ' · ' + Object.entries(keyboard).find(([, n]) => n === midi)![0].toUpperCase() : ''}`}
    className={`piano-key ${black ? 'black' : 'white'} ${active.has(midi) ? 'pressed' : ''} ${expected.has(midi) ? 'expected' : ''}`}
    style={black ? {left: `${left}%`} : undefined}
    onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); press(`pointer:${e.pointerId}`,midi); }}
    onPointerUp={e=>release(`pointer:${e.pointerId}`)} onPointerCancel={e=>release(`pointer:${e.pointerId}`)} onLostPointerCapture={e=>release(`pointer:${e.pointerId}`)}>
    {!black && midi % 12 === 0 && <span>{noteName(midi)}</span>}
    {expected.has(midi) && <i />}
  </button>;
  return <div className="keyboard-scroll"><div className="piano" role="group" aria-label="可交互钢琴键盘，支持电脑 A–L 键">
    <div className="white-keys">{whites.map(m => key(m, false))}</div>
    {whites.map((m, i) => [0,2,5,7,9].includes(m % 12) && i < whites.length - 1 ? key(m+1, true, (i+1) * 100/whites.length) : null)}
  </div></div>;
}
