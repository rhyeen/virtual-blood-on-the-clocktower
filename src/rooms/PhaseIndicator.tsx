import { Phase, phaseTitle } from './api';

export const isNightPhase = (phase: Phase) => phase === 'opening' || phase === 'night';

export function PhaseIndicator({ phase }: { phase: Phase }) {
  const night = isNightPhase(phase);
  return <span className="phase-indicator" data-night={night}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {night ? <path d="M20.5 14.2A8.7 8.7 0 0 1 9.8 3.5 8.7 8.7 0 1 0 20.5 14.2Z" /> :
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5m-7 2a5 5 0 1 0 0 10 5 5 0 1 0 0-10Z" />}
    </svg>
    <span>{phaseTitle(phase)}</span>
  </span>;
}
