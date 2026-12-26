# Harnessia

See which AI harness is set up on your machine.

**Work in progress.** Today Harnessia shows your repositories and your Claude Code skills
in a local web panel or as JSON. It tells you which repositories need your attention and
whether they have updates, and the origin and version of each skill: personal, from your
projects, from plugins and synced from claude.ai. It is not published on npm yet.

![The Harnessia panel: three of seven sample repositories need attention, and one is open next to the list](docs/repositories.png)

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

The panel opens on your repositories. In every view, **Search folders** says where
Harnessia looks for projects and **Warnings** what it could not read. Press **Refresh**,
or come back to the tab, to scan again.

Add `--json` to print the scan in the terminal instead, `--report` to
[write a report](#a-report-to-share), or `--diff` to
[compare two commits](#what-changes-between-two-commits).

## Repositories and updates

You see every Git repository in your search folders, and those that hold one of your
skills, with the latest commit first. Select one to see its branch, last commit, remote,
uncommitted changes and the skills it has, also the ones you have not installed.

A repository **needs attention** when it has uncommitted changes or when its last check
found updates, could not reach the remote or failed. **Needs attention** leaves only those
in the list. Select one to see each reason, what you can do about it and the files that
changed: the first 100, with a new folder as a single change.

**What each agent loads here** says which skills each agent has when it works in that
repository: yours, those of the project, of your plugins and synced ones. There is a column
for each agent that is set up on your machine or has skills in the project. Two skills with
the same name and different content have a row each, and say so.

For Claude Code it says which are off, and which file decides it: `.claude/settings.local.json`, `.claude/settings.json` or
your own `settings.json`, in that order. A skill in a subfolder says which one. Settings that
an organization manages are not taken into account. Harnessia does not read the settings of
the other agents, so it only says that a skill is installed. The other list has the skills that the
repository contains, even if no agent loads them.

![What a sample repository has: a project skill and a plugin with their buttons, and the chart of tokens against uses](docs/harness.png)

**What skills cost** estimates the tokens that the name and description of your skills add to
every session of Claude Code in that repository. A skill that is off, or that only you can
call, adds nothing. The chart puts them against how many times each one was used, and marks
the ones that you have never used and that cost at least the average. Open **Cost of each
skill** to sort them. Claude Code may show Claude fewer descriptions if you have many skills.

The uses come from `~/.claude.json` (or `$CLAUDE_CONFIG_DIR/.claude.json`), where Claude Code
counts them for all your projects together. That file also has private data: Harnessia only
takes `skillUsage` from it. Skills that share a name share their uses. There is no such data
for the other agents.

**Instructions** are the files that agents read at the start of a session, such as `CLAUDE.md`
and `AGENTS.md`, with the agents that read each one and its size. They are those of your user
and of the root of the repository, not those of its subfolders nor the files they import.

**MCP servers** and **Hooks** are those that Claude Code finds in the project and in the
plugins that are on there. You see the name and connection of each server, and how many hooks
each file declares for an event. Your personal and local servers are not included: run
`claude mcp list` to see them. Harnessia never starts a server or a hook, and never shows
their commands, addresses, headers or variables, which may hold secrets.

**Last commit** places each repository by how long ago it was committed to. Select one of
its four periods to see only the repositories in it, or a dot to open its repository. The
same chart shows when the skills of a repository changed.

The small chart of each row has its commits per week in the last year, on the current
branch. Each repository has its own scale, so compare the totals, or sort by **Most
active**. Select a repository to see its weeks one by one. A shallow clone does not have
its whole history, so its commits are not counted.

**Check** asks the remote for the last commit of your branch (`git ls-remote`), and
**Check all** does it for every repository, four at a time. Nothing is downloaded and your
repository is not touched.

| Result             | What it means                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Up to date         | Your branch already has the last commit of the remote, even if you have commits to push.                                             |
| Updates available  | The remote has a commit that your branch does not have.                                                                              |
| Not reachable      | Git could not connect or the credentials were not enough, or it took more than 20 seconds.                                           |
| Cannot be compared | There is no remote, no branch checked out or no commit, the remote does not have the branch, or its address is not `https` or `ssh`. |

### What uses the network

**Check**, **Check all**, [updating a plugin](#a-plugin-in-several-versions),
[starting a project](#starting-a-project-from-another) and [bringing it up to
date](#bringing-a-project-up-to-date). To check, Git uses the credentials you already have and never asks
for one: if they are not enough, the repository is not reachable. Git runs outside your
repository, so only your own Git settings count. Settings that a repository keeps for its
own connections, such as `core.sshCommand` or a credential helper, are ignored. So are the
settings you apply by folder with `includeIf`: if `git pull` works in a repository and
**Check** does not, this may be why. `GIT_SSH`, `GIT_SSH_COMMAND` and `GIT_SSL_CAINFO` are
honoured. If you use
an `ssh` program other than OpenSSH, it may not work.

## Turning a skill or a plugin on or off

In **What each agent loads here**, each personal or project skill of Claude Code has a
button to turn it off, or on again, in that repository. Your other projects do not change.

Before writing, Harnessia shows you the file, what it says now and what it will say. It
only changes the entry of that skill in `skillOverrides`, in the
`.claude/settings.local.json` of the repository, and you can undo it. The settings know
skills by name, so skills with the same name change together. If git does not ignore the
file, Harnessia gives you the line for `.gitignore`.

It does not write if the file is damaged, if it changed since you reviewed it, or if it is a
link that leads out of the repository. The skills of a plugin cannot be turned off one by
one, and those synced from claude.ai are managed there.

**Plugins** turns a whole plugin on or off in the repository, with its skills, hooks and MCP
servers. Harnessia shows you the command of Claude Code, `claude plugin disable` or
`enable` with `--scope local`, and runs it only when you confirm it. Then it looks again and
tells you whether the plugin really changed.

## Starting a project from another

A repository without an `apm.yml` offers **Start from another repository**. Choose the
repository to take from, what to take and for which agents. [APM](https://github.com/microsoft/apm)
1.0 or later installs it, so you need it: Harnessia does not install it for you.

| You can take | With this version                                                                                                                              |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Skills       | The commit you have, if it is committed and pushed. If an installer such as `npx skills` did not write the commit down, the last one there is. |
| Plugins      | The commit that Claude Code installed.                                                                                                         |
| MCP servers  | Those of `.mcp.json`. The values of variables and headers are never copied: you see which ones to set.                                         |

What cannot be taken says why, for example a skill that is not pushed or a server whose
command or address may have a secret. This last check is a guess: review the commands.

**Download and review** uses the network. APM runs in a temporary folder, outside of your
repository, and Harnessia shows you the exact commands and the files they leave. **Install**
runs those commands in your repository. Nothing that is there is replaced, Harnessia never
uses `--force`, and it does not approve for you what APM blocks or skips: open **What APM
says** to see it. Nothing is committed either. If something fails, you see what was written
and you can try again.

## The base of your team

In **Team** you choose the repository with the harness that your team has agreed on. It is
one that you have cloned, with a remote and an `apm.yml`. Harnessia remembers it in
[its own configuration](#search-folders) and changes no repository.

To prepare one, run `apm init` in a new repository, add what you want to share and push it:

- Your own skills, in `skills/<name>/SKILL.md`. If there are none there, those in
  `.apm/skills/` count.
- Skills, plugins and other packages of other repositories, in `dependencies.apm`. Commit the
  `apm.lock.yaml` too: it fixes their versions and says what each one is.
- MCP servers, in `dependencies.mcp`. Never write a secret in them: use `${VARIABLE}`.

Harnessia shows what the base offers and its commit, without using the network. It warns you
if it has something that is not pushed, or if **Check** finds something new: then it may not
be the version that your team has. When you
[start a project](#starting-a-project-from-another), the base is the first in the list.

### Who follows the base

Below, each of your repositories is compared with each part of the base. It reads what APM
wrote in `apm.lock.yaml`, without using the network or running APM.

![The map of a sample team: one of three repositories follows the base, and the others have parts that are missing, out of date or changed by hand](docs/team.png)

| State           | What it means                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------- |
| Up to date      | It is there as the base has it now, and its files are as APM left them.                             |
| Missing         | The project does not have it.                                                                       |
| Out of date     | The base has changed it since the project installed it. You see both commits.                       |
| Changed by hand | Some of its files are different or gone. You see which ones.                                        |
| Not known       | It cannot be compared, for example because its commit is not in your copy of the base. You see why. |

A repository without an `apm.lock.yaml` cannot be compared: skills that were copied by hand
do not count. **Leave out** takes from the map a repository that does not have to follow the
base. What a project has besides the base is counted, but it is not a problem. Files that only
differ in their line endings are the same, as for APM. In MCP servers, the variables and
headers are not compared, and only those of Claude Code are looked for in the project.

`harnessia --json` has all of this in `base`.

### Bringing a project up to date

**Bring up to date** is in each repository that lacks something of the base or has it out of
date. You choose what to change, and it goes as when you [start a
project](#starting-a-project-from-another): with your confirmation, APM downloads it to a
temporary folder, and you see the commands and the files that would be new, change or go away.
Nothing is written until you select **Install**.

- It takes the commit of the base that you have, not a newer one. If a project has the whole
  base installed, everything changes at once.
- What you have changed by hand is not corrected: take the change to the base if it is good
  for everybody, or restore the files with Git. What a project has besides the base stays.
- It stops if a file that would change has changes that are not committed, as Git could not give
  them back. If the project or the base changes after the review, you have to review it again.
- APM does not replace an MCP server that is already in the `apm.yml` of the project. Change it
  there.
- Harnessia never commits. At the end you see what has changed, for you to review and commit.

### Sharing the map

**Export** downloads the map in a file, to show it to somebody without Harnessia. It has every
repository of the map, also when you only see those that differ. First you see what is in it:
the names of your repositories are, but not their folders, your user or any address.

- **HTML** is a page that needs nothing else. It runs nothing and does not use the network. You
  can print it.
- **JSON** is for other tools:

```json
{
  "version": 1,
  "scannedAt": "2026-12-26T10:00:00.000Z",
  "base": {
    "name": "acme/harness",
    "commit": { "id": "3f1c…", "date": "2026-12-20T09:30:00+01:00" }
  },
  "summary": { "repositories": 1, "following": 0, "excluded": 2 },
  "repositories": [
    {
      "name": "acme/shop",
      "followsBase": false,
      "parts": [
        { "kind": "skill", "name": "review" },
        {
          "kind": "skill",
          "name": "release",
          "outdated": { "installed": "a1b2…", "expected": "3f1c…" },
          "modified": [".claude/skills/release/SKILL.md"]
        },
        { "kind": "server", "name": "docs", "isMissing": true }
      ],
      "extras": 1
    }
  ]
}
```

A part with only its `kind` and `name` is up to date. `unknown` says why it is not known, `problem`
why a repository cannot be compared, and `base.unpublished` why the team may not have that commit.

## Skills

Open **Skills** to see how many of your skills come from your repositories, and which
scope each origin ends up in. Select an origin, a scope or the band between them to see
only those skills, and select it again to go back. You can also choose an agent, or search
by name or summary. Open **Location** on a skill to see where it is installed.

![The skills view: bands from the origin of six sample skills to their scope, and a card for each skill](docs/panel.png)

### Read a skill

Select the name of a skill to see its `SKILL.md`, with its frontmatter, origin, version
and every place it is installed. Each skill has its own address, and going back keeps
your search, filters and position.

![The detail of a sample skill, with its origin, paths, metadata and document](docs/detail.png)

A skill is content you may not have written, so Harnessia only shows it:

- HTML and comments appear as text. Nothing in the document runs.
- Images are never loaded. You see their description instead.
- Only `http` and `https` links work, and they open in another tab. Other links, such as
  relative ones, appear as plain text.

## A report to share

`harnessia --report` writes `harnessia-report-<date>.html` in the folder you run it from, and
does not open the panel. It has:

- The skills that Claude Code loads and that you have never used, with the tokens each one adds
  to every session. A skill you have just installed is there too, so look before you remove it.
- What the skills of each repository cost in every session, which is
  [an estimate](#repositories-and-updates).
- The skills and plugins that you have more than once.
- What is not known, such as the uses of agents that do not record them.

It is one page that needs nothing else, runs nothing and does not use the network. **It has the
names of your repositories and skills**, but not their folders, your user or any address.
Harnessia never replaces a file: if you have a report of today, move it first. If you run it
inside a repository, take care not to commit it.

## What changes between two commits

In a repository, `harnessia --diff main` says what is different for agents between `main` and
your last commit. Give both with `--diff <commit>..<commit>`. It has:

- The skills of the repository that are added, changed or removed, in the folder of any agent
  that Harnessia knows, and the tokens that this adds to every session of Claude Code. A skill
  in a subfolder counts too, although it is only loaded there.
- The instructions of its root, with the difference in size.
- The MCP servers of `.mcp.json`, and the hooks, plugins and permissions of
  `.claude/settings.json`. You see which ones are different, but never their commands, addresses
  or variables.

`claude -p`, which is how Claude Code runs in CI,
[starts the hooks and MCP servers of a repository without asking](https://code.claude.com/docs/en/headless),
so Harnessia warns you when there is a new one or it is different.

It is written in Markdown, or in JSON if you add `--json`. Only what is committed counts, and
nothing of your own settings does: everybody gets the same. It uses no network and changes
nothing in the repository. In a shallow clone a commit may be missing: Harnessia says which one.

## Which skills it finds

| Scope    | Where they are                                                                                            |
| -------- | --------------------------------------------------------------------------------------------------------- |
| Personal | `~/.claude/skills`                                                                                        |
| Project  | `.claude/skills` of every project inside your search folders                                              |
| Plugin   | Plugins installed in Claude Code, for you or for one project. Old versions and marketplaces are left out. |
| Synced   | Skills and plugins that Claude Code downloads from claude.ai                                              |

If you set `CLAUDE_CONFIG_DIR`, Harnessia uses that folder instead of `~/.claude`.

That is for Claude Code. Harnessia also finds the skills of these agents, in the folders
that their documentation gives:

| Agent          | Personal                                                             | Project                                                                  |
| -------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Codex          | `~/.agents/skills`                                                   | `.agents/skills`                                                         |
| GitHub Copilot | `~/.copilot/skills` (or `$COPILOT_HOME/skills`), `~/.agents/skills`  | `.github/skills`, `.agents/skills`, `.claude/skills`                     |
| Gemini CLI     | `~/.gemini/skills`, `~/.agents/skills`                               | `.gemini/skills`, `.agents/skills`                                       |
| Cursor         | `~/.agents/skills` and those in `~/.cursor`, `~/.claude`, `~/.codex` | `.agents/skills`, `.cursor/skills`, `.claude/skills` and `.codex/skills` |

Personal skills only count if the agent has its own folder, such as `~/.codex` (or
`$CODEX_HOME`). Skills that
come with an agent or with its plugins and extensions are left out.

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

### A plugin in several versions

Claude Code can have the same plugin installed for you and, in another version, for one
project. Its skills are then in both versions. Harnessia gives a single warning that says
which version is where.

![The window that updates a sample plugin: the commands to run and the folder of each one](docs/update.png)

**Update all copies** takes each copy to the last version. First you see the exact
commands, and nothing runs until you confirm them. They are commands of Claude Code
(`claude plugin marketplace update` and `claude plugin update`), so they use the network
and change your Claude Code plugins. Restart Claude Code afterwards. If one fails, the
others still run, and you can try again.

You need `claude` in your `PATH`; on Windows, only `claude.exe` works. If it is not there,
you can copy the commands. If the marketplace asks you to approve a command of its own,
Harnessia never does it for you: update the plugin in your terminal.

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
  "folders": [{ "path": "/home/you/code" }],
  "repositories": [
    {
      "id": "8c1d4e2f9a7b3c05",
      "name": "you/my-skills",
      "path": "/home/you/code/my-skills",
      "url": "https://github.com/you/my-skills.git",
      "state": {
        "branch": "main",
        "commit": {
          "id": "89eaee4d0f2f4dbb9a1c0e6f3b7a5d2c8e9f1a34",
          "date": "2026-12-25T10:00:00+01:00",
          "subject": "Group the commits by type"
        },
        "modified": false
      },
      "skills": ["3f2a9c1b7d8e4f60"],
      "loaded": [
        {
          "skill": "3f2a9c1b7d8e4f60",
          "agent": "claude-code",
          "scope": "personal",
          "state": "on",
          "tokens": 20
        }
      ],
      "harness": {
        "instructions": [
          {
            "path": "/home/you/code/my-skills/AGENTS.md",
            "size": 900,
            "agents": ["claude-code", "codex", "copilot", "cursor"]
          }
        ],
        "servers": [
          {
            "name": "database",
            "type": "stdio",
            "file": "/home/you/code/my-skills/.mcp.json"
          }
        ],
        "hooks": [
          {
            "event": "Stop",
            "count": 1,
            "file": "/home/you/code/my-skills/.claude/settings.json"
          }
        ]
      }
    }
  ],
  "availableSkills": []
}
```

The summary is the skill's `description`, or the first paragraph of its `SKILL.md`
when there is none. `id` names the skill in the panel and only changes if its real path
does. A skill linked more than once appears once, with every
installation. `origin.kind` is `repository`, `declared` or `unknown`, and `version.source`
is `metadata`, `plugin`, `commit` or `hash`. An installation from a project has `project`,
and one from a plugin has `plugin`. There is no `version` when the files cannot be read.

`availableSkills` are the skills that a repository has and you have not installed, with no
`installations`. A repository has no `state` when Git cannot read it, and no
`state.modified` when Git could not look at its changes in time. With uncommitted changes,
`state.changes` has their `total` and the first 100 `files`, each with its `path` and a
`status`: `modified`, `new`, `deleted` or `conflicted`. `state.activity` is a
list of 52 numbers: the commits of the current branch in each of the last 52 weeks, oldest
first. It is missing when there are no commits, in a shallow clone, or when Git could not
count them. `--json` never uses the network.

`agents` has the agents that Harnessia knows, and `isConfigured` says if they are set up on
your machine. `content` is a hash of the files of a skill, when another one has its name.

`loaded` has the skills that an agent loads in a repository, once for each installation, with
the `plugin` or `folder` they belong to. `state` is `on`, `name-only` (without its
description), `user-invocable-only` (only when you call it) or `off`, and `decidedBy` is the
settings file that says so. There is no `state` when that file cannot be read, nor for
agents other than Claude Code.

`tokens` is an estimate, at 2.7 characters for each token, which is what
`claude plugin details` gives. In a skill, `listed` is with its description and `name` without
it; in `loaded`, it is what it adds in its state. `usage` has the `count` and the `lastUsed`
date of a skill, and `hasUsage` says which agents have that data.

`size` is in bytes. A server or hook of a plugin has the name of the `plugin`, and a server
has no `type` when Claude Code would not accept its connection.

Problems never stop the scan. They are listed under `warnings`:

| Kind                 | What it means                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `broken-link`        | A link points to something that no longer exists.                                                                            |
| `circular-link`      | A link ends up pointing to itself.                                                                                           |
| `missing-skill-file` | A folder in your skills has no `SKILL.md`.                                                                                   |
| `invalid-yaml`       | The frontmatter of a `SKILL.md` cannot be read. The skill is listed under its folder name.                                   |
| `unreadable`         | It is not valid or Harnessia is not allowed to read it, or `SKILL.md` links to a file with another name.                     |
| `search-folder`      | A folder of your list no longer exists or is outside your home folder.                                                       |
| `invalid-config`     | The configuration of Harnessia is damaged. It uses the usual folders and leaves the file as it is until you change the list. |
| `duplicate-name`     | Two different skills share a name.                                                                                           |
| `plugin-versions`    | A plugin is installed in several versions, so some of its skills are too. `plugin` has its `copies` and those `skills`.      |
| `git-missing`        | Some skills are in a repository, but Git is not installed, is too old or does not work.                                      |
| `git-failed`         | Git could not read a repository, or took more than 10 seconds.                                                               |

## What Harnessia never does

- It never writes to your skills, repositories or agent settings, with three exceptions, each
  only when you confirm it: APM
  [starts a repository](#starting-a-project-from-another) or [brings it up to
date](#bringing-a-project-up-to-date), it updates a plugin or
  turns it on or off [through Claude Code itself](#a-plugin-in-several-versions), and it
  [turns a skill on or off](#turning-a-skill-or-a-plugin-on-or-off) in your own settings of
  one repository. The only other files it writes are its own configuration and the
  [report](#a-report-to-share) you ask for.
- It never runs anything found in a skill, nor the hooks, MCP servers, filters or other
  commands that a repository or a plugin sets up. It never shows those commands either.
- It never shows passwords or tokens kept in the address of a remote.
- It never uses the network beyond your own machine unless you press **Check** or
  **Download and review**, or confirm an update or an installation, and sends
  no telemetry. The panel only listens on `127.0.0.1`, refuses requests from other sites and needs the access key
  to show your skills.

## License

[MIT](LICENSE)
