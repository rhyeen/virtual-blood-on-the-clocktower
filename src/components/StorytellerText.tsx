import { FunctionComponent, ReactElement } from 'react';

interface Props {
  text: string;
  sendTo?: string;
}

export const StorytellerText: FunctionComponent<Props> = (props): ReactElement => {
  return (
    <span className="storyteller-message"><strong>Storyteller{props.sendTo ? `, send to ${props.sendTo}` : ''}:</strong> {props.text}</span>
  );
}
