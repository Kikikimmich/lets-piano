// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMidi } from './useInputs';

describe('MIDI chords and sustain',()=>{
  let root:ReturnType<typeof createRoot>, div:HTMLDivElement;
  let midi:ReturnType<typeof useMidi>;
  let access:{inputs:Map<string,unknown>;onstatechange:null|(()=>void)};
  let input:{id:string;name:string;state:string;onmidimessage:null|((e:{data:Uint8Array})=>void)};
  const down=vi.fn(),up=vi.fn();
  beforeEach(async()=>{
    Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
    input={id:'test',name:'Test MIDI',state:'connected',onmidimessage:null};
    access={inputs:new Map([['test',input]]),onstatechange:null};
    Object.defineProperty(navigator,'requestMIDIAccess',{configurable:true,value:vi.fn(async()=>access)});
    down.mockClear();up.mockClear();
    function Test(){midi=useMidi(down,up);return null;}
    div=document.createElement('div');root=createRoot(div);
    await act(async()=>{root.render(<Test/>);});
    await act(async()=>{await midi.connect();});
  });
  afterEach(async()=>{await act(async()=>root.unmount());div.remove();});
  const send=(...data:number[])=>act(()=>input.onmidimessage!({data:new Uint8Array(data)}));
  it('reports all chord members and releases only the lifted key',()=>{
    send(0x90,60,90);send(0x90,64,80);send(0x90,67,100);send(0x80,64,0);
    expect(down.mock.calls.map(([n])=>n.midi)).toEqual([60,64,67]);
    expect(up.mock.calls).toEqual([[64,false]]);
  });
  it('separates a physically released key from its sustained sound',()=>{
    send(0x90,60,100);send(0xb0,64,127);send(0x80,60,0);
    expect(up.mock.calls).toEqual([[60,true]]);
    send(0x90,60,100);send(0xb0,64,0);
    // Re-pressing the same key removes it from the pedal-release list.
    expect(up.mock.calls).toEqual([[60,true]]);
    send(0x90,64,100);send(0xb0,64,127);send(0x80,64,0);send(0xb0,64,0);
    expect(up.mock.calls.slice(-2)).toEqual([[64,true],[64]]);
  });
  it('does not release a chord when an unrelated port changes state',()=>{
    send(0x90,60,100);send(0x90,64,100);
    act(()=>access.onstatechange!());
    expect(up).not.toHaveBeenCalled();
    send(0xb0,123,0);
    expect(up.mock.calls).toEqual([[60],[64]]);
  });
});
