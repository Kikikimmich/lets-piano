// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Piano from './Piano';

describe('multiple piano keys',()=>{
  let root:ReturnType<typeof createRoot>,div:HTMLDivElement;
  const down=vi.fn(),up=vi.fn();
  beforeEach(async()=>{
    Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
    down.mockClear();up.mockClear();div=document.createElement('div');document.body.append(div);root=createRoot(div);
    await act(async()=>root.render(<Piano active={new Set()} expected={new Set()} onDown={down} onUp={up}/>));
  });
  afterEach(async()=>{await act(async()=>root.unmount());div.remove();});
  const key=(type:string,k:string)=>act(()=>document.body.dispatchEvent(new KeyboardEvent(type,{key:k,bubbles:true})));
  it('keeps other chord notes down when releasing one keyboard key',()=>{
    key('keydown','a');key('keydown','d');key('keydown','g');key('keyup','d');
    expect(down.mock.calls.map(([n])=>n)).toEqual([60,64,67]);expect(up.mock.calls).toEqual([[64]]);
    act(()=>window.dispatchEvent(new Event('blur')));
    expect(up.mock.calls).toEqual([[64],[60],[67]]);
  });
  it('releases captured touch notes when pointer capture is lost',()=>{
    const element=div.querySelector('[aria-label="琴键 C4"]') as HTMLButtonElement;
    element.setPointerCapture=vi.fn();
    const pointer=(type:string,id:number)=>act(()=>{const event=new Event(type,{bubbles:true});Object.defineProperty(event,'pointerId',{value:id});element.dispatchEvent(event);});
    pointer('pointerdown',1);pointer('pointerdown',2);pointer('pointerup',1);
    expect(up).not.toHaveBeenCalled();pointer('lostpointercapture',2);expect(up).toHaveBeenCalledWith(60);
  });
  it('releases held notes and ignores keyboard input while a modal is open',async()=>{
    key('keydown','a');
    await act(async()=>root.render(<Piano enabled={false} active={new Set()} expected={new Set()} onDown={down} onUp={up}/>));
    expect(up).toHaveBeenCalledWith(60);key('keydown','d');expect(down).toHaveBeenCalledTimes(1);
  });
});
