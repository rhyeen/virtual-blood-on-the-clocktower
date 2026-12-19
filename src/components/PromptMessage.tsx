export function normalizePrompt(text: string) {
  return text.trim().split(/\n\s*\n/).map(paragraph => paragraph.replace(/\s+/g, ' ').trim()).join('\n\n');
}

interface Props {
  text: string;
  deliver: 'prompt' | 'result';
  resultCount?: number;
  recipient?: string;
}

export function PromptMessage({ text }: Props) {
  return <p className="prompt-text">{normalizePrompt(text)}</p>;
}
