import { fireEvent, render, screen } from '@testing-library/react';
import { CopyText } from '../components/CopyText';
import { Character } from '../entities/characters';
import { displayPlayerPrompt, phaseDelivery } from './delivery';

const oracle = new Character('Oracle', true, 'townsfolk');
oracle.player = 'Ada';
const copy = () => {};

test('publishes only explicitly private copy and routes it to the intended phone', () => {
  expect(phaseDelivery([{ recipient: oracle, contents: <>
    <CopyText text="You are the Oracle." deliver="prompt" onCopy={copy} />
    <CopyText text="Storyteller-only notes" onCopy={copy} />
    <CopyText text="Secret message for another player" deliver="prompt" recipient="Evan" onCopy={copy} />
  </> }])).toEqual([
    { name: 'Ada', messages: ['You are the Oracle.'], actions: [] },
    { name: 'Evan', messages: ['Secret message for another player'], actions: [] },
  ]);
});

test('holds impaired results and excludes storyteller-only controls and illegal targets', () => {
  const [recipient] = phaseDelivery([{ recipient: oracle, impaired: true, contents: <>
    <CopyText text="Choose another player." deliver="prompt" onCopy={copy} />
    <CopyText text="The true answer" deliver="result" onCopy={copy} />
    <select className="storyTellerChoice" aria-label="Storyteller-only clue">
      <option value="Hidden">Hidden alignment information</option>
    </select>
    <select className="playerChoice" data-action="query" data-other-player aria-label="Your target">
      <option value="_NULL">Select a player</option><option value="Ada">Ada</option>
      <option value="Evan">Evan</option><option value="Kade" disabled>Kade</option>
    </select>
  </> }]);
  expect(recipient.messages).toEqual(['Choose another player.']);
  expect(recipient.actions).toEqual([{ id: 'query', label: 'Your target', group: 'Oracle', options: [{ value: 'Evan', label: 'Evan' }] }]);
});

test('the GM can send a message to its approved recipient without forwarding a held result', async () => {
  const sendToPhone = jest.fn().mockResolvedValue(undefined);
  render(<>{displayPlayerPrompt(<>
    <CopyText text="Choose a player." deliver="prompt" recipient="Evan" onCopy={copy} />
    <CopyText text="True but held result." deliver="result" onCopy={copy} />
    <CopyText text="Message for an unapproved phone." deliver="prompt" recipient="Casey" onCopy={copy} />
  </>, 'Ada', { turn: 2, onDelivery: jest.fn(), connectedNames: ['Ada', 'Evan'], sendToPhone }, true)}</>);

  const send = screen.getByRole('button', { name: 'Send to phone for Evan' });
  expect(screen.getAllByRole('button', { name: /Send to phone/ })).toHaveLength(1);
  fireEvent.click(send);
  expect(await screen.findByRole('status')).toHaveTextContent('Sent to Evan.');
  expect(sendToPhone).toHaveBeenCalledWith('Evan', 'Choose a player.');
});
