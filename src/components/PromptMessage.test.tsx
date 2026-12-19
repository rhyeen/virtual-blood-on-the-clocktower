import { render, screen } from '@testing-library/react';
import { PromptMessage } from './PromptMessage';

test('shows the suggested message as readable text', () => {
  render(<PromptMessage text={'   You are the Oracle.\n  Ask me a yes/no question.  '} deliver="prompt" />);
  expect(screen.getByText('You are the Oracle. Ask me a yes/no question.')).toBeVisible();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
