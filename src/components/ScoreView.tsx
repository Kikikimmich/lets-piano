import { useEffect, useRef, useState } from 'react';
import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import type { Score } from '../lib/score';

export default function ScoreView({score, beat, zoom, follow, onError}: {score: Score; beat: number; zoom: number; follow: boolean; onError: (s: string) => void}) {
  const container = useRef<HTMLDivElement>(null), osmd = useRef<OpenSheetMusicDisplay | null>(null);
  const currentBeat = useRef(beat), errorCallback = useRef(onError);
  currentBeat.current = beat; errorCallback.current = onError;
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!container.current) return;
    const display = new OpenSheetMusicDisplay(container.current, {
      autoResize: false, backend: 'svg', drawTitle: false, drawComposer: false,
      drawPartNames: false, drawPartAbbreviations: false, drawMeasureNumbers: true,
      drawingParameters: 'default', followCursor: false,
      cursorsOptions: [{type: 0, color: '#c45b40', alpha: .17, follow: false}],
    });
    let disposed = false;
    osmd.current = display;
    setLoading(true);
    const render = () => {
      if (disposed || !display.IsReadyToRender()) return;
      try {
        display.Zoom = zoom; display.render(); display.cursor.reset();
        const target=score.groups[Math.max(0,score.groups.findLastIndex(g=>g.beat<=currentBeat.current+.001))].beat;
        let limit = 20000;
        while (!display.cursor.Iterator.EndReached && display.cursor.Iterator.CurrentSourceTimestamp.RealValue * 4 < target - .001 && limit-- > 0) display.cursor.next();
        display.cursor.show();
      } catch (e) { errorCallback.current(`乐谱渲染失败：${String(e)}`); }
    };
    void display.load(score.xml).then(() => { if (!disposed) { render(); setLoading(false); } }).catch(e => { if (!disposed) { setLoading(false); errorCallback.current(`无法显示乐谱：${String(e)}`); } });
    let resizeTimer: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 120); });
    observer.observe(container.current);
    return () => { disposed = true; clearTimeout(resizeTimer); observer.disconnect(); display.clear(); if (osmd.current === display) osmd.current = null; };
  }, [score, zoom]);
  useEffect(() => {
    const display = osmd.current;
    if (!display?.IsReadyToRender() || loading) return;
    try {
      const cursor = display.cursor;
      const target=score.groups[Math.max(0,score.groups.findLastIndex(g=>g.beat<=beat+.001))].beat;
      if (cursor.Iterator.EndReached || cursor.Iterator.CurrentSourceTimestamp.RealValue * 4 > target + .001) cursor.reset();
      let limit = 20000;
      while (!cursor.Iterator.EndReached && cursor.Iterator.CurrentSourceTimestamp.RealValue * 4 < target - .001 && limit-- > 0) cursor.next();
      cursor.show();
      if (follow && cursor.cursorElement) {
        const el = cursor.cursorElement;
        const parent = container.current?.closest('.score-scroll');
        if (parent) {
          const box = el.getBoundingClientRect(), view = parent.getBoundingClientRect();
          if (box.top < view.top + 50 || box.bottom > view.bottom - 50) parent.scrollTo({top: parent.scrollTop + box.top - view.top - 120, behavior: 'smooth'});
        }
      }
    } catch { /* cursor can be rebuilding during resize */ }
  }, [beat, loading, follow, score]);
  return <div className="notation-wrap">{loading && <div className="notation-loading">正在排版乐谱…</div>}<div ref={container} className="notation" aria-label="钢琴双行五线谱" /></div>;
}
