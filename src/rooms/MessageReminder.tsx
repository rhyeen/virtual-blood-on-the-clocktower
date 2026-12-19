import { useEffect, useState } from 'react';

export const snoozeSeconds = 15;
const delay = snoozeSeconds * 1000;

type Reminder<T> = { item: T; until: number };

export function useMessageReminder<T>(onWake?: (item: T) => void) {
  const [reminder, setReminder] = useState<Reminder<T>>();
  useEffect(() => {
    if (!reminder) return;
    const timer = setTimeout(() => {
      setReminder(undefined);
      onWake?.(reminder.item);
    }, Math.max(0, reminder.until - Date.now()));
    return () => clearTimeout(timer);
  }, [onWake, reminder]);

  const snooze = (item: T) => setReminder({ item, until: Date.now() + delay });
  const restore = () => {
    if (reminder) onWake?.(reminder.item);
    setReminder(undefined);
  };
  return { reminder, snooze, restore };
}

export function MessageReminder({ title, timer, restore }: {
  title: string; timer: Reminder<unknown>; restore: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(interval);
  }, []);
  const remaining = Math.max(0, Math.min(delay, timer.until - now));
  return <section className="message-reminder" aria-label={title}>
    <div className="reminder-row">
      <div><p className="message-alert"><span aria-hidden="true" />{title}</p><span className="reminder-time">Reopens in {Math.ceil(remaining / 1000)}s</span></div>
      <button type="button" className="button button-accent" onClick={restore}>Open now</button>
    </div>
    <progress aria-label="Time until the message reopens" max={delay} value={delay - remaining} />
  </section>;
}
