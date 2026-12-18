import { FunctionComponent, ReactElement } from 'react';

interface Props {
  text: string;
  onCopy: (copySuccessMessage: string) => void;
}

export const CopyText: FunctionComponent<Props> = (props): ReactElement => {
  const display = props.text.trim().split(/\n\s*\n/).map(paragraph => paragraph.replace(/\s+/g, ' ').trim()).join('\n\n');

  const copyTextToClipboard = async () => {
    const text = props.text.trim();
    try {
      await navigator.clipboard.writeText(text);
      props.onCopy('📋 Copied to clipboard: "' + text + '"');
    } catch (err) {
      props.onCopy('🔴🔴🔴 FAILED to copy: ' + text + ' --- ' + err);
    }
  };

  return (
    <button type="button" className="copyText" onClick={copyTextToClipboard}>
      <span className="copy-message">{display}</span><span className="copy-label">Copy</span>
    </button>
  );
}
