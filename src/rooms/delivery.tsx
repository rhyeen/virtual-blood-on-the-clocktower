import { Children, cloneElement, isValidElement, ReactNode, useEffect } from 'react';
import { ChoicePhoneDelivery, CopyText, PhoneDelivery } from '../components/CopyText';
import { Character, Trait } from '../entities/characters';
import { Action, ChoiceReply, PromptRun } from './api';

export type DeliveryEntry = { name: string; messages: string[]; actions: Action[]; runs?: PromptRun[] };
export type ResultDraft = { text: string; count?: number };
export type PromptStep = {
  id: string; player: string; role: string; entries: DeliveryEntry[];
  needsReply: boolean; selectedTargets: string[]; selections: Record<string, string>; blocked?: string; canSendChoice?: boolean;
  beforeSend?: string; gmWait?: string; result?: ResultDraft; bluffRoles?: string[];
};
export type PromptAttempt = { version: number; manual?: boolean; choice?: boolean; messages: { name: string; text: string }[] };
export type PromptProgress = { turn: number; sent: string[]; skipped: string[]; current?: string; legacy?: boolean; deadAtStart?: string[];
  sentBluffs?: { stepId: string; roles: string[] }; attempts?: Record<string, PromptAttempt>; done?: Record<string, boolean> };
export type DeliverPhase = (turn: number, steps: PromptStep[]) => void;
export type DeliveryProps = {
  turn: number;
  onDelivery: DeliverPhase;
  connectedNames?: string[];
  sendToPhone?: (name: string, message: string) => Promise<void>;
  progress?: PromptProgress;
  manualReply?: string;
  manualChoice?: boolean;
  lockChoices?: boolean;
  choicePhones?: ReadonlyMap<string, ChoicePhoneDelivery>;
  choicePhone?: ChoicePhoneDelivery;
  choiceReplies?: ChoiceReply[];
  hasPhoneReply?: boolean;
};

type DeliveryCard = {
  recipient: Character | Trait; contents: ReactNode; impaired?: boolean; preparation?: string; beforeSend?: string; gmWait?: string; bluffRoles?: string[];
};

type DeliveryNode = {
  children?: ReactNode;
  text?: string;
  deliver?: 'prompt' | 'result';
  resultCount?: number;
  recipient?: string;
  phone?: PhoneDelivery;
  'data-action'?: string;
  'data-other-player'?: boolean;
  'data-sibling-selection'?: boolean;
  'aria-label'?: string;
  className?: string;
  value?: string;
  disabled?: boolean;
};

function normalize(message: string) {
  return message.trim().split(/\n\s*\n/).map(paragraph => paragraph.replace(/\s+/g, ' ').trim()).join('\n\n');
}

const resultRoles = new Set(['Bedmaker', 'Fortune Teller', 'Gossipmonger', 'Ravenkeeper', 'Spy']);
export const expectsChoiceResult = (role: string) => resultRoles.has(role);
export const bedmakerResultText = (count: number) => `${count} ${count === 1 ? 'player used' : 'players used'} their ability tonight.`;

function inspectDelivery(cards: DeliveryCard[]) {
  const entries = new Map<string, DeliveryEntry>();
  const choices = new Map<string, { value?: string; options: string[] }>();
  const results: ResultDraft[] = [];
  function player(name: string) {
    const existing = entries.get(name);
    if (existing) return existing;
    const entry: DeliveryEntry = { name, messages: [], actions: [] };
    entries.set(name, entry);
    return entry;
  }
  for (const { recipient, contents, impaired } of cards) {
    if (!recipient.player) continue;
    const name = recipient.player;
    const walk = (node: ReactNode) => Children.forEach(node, child => {
      if (!isValidElement<DeliveryNode>(child)) return;
      const props = child.props;
      if (child.type === CopyText && props.deliver && props.text) {
        const target = props.recipient || name;
        const text = normalize(props.text);
        if (props.deliver === 'result' && target === name && expectsChoiceResult(recipient.role)) {
          results.push({ text, count: props.resultCount });
        } else if (props.deliver !== 'result' || !impaired) {
          player(target).messages.push(text);
        }
        return;
      }
      if (child.type === 'select' && props.className === 'playerChoice' && props['data-action'] && !props.disabled) {
        const options = new Map<string, { value: string; label: string }>();
        Children.forEach(props.children, option => {
          if (!isValidElement<DeliveryNode>(option) || option.type !== 'option' || !option.props.value || option.props.value === '_NULL' ||
            (option.props.disabled && !option.props['data-sibling-selection'])) return;
          const value = option.props.value;
          if (props['data-other-player'] && value === name) return;
          const label = typeof option.props.children === 'string' ? option.props.children : value;
          options.set(value, { value, label: label === '~~~Skip~~~' ? 'Skip tonight' : label });
        });
        const actionId = props['data-action'];
        choices.set(actionId, { value: props.value, options: Array.from(options.keys()) });
        if (options.size) player(name).actions.push({
          id: actionId, label: props['aria-label'] || 'Choose a player', group: recipient.role,
          options: Array.from(options.values()), ...(expectsChoiceResult(recipient.role) && { expectsResult: true }),
        });
        return;
      }
      walk(props.children);
    });
    walk(contents);
  }
  return { entries: Array.from(entries.values()), choices, result: results[results.length - 1] };
}

export function phaseDelivery(cards: DeliveryCard[]): DeliveryEntry[] {
  return inspectDelivery(cards).entries;
}

export const promptKey = (recipient: Character | Trait) => JSON.stringify([recipient.role, recipient.player]);
export const promptAnchor = (id: string) => `action-${encodeURIComponent(id)}`;

export function buildPromptSteps(cards: DeliveryCard[], roleOrder: readonly string[] = []): PromptStep[] {
  const groups = new Map<string, DeliveryCard[]>();
  for (const card of cards) {
    if (!card.recipient.player) continue;
    const key = promptKey(card.recipient);
    const group = groups.get(key) || [];
    group.push(card);
    groups.set(key, group);
  }
  const order = (role: string) => {
    const index = roleOrder.indexOf(role);
    return index < 0 ? roleOrder.length : index;
  };
  return Array.from(groups.entries()).flatMap(([id, group]) => {
    const { entries, choices: inspected, result } = inspectDelivery(group);
    const { player, role } = group[0].recipient;
    if (!player) return [];
    const choices = Array.from(inspected.values());
    const needsReply = choices.some(choice => !choice.value || !choice.options.includes(choice.value)) ||
      new Set(choices.map(choice => choice.value)).size !== choices.length;
    // Every phone action uses one target, or a pair of distinct targets.
    const canAnswer = choices.every(choice => choice.options.length > 0) &&
      (choices.length < 2 || new Set(choices.flatMap(choice => choice.options)).size >= choices.length);
    const preparation = group.find(card => card.preparation)?.preparation;
    const beforeSend = group.find(card => card.beforeSend)?.beforeSend;
    const blocked = preparation || (!canAnswer ? 'There are too few eligible targets for this action.' : undefined) ||
      (!entries.length && !beforeSend ? 'No private result is ready. Send a private ruling if needed.' : undefined);
    const selectedTargets = needsReply ? [] : choices.flatMap(choice => choice.value ?? []);
    const selections = Object.fromEntries(Array.from(inspected, ([id, choice]) => [id, choice.value ?? '']));
    return [{ id, player, role, entries, needsReply, selectedTargets, selections, blocked, canSendChoice: choices.length > 0 && canAnswer && !preparation,
      beforeSend, gmWait: group.find(card => card.gmWait)?.gmWait, result,
      bluffRoles: group.find(card => card.bluffRoles)?.bluffRoles }];
  }).sort((first, second) => order(first.role) - order(second.role));
}

export function releasedDelivery(steps: PromptStep[], progress?: PromptProgress): DeliveryEntry[] {
  const entries = new Map<string, DeliveryEntry>();
  const forPlayer = (name: string) => {
    const entry = entries.get(name) ?? { name, messages: [], actions: [] };
    entries.set(name, entry);
    return entry;
  };
  for (const step of steps) {
    const attempt = progress?.attempts?.[step.id];
    if (attempt) {
      const actions = step.entries.find(entry => entry.name === step.player)?.actions ?? [];
      const messages = new Map((attempt.manual ? [] : attempt.messages).map(({ name, text }) => [name, text]));
      if (!messages.has(step.player)) messages.set(step.player, '');
      for (const [name, text] of Array.from(messages)) {
        const target = forPlayer(name);
        const mode = name !== step.player ? 'info' : attempt.manual ? 'manual' : attempt.choice ? 'choice' : 'info';
        (target.runs ??= []).push({ key: step.id, version: attempt.version, role: step.role, mode, ...(text && { text }) });
        if (mode === 'choice' && step.canSendChoice) target.actions.push(...actions);
      }
      continue;
    }
    if (progress?.skipped.includes(step.id) || (!progress?.legacy && !progress?.sent.includes(step.id))) continue;
    for (const entry of step.entries) {
      const target = forPlayer(entry.name);
      target.messages.push(...entry.messages);
      if (!step.blocked && (progress?.legacy || (step.id === progress?.current && step.needsReply))) target.actions.push(...entry.actions);
    }
  }
  return Array.from(entries.values());
}

export function promptDelivery(recipient: Character | Trait, delivery?: DeliveryProps): DeliveryProps | undefined {
  if (!delivery) return undefined;
  const hasPhoneReply = delivery.choiceReplies?.some(reply => reply.turn === delivery.turn && reply.role === recipient.role &&
    reply.name.trim().toLowerCase() === recipient.player?.trim().toLowerCase());
  const id = promptKey(recipient);
  const choicePhone = delivery.choicePhones?.get(id);
  if (!delivery.progress || delivery.progress.legacy) return { ...delivery, hasPhoneReply, choicePhone };
  return {
    ...delivery,
    hasPhoneReply,
    choicePhone,
    manualChoice: id === delivery.manualReply,
    sendToPhone: delivery.progress.sent.includes(id) && !delivery.progress.skipped.includes(id) ? delivery.sendToPhone : undefined,
    lockChoices: id !== delivery.progress.current,
  };
}

export function PhaseDelivery({ turn, onDelivery, steps }: DeliveryProps & { steps: PromptStep[] }) {
  const payload = JSON.stringify(steps);
  useEffect(() => { onDelivery(turn, JSON.parse(payload)); }, [onDelivery, turn, payload]);
  return null;
}

export function displayPlayerPrompt(contents: ReactNode, player: string | undefined, delivery?: DeliveryProps, holdResults = false): ReactNode {
  if (!player || !delivery) return contents;
  const approvedName = (name: string) => delivery.connectedNames?.find(approved => approved.trim().toLowerCase() === name.trim().toLowerCase());
  const connected = !!approvedName(player) && !delivery.manualChoice;
  const sendToPhone = delivery.sendToPhone;

  const display = (nodes: ReactNode): ReactNode => Children.map(nodes, child => {
    if (!isValidElement<DeliveryNode>(child)) return child;
    if (child.type === CopyText) {
      const { text, deliver, recipient } = child.props;
      const target = approvedName(recipient || player);
      if (deliver === 'result' && !recipient && delivery.hasPhoneReply) return child;
      if (text && deliver === 'prompt' && !recipient && target && delivery.choicePhone) {
        return cloneElement(child, { phone: { recipient: target, ...delivery.choicePhone } });
      }
      if (!text || !deliver || !target || !sendToPhone || delivery.manualChoice || (deliver === 'result' && holdResults)) return child;
      return cloneElement(child, { phone: { recipient: target, send: () => sendToPhone(target, normalize(text)) } });
    }
    if ((connected || delivery.lockChoices) && child.type === 'select' && child.props['data-action']) return cloneElement(child, { disabled: true });
    if (child.props.children === undefined) return child;
    return cloneElement(child, {}, display(child.props.children));
  });
  return display(contents);
}
