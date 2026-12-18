import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CopyText } from './CopyText';

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard');
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
});

test.each([
  [undefined, 'Copied to clipboard'],
  [new Error('Permission denied'), 'FAILED to copy'],
])('reports the outcome of copying a player message (%s)', async (error, message) => {
  const writeText = error ? jest.fn().mockRejectedValue(error) : jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const onCopy = jest.fn();
  render(<CopyText text="   You are the Oracle.   " onCopy={onCopy} />);

  fireEvent.click(screen.getByText(/You are the Oracle/));
  expect(writeText).toHaveBeenCalledWith('You are the Oracle.');
  await waitFor(() => expect(onCopy).toHaveBeenCalledWith(expect.stringContaining(message)));
});
