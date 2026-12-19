import { useState } from 'react';
import { Character } from '../entities/characters';

export const MAX_BLUFF_ROLES = 3;

interface Props {
  choices: { character: Character; index: number }[];
  selectedCount: number;
  villain: string;
  locked?: boolean;
  onChange: (index: number, checked: boolean) => void;
  send?: { key: string; disabled: boolean; toPhone: () => Promise<void> };
}

export function SendBluffsButton({ recipient, disabled, send }: { recipient: string; disabled: boolean; send: () => Promise<void> }) {
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const deliver = async () => {
    setSending(true);
    setFeedback(undefined);
    try {
      await send();
      setFeedback({ text: `Bluffs sent to ${recipient}.` });
    } catch (failure) {
      setFeedback({ text: failure instanceof Error ? failure.message : 'Unable to send the bluffs.', error: true });
    } finally {
      setSending(false);
    }
  };
  return <div className="bluff-send">
    <button type="button" className="button" disabled={disabled || sending} onClick={() => void deliver()}>{sending ? 'Sending…' : 'Send bluffs to phone'}</button>
    {feedback && <p className={feedback.error ? 'room-error' : 'save-feedback'} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
  </div>;
}

export function BluffRoles({ choices, selectedCount, villain, locked, onChange, send }: Props) {
  return (
    <section className="bluff-panel" aria-labelledby="bluffs-title">
      <div className="bluff-heading">
        <div>
          <h3 id="bluffs-title">Villain bluffs</h3>
          <p>{locked ? `These roles went into ${villain}’s opening message.` : 'Choose three unused good roles for the opening message.'}</p>
        </div>
        <span className="panel-count" aria-label={`${selectedCount} of ${MAX_BLUFF_ROLES} bluff roles selected`}>{selectedCount}/{MAX_BLUFF_ROLES}</span>
      </div>
      {!locked && (choices.length ? <div className="bluff-choices" role="group" aria-label="Unused good roles">
        {choices.map(({ character, index }) => <label className="bluff-choice" key={index}>
          <input type="checkbox" checked={character.sharedWithVillainIfUnused}
            disabled={!character.sharedWithVillainIfUnused && selectedCount >= MAX_BLUFF_ROLES}
            onChange={event => onChange(index, event.target.checked)} />
          <span>{character.role}</span>
        </label>)}
      </div> : <p className="empty-state">No unused good roles are available.</p>)}
      {send && <div className="bluff-panel-actions"><SendBluffsButton key={send.key} recipient={villain} disabled={send.disabled} send={send.toPhone} /></div>}
    </section>
  );
}
