import { ReactNode } from 'react';
import { Character, Trait } from '../entities/characters';

interface Props {
  recipient: Character | Trait;
  impairment?: string;
  controls?: ReactNode;
  children: ReactNode;
}

export function PromptCard({ recipient, impairment, controls, children }: Props) {
  return (
    <article className="prompt-card" data-alignment={recipient instanceof Character ? recipient.type : undefined}>
      <header className="prompt-header">
        <strong>{recipient.player}</strong>
        <span className="prompt-role">{recipient.role}:</span>
        {impairment && <span className="impairment">{impairment}</span>}
      </header>
      <div className="prompt-message">{children}</div>
      {controls && <div className="prompt-controls">{controls}</div>}
    </article>
  );
}

export function CopyFeedback({ message, dismiss }: { message: string; dismiss: () => void }) {
  if (!message) return null;
  return (
    <div className="copy-feedback">
      <div role="status">{message}</div>
      <button type="button" className="button" onClick={dismiss}>Dismiss</button>
    </div>
  );
}
