import { useLayoutEffect, useRef, useState } from 'react';

const labels = { opening: 'Opening', day: 'Day', night: 'Night' } as const;

export function PhaseFinishBar({ phase, hint, disabled, onFinish }: {
  phase: keyof typeof labels; hint: string; disabled: boolean; onFinish: () => void;
}) {
  const bar = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const element = bar.current;
    if (!element) return;
    const measure = () => setHeight(Math.ceil(element.getBoundingClientRect().height));
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hint]);

  return <div style={{ height }}>
    <section ref={bar} className="phase-finish-bar" aria-label={`${labels[phase]} controls`}>
      <div className="phase-finish-content">
        <p>{hint}</p>
        <button type="button" className="button button-accent" disabled={disabled} onClick={onFinish}>Finish {phase}</button>
      </div>
    </section>
  </div>;
}
