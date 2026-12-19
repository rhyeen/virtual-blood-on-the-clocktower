import { PlayerMessage } from './api';

// This heading also identifies bluff lists already saved in private opening messages.
export const bluffAnnouncement = 'Here are some unused roles you can use as bluffs:';

export function readBluffParagraph(paragraph: string) {
  const text = paragraph.trim().replace(/\s+/g, ' ');
  if (!text.startsWith(bluffAnnouncement)) return undefined;
  const listEnd = text.indexOf('. Choose a role', bluffAnnouncement.length);
  if (listEnd === -1) return undefined;
  const roles = Array.from(new Set(text.slice(bluffAnnouncement.length, listEnd).split(',').map(name => name.trim()).filter(Boolean)));
  if (roles.length) return { roles, instructions: text.slice(listEnd + 2) };
  return undefined;
}

export function deliveredBluffRoles(inbox: PlayerMessage[]) {
  for (const message of [...inbox].reverse()) {
    if (message.kind === 'bluffs') return message.roles;
    if (message.phase !== 'opening') continue;
    for (const text of [...message.messages].reverse()) {
      for (const paragraph of text.split(/\n\s*\n/)) {
        const bluffs = readBluffParagraph(paragraph);
        if (bluffs) return bluffs.roles;
      }
    }
  }
  return [];
}
