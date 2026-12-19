import { FunctionComponent, ReactElement, useState } from 'react';

export type ChoicePhoneDelivery = { sendChoice: () => void; status: 'ready' | 'unavailable' | 'syncing' | 'sent' };
export type PhoneDelivery = { recipient: string } & (ChoicePhoneDelivery | { send: () => Promise<void> });

interface Props {
  text: string;
  onCopy: (copySuccessMessage: string) => void;
  deliver?: 'prompt' | 'result';
  resultCount?: number;
  recipient?: string;
  phone?: PhoneDelivery;
}

export const CopyText: FunctionComponent<Props> = (props): ReactElement => {
  const display = props.text.trim().split(/\n\s*\n/).map(paragraph => paragraph.replace(/\s+/g, ' ').trim()).join('\n\n');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ recipient: string; message: string; error?: string }>();
  const currentFeedback = feedback?.recipient === props.phone?.recipient && feedback?.message === display ? feedback : undefined;

  const copyTextToClipboard = async () => {
    const text = props.text.trim();
    try {
      await navigator.clipboard.writeText(text);
      props.onCopy('📋 Copied to clipboard: "' + text + '"');
    } catch (err) {
      props.onCopy('🔴🔴🔴 FAILED to copy: ' + text + ' --- ' + err);
    }
  };

  const send = async () => {
    if (!props.phone || !('send' in props.phone) || sending) return;
    const { recipient, send: sendMessage } = props.phone;
    setSending(true);
    setFeedback(undefined);
    try {
      await sendMessage();
      setFeedback({ recipient, message: display });
    } catch (error) {
      setFeedback({ recipient, message: display, error: error instanceof Error ? error.message : 'Unable to send the message.' });
    } finally {
      setSending(false);
    }
  };

  const copyButton = (
    <button type="button" className="copyText" onClick={copyTextToClipboard}>
      <span className="copy-message">{display}</span><span className="copy-label">Copy</span>
    </button>
  );
  if (!props.phone) return copyButton;
  const choice = 'sendChoice' in props.phone ? props.phone : undefined;
  const busy = sending || choice?.status === 'syncing';

  return <div className="phone-message">
    {copyButton}
    <button type="button" className="button phone-send" aria-label={`${choice?.status === 'sent' ? 'Sent' : 'Send'} to phone for ${props.phone.recipient}`}
      onClick={choice?.sendChoice ?? send} disabled={busy || (!!choice && choice.status !== 'ready')}>
      {busy ? 'Sending…' : choice?.status === 'sent' ? 'Sent to phone' : 'Send to phone'}
    </button>
    {!choice && currentFeedback && <p className="save-feedback" role={currentFeedback.error ? 'alert' : 'status'}>
      {currentFeedback.error || `Sent to ${currentFeedback.recipient}.`}
    </p>}
  </div>;
}
