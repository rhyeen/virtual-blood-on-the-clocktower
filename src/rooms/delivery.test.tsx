import { PromptMessage } from '../components/PromptMessage';
import { Character } from '../entities/characters';
import { buildPhaseActions, phaseDelivery, releasedDelivery } from './delivery';

const oracle = new Character('Oracle', true, 'townsfolk');
oracle.player = 'Ada';

test('publishes only explicitly private messages and routes it to the intended phone', () => {
  expect(phaseDelivery([{ recipient: oracle, contents: <>
    <PromptMessage text="You are the Oracle." deliver="prompt" />
    <p>Storyteller-only notes</p>
    <PromptMessage text="Secret message for another player" deliver="prompt" recipient="Evan" />
  </> }])).toEqual([
    { name: 'Ada', messages: ['You are the Oracle.'], actions: [] },
    { name: 'Evan', messages: ['Secret message for another player'], actions: [] },
  ]);
});

test('holds impaired results and excludes storyteller-only controls and illegal targets', () => {
  const [recipient] = phaseDelivery([{ recipient: oracle, impaired: true, contents: <>
    <PromptMessage text="Choose another player." deliver="prompt" />
    <PromptMessage text="The true answer" deliver="result" />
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

test('a held ruling is available to edit and only delivered after an explicit send', () => {
  const { steps: [step] } = buildPhaseActions([{ recipient: oracle, impaired: true, contents:
    <PromptMessage text="The true answer." deliver="result" /> }]);
  expect(step.drafts).toEqual({ Ada: 'The true answer.' });
  expect(releasedDelivery([step], { turn: 2, sent: [], skipped: [], legacy: true })).toEqual([]);
  expect(releasedDelivery([step], { turn: 2, sent: [step.id], skipped: [],
    attempts: { [step.id]: { version: 1, messages: [{ name: 'Ada', text: 'The storyteller’s ruling.' }] } } })).toEqual([
    { name: 'Ada', actions: [], messages: [], runs: [{ key: step.id, version: 1, role: 'Oracle', mode: 'info', text: 'The storyteller’s ruling.' }] },
  ]);
});
