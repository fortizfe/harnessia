# Harnessia

See which AI harness is set up on your machine.

**Work in progress.** Today Harnessia shows your personal Claude Code skills in a local
web panel or as JSON, with the origin and version of each one. Project and plugin skills,
skill details and repositories are coming next. It is not published on npm yet.

![The Harnessia panel listing five sample skills with their origin and version](docs/panel.png)

## Try it

You need [Node.js](https://nodejs.org) 22.12 or later. To see which repository a skill
comes from you also need [Git](https://git-scm.com) 2.31 or later.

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

In the panel you can search by name or summary and see the warnings. Open **Location** on
a skill to see where it is installed. Press **Refresh**,
or come back to the tab, to scan again.

Add `--json` to print the scan in the terminal instead.

Harnessia reads `~/.claude/skills`. If you set `CLAUDE_CONFIG_DIR`, it reads the
`skills` folder inside it instead. The `synced` subfolder is not listed yet.

## Where a skill comes from

| Origin                       | What it means                                                                                   |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| Repository                   | The skill is tracked by a git repository on your machine.                                       |
| Declared in .skill-lock.json | The tool that installed the skill wrote its origin in that file. Harnessia has not checked it.  |
| Unknown origin               | Neither of the above. Harnessia never guesses, even if the skill is inside a repository folder. |

The repository is named after its `origin` remote, or its only remote. Otherwise you see
the name of its folder.

## Which version you have

Harnessia shows the first one it finds, and always says which one it is:

1. **From metadata**: `metadata.version` in the `SKILL.md`.
2. **Last commit**: the last commit that changed the skill's folder. It says _modified_ if
   the folder has changes that are not committed.
3. **Content hash**: a fingerprint of the skill's files. The same files give the same hash
   on every system. Harnessia also uses it when a shallow clone does not have enough
   history to know the last commit.

If the skill uses Git LFS, _modified_ can appear without real changes.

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
      ],
      "origin": {
        "kind": "repository",
        "name": "you/my-skills",
        "path": "/home/you/code/my-skills",
        "url": "https://github.com/you/my-skills.git"
      },
      "version": {
        "value": "89eaee4d0f2f4dbb9a1c0e6f3b7a5d2c8e9f1a34",
        "source": "commit",
        "date": "2026-12-25T10:00:00+01:00",
        "modified": false
      }
    }
  ],
  "warnings": []
}
```

The summary is the skill's `description`, or the first paragraph of its `SKILL.md`
when there is none. A skill linked more than once appears once, with every
installation. `origin.kind` is `repository`, `declared` or `unknown`, and `version.source`
is `metadata`, `commit` or `hash`. There is no `version` when the files cannot be read.

Problems never stop the scan. They are listed under `warnings`:

| Kind                 | What it means                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------ |
| `broken-link`        | A link points to something that no longer exists.                                          |
| `circular-link`      | A link ends up pointing to itself.                                                         |
| `missing-skill-file` | A folder in your skills has no `SKILL.md`.                                                 |
| `invalid-yaml`       | The frontmatter of a `SKILL.md` cannot be read. The skill is listed under its folder name. |
| `unreadable`         | Harnessia is not allowed to read it, or `SKILL.md` links to a file with another name.      |
| `duplicate-name`     | Two different skills share a name.                                                         |
| `git-missing`        | Some skills are in a repository, but Git is not installed, is too old or does not work.    |
| `git-failed`         | Git could not read a repository, or took more than 10 seconds.                             |

## What Harnessia never does

- It never writes to your skills, repositories or agent settings.
- It never runs anything found in a skill, nor the hooks, filters or other commands that a
  repository sets up.
- It never shows passwords or tokens kept in the address of a remote.
- It never uses the network beyond your own machine, and sends no telemetry. The panel
  only listens on `127.0.0.1`, refuses requests from other sites and needs the access key
  to show your skills.

## License

[MIT](LICENSE)
