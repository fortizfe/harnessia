# Harnessia

See which AI harness is set up on your machine.

**Work in progress.** Today Harnessia shows your personal Claude Code skills in a local
web panel or as JSON. The version and origin of each skill, project and plugin skills,
skill details and repositories are coming next. It is not published on npm yet.

![The Harnessia panel listing six sample skills](docs/panel.png)

## Try it

You need [Node.js](https://nodejs.org) 22.12 or later.

```sh
git clone https://github.com/fortizfe/harnessia.git
cd harnessia
npm ci
npm run build
node packages/cli/dist/main.js
```

Harnessia prints an address such as `http://127.0.0.1:51234/#Xk3…` and opens it in your
browser. If the browser does not open, copy the whole address into it: the part after
`#` is the access key for this session. Press Ctrl+C in the
terminal to stop.

In the panel you can search by name or summary and see the warnings. Press **Refresh**,
or come back to the tab, to scan again.

Add `--json` to print the scan in the terminal instead.

Harnessia reads `~/.claude/skills`. If you set `CLAUDE_CONFIG_DIR`, it reads the
`skills` folder inside it instead. The `synced` subfolder is not listed yet.

## What `--json` returns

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
- It never uses the network beyond your own machine, and sends no telemetry. The panel
  only listens on `127.0.0.1`, refuses requests from other sites and needs the access key
  to show your skills.

## License

[MIT](LICENSE)
