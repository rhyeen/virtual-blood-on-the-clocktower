import { ReactNode } from 'react';

export interface StorytellerChoiceProps {
  label: string;
  value?: string;
  onSelect: (value?: string) => void;
  children: ReactNode;
}

export function StorytellerChoice({ label, value, onSelect, children }: StorytellerChoiceProps) {
  return <label className="storyteller-choice">{label}
    <select className="storyTellerChoice" value={value ?? ''} onChange={event => onSelect(event.target.value || undefined)}>
      {children}
    </select>
  </label>;
}
