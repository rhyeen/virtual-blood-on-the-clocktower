import { ReactNode } from 'react';
import { Character, Trait } from '../entities/characters';

interface Props {
  recipient: Character | Trait;
  impairment?: string;
  anchor?: string;
  returnToQueue?: boolean;
  controls?: ReactNode;
  children: ReactNode;
}

export function PromptCard({ recipient, impairment, controls, children, anchor, returnToQueue }: Props) {
  return (
    <article className="prompt-card" id={anchor} tabIndex={anchor ? -1 : undefined} data-alignment={recipient instanceof Character ? recipient.type : undefined}>
      <header className="prompt-header">
        <strong>{recipient.player}</strong>
        <span className="prompt-role">{recipient.role}:</span>
        {impairment && <span className="impairment">{impairment}</span>}
      </header>
      <div className="prompt-message">{children}</div>
      {controls && <div className="prompt-controls">{controls}</div>}
      {returnToQueue && <a className="prompt-back" href="#prompt-queue">Back to player prompts</a>}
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
