import { fileAgent, inHome } from './fileAgent';

const copilotHome = () => process.env.COPILOT_HOME || inHome('.copilot');

/** Folders as the documentation of each agent gives them. */
export const otherAgents = [
  fileAgent({
    id: 'codex',
    name: 'Codex',
    home: () => inHome('.codex'),
    personal: () => [inHome('.agents')],
    project: ['.agents'],
  }),
  // shortcut: COPILOT_SKILLS_DIRS is not read; add it if someone uses it.
  fileAgent({
    id: 'copilot',
    name: 'Copilot',
    home: copilotHome,
    personal: () => [copilotHome(), inHome('.agents')],
    project: ['.github', '.agents', '.claude'],
  }),
  fileAgent({
    id: 'gemini',
    name: 'Gemini CLI',
    home: () => inHome('.gemini'),
    personal: () => ['.gemini', '.agents'].map(inHome),
    project: ['.gemini', '.agents'],
  }),
  fileAgent({
    id: 'cursor',
    name: 'Cursor',
    home: () => inHome('.cursor'),
    personal: () => ['.agents', '.cursor', '.claude', '.codex'].map(inHome),
    project: ['.agents', '.cursor', '.claude', '.codex'],
  }),
];
