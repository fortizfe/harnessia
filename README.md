# Harnessia

See which AI harness is set up on your machine.

**Work in progress.** Today Harnessia shows your Claude Code skills in a local web panel
or as JSON, with the origin and version of each one: personal, from your projects, from
plugins and synced from claude.ai. You can open a skill and read it. Repositories are
coming next. It is not published on npm yet.

![The Harnessia panel listing six sample skills with their scope, origin and version](docs/panel.png)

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

In the panel you can search by name or summary, filter by scope and origin, and see the
warnings. Open **Location** on a skill to see where it is installed. Press **Refresh**, or
come back to the tab, to scan again.

Add `--json` to print the scan in the terminal instead.

## Read a skill

Select the name of a skill to see its `SKILL.md`, with its frontmatter, origin, version
and every place it is installed. Each skill has its own address, and going back keeps
your search, filters and position.

![The detail of a sample skill, with its origin, paths, metadata and document](docs/detail.png)

A skill is content you may not have written, so Harnessia only shows it:

- HTML and comments appear as text. Nothing in the document runs.
- Images are never loaded. You see their description instead.
- Only `http` and `https` links work, and they open in another tab. Other links, such as
  relative ones, appear as plain text.

## Which skills it finds

| Scope    | Where they are                                                                                            |
| -------- | --------------------------------------------------------------------------------------------------------- |
| Personal | `~/.claude/skills`                                                                                        |
| Project  | `.claude/skills` of every project inside your search folders                                              |
| Plugin   | Plugins installed in Claude Code, for you or for one project. Old versions and marketplaces are left out. |
| Synced   | Skills and plugins that Claude Code downloads from claude.ai                                              |

If you set `CLAUDE_CONFIG_DIR`, Harnessia uses that folder instead of `~/.claude`.

### Search folders

Harnessia looks for projects in the folder you run it from, and in the ones of this list
that exist in your home folder: `Repositories`, `Projects`, `Developer`, `dev`, `code`,
`src`, `git` and `workspace`. It goes through everything inside them, except links,
`node_modules`, `.git` and build folders.

To change the list, open **Search folders** in the panel. Folders must be inside your home
folder. From your first change on, Harnessia uses your list, which it keeps in
`~/.config/harnessia/config.json` (`%APPDATA%\harnessia\config.json` on Windows).

If you run it from your home folder, it goes through all of it except `Library` on macOS
and `AppData` on Windows. That takes longer, and macOS may ask for permission to read some
folders. If you refuse, Harnessia skips them.

## Where a skill comes from

| Origin             | What it means                                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository         | The skill is tracked by a git repository on your machine.                                                                                                                 |
| Declared in a file | The tool that installed the skill wrote its origin in that file, such as `.skill-lock.json`. For a plugin you see its name and marketplace. Harnessia has not checked it. |
| Unknown origin     | Neither of the above. Harnessia never guesses, even if the skill is inside a repository folder.                                                                           |

The repository is named after its `origin` remote, or its only remote. Otherwise you see
the name of its folder.

## Which version you have

Harnessia shows the first one it finds, and always says which one it is:

1. **From metadata**: `metadata.version` in the `SKILL.md`.
2. **From the plugin**: the version of the plugin that brings the skill.
3. **Last commit**: the last commit that changed the skill's folder. It says _modified_ if
   the folder has changes that are not committed.
4. **Content hash**: a fingerprint of the skill's files. The same files give the same hash
   on every system. Harnessia also uses it when a shallow clone does not have enough
   history to know the last commit.

If the skill uses Git LFS, _modified_ can appear without real changes.

## What `--json` returns

```json
{
  "skills": [
    {
      "id": "3f2a9c1b7d8e4f60",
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
  "warnings": [],
  "folders": [{ "path": "/home/you/code" }]
}
```

The summary is the skill's `description`, or the first paragraph of its `SKILL.md`
when there is none. `id` names the skill in the panel and only changes if its real path
does. A skill linked more than once appears once, with every
installation. `origin.kind` is `repository`, `declared` or `unknown`, and `version.source`
is `metadata`, `plugin`, `commit` or `hash`. An installation from a project has `project`,
and one from a plugin has `plugin`. There is no `version` when the files cannot be read.

Problems never stop the scan. They are listed under `warnings`:

| Kind                 | What it means                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `broken-link`        | A link points to something that no longer exists.                                                                            |
| `circular-link`      | A link ends up pointing to itself.                                                                                           |
| `missing-skill-file` | A folder in your skills has no `SKILL.md`.                                                                                   |
| `invalid-yaml`       | The frontmatter of a `SKILL.md` cannot be read. The skill is listed under its folder name.                                   |
| `unreadable`         | Harnessia is not allowed to read it, or `SKILL.md` links to a file with another name.                                        |
| `search-folder`      | A folder of your list no longer exists or is outside your home folder.                                                       |
| `invalid-config`     | The configuration of Harnessia is damaged. It uses the usual folders and leaves the file as it is until you change the list. |
| `duplicate-name`     | Two different skills share a name.                                                                                           |
| `git-missing`        | Some skills are in a repository, but Git is not installed, is too old or does not work.                                      |
| `git-failed`         | Git could not read a repository, or took more than 10 seconds.                                                               |

## What Harnessia never does

- It never writes to your skills, repositories or agent settings. The only file it writes is
  its own list of search folders.
- It never runs anything found in a skill, nor the hooks, filters or other commands that a
  repository sets up.
- It never shows passwords or tokens kept in the address of a remote.
- It never uses the network beyond your own machine, and sends no telemetry. The panel
  only listens on `127.0.0.1`, refuses requests from other sites and needs the access key
  to show your skills.

## License

[MIT](LICENSE)
