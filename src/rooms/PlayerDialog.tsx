import { ReactNode, useEffect, useId, useRef } from 'react';
import { snoozeSeconds } from './MessageReminder';

export function PlayerDialog({ title, children, close, closeLabel = 'Close', alert, snooze, showing = true }: {
  title: string; children: ReactNode; close?: () => void; closeLabel?: string; alert?: boolean; snooze?: () => void; showing?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    if (!showing) return;
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector('h2')?.focus();
    return () => dialog.close();
  }, [showing]);
  return <dialog ref={ref} className="player-dialog" aria-labelledby={heading} onCancel={event => {
    event.preventDefault();
    event.stopPropagation();
    close?.();
  }}>
    <div className="dialog-heading">
      <div>{alert && <p className="message-alert"><span aria-hidden="true" />New private message</p>}<h2 id={heading} tabIndex={-1}>{title}</h2></div>
      {(snooze || close) && <div className="dialog-heading-actions">
        {snooze && <button type="button" className="button" onClick={snooze}>Hide {snoozeSeconds}s</button>}
        {close && <button type="button" className="button" onClick={close}>{closeLabel}</button>}
      </div>}
    </div>
    <div className="dialog-body">{children}</div>
  </dialog>;
}
