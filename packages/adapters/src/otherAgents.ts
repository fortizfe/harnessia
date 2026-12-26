import { join } from 'node:path';
import { fileAgent, inHome } from './fileAgent';

const codexHome = () => process.env.CODEX_HOME || inHome('.codex');
const copilotHome = () => process.env.COPILOT_HOME || inHome('.copilot');

/** Folders as the documentation of each agent gives them. */
export const otherAgents = [
  fileAgent({
    id: 'codex',
    name: 'Codex',
    home: codexHome,
    personal: () => [inHome('.agents')],
    project: ['.agents'],
    instructions: (repository) =>
      [codexHome(), repository].map((folder) =>
        ['AGENTS.override.md', 'AGENTS.md'].map((name) => join(folder, name)),
      ),
  }),
  // shortcut: COPILOT_SKILLS_DIRS is not read; add it if someone uses it.
  fileAgent({
    id: 'copilot',
    name: 'Copilot',
    home: copilotHome,
    personal: () => [copilotHome(), inHome('.agents')],
    project: ['.github', '.agents', '.claude'],
    instructions: (repository) => [
      join(copilotHome(), 'copilot-instructions.md'),
      { folder: join(copilotHome(), 'instructions'), ending: '.instructions.md' },
      join(repository, '.github', 'copilot-instructions.md'),
      {
        folder: join(repository, '.github', 'instructions'),
        ending: '.instructions.md',
      },
      ...['AGENTS.md', 'CLAUDE.md', join('.claude', 'CLAUDE.md'), 'GEMINI.md'].map(
        (name) => join(repository, name),
      ),
    ],
  }),
  fileAgent({
    id: 'gemini',
    name: 'Gemini CLI',
    home: () => inHome('.gemini'),
    personal: () => ['.gemini', '.agents'].map(inHome),
    project: ['.gemini', '.agents'],
    instructions: (repository) => [
      join(inHome('.gemini'), 'GEMINI.md'),
      join(repository, 'GEMINI.md'),
    ],
  }),
  fileAgent({
    id: 'cursor',
    name: 'Cursor',
    home: () => inHome('.cursor'),
    personal: () => ['.agents', '.cursor', '.claude', '.codex'].map(inHome),
    project: ['.agents', '.cursor', '.claude', '.codex'],
    instructions: (repository) => [
      join(repository, 'AGENTS.md'),
      { folder: join(repository, '.cursor', 'rules'), ending: '.mdc' },
    ],
  }),
];
