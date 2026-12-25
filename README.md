# Harnessia

See which AI harness is set up on your machine.

**Work in progress.** Today Harnessia lists your personal Claude Code skills from the
terminal. The local web panel, version and origin of each skill, project and plugin
skills, and repositories are coming next. It is not published on npm yet.

## Try it

You need [Node.js](https://nodejs.org) 22.12 or later.

```sh
git clone https://github.com/fortizfe/harnessia.git
cd harnessia
npm ci
npm run build
node packages/cli/dist/main.js --json
```

Harnessia reads `~/.claude/skills`. If you set `CLAUDE_CONFIG_DIR`, it reads the
`skills` folder inside it instead. The `synced` subfolder is not listed yet.

## What you get

```json
{
  "skills": [
    {
      "name": "release-notes",
      "summary": "Write release notes from the git history",
      "realPath": "/home/you/code/my-skills/release-notes",
      "installations": [
        {
          "path": "/home/you/.claude/skills/release-notes",
          "agent": "claude-code",
          "scope": "personal"
        }
      ]
    }
  ],
  "warnings": []
}
```

The summary is the skill's `description`, or the first paragraph of its `SKILL.md`
when there is none. A skill linked more than once appears once, with every
installation.

Problems never stop the scan. They are listed under `warnings`:

| Kind                 | What it means                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------ |
| `broken-link`        | A link points to something that no longer exists.                                          |
| `circular-link`      | A link ends up pointing to itself.                                                         |
| `missing-skill-file` | A folder in your skills has no `SKILL.md`.                                                 |
| `invalid-yaml`       | The frontmatter of a `SKILL.md` cannot be read. The skill is listed under its folder name. |
| `unreadable`         | Harnessia is not allowed to read it, or `SKILL.md` links to a file with another name.      |
| `duplicate-name`     | Two different skills share a name.                                                         |

## What Harnessia never does

- It never writes to your skills, repositories or agent settings.
- It never runs anything found in a skill.
- It never uses the network and sends no telemetry.

## License

[MIT](LICENSE)
