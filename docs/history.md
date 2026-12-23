# History

This file is for a user or a maintainer who wants to know which release of the source each version of the port takes and what has run on the host on which version. It runs to at most 1,500 words.

## Re-syncs

The five plugins of the first release are each tagged at its first version of the port: `rules--v0.2.0`, `review--v0.1.0`, `gate--v0.1.0`, `loop--v0.1.0` and `audit--v0.1.0`. Since those tags, `main` holds these re-syncs to the source, each recorded in `docs/decisions.md` under the decision named.

1. To the source's releases of 2026-12-04 (decision 16). Its versions, `rules` 0.2.1 and `gate`, `loop` and `audit` 0.1.1, are not tagged, since no run was made on that text and the next re-sync replaced it (decision 17).
2. To the source's releases of 2026-12-05 (decision 17). It leaves `rules` at 0.2.2, `gate`, `loop` and `audit` at 0.1.2 and `review` at 0.1.1, tagged `rules--v0.2.2`, `gate--v0.1.2`, `loop--v0.1.2`, `audit--v0.1.2` and `review--v0.1.1`. Of them only `rules` 0.2.2 has run on the host, in acceptance items 6 and 8 as the runner of `tests/host/` ran them on 2026-12-05 (decision 18). No session has run `gate`, `loop` and `audit` 0.1.2 or `review` 0.1.1.
3. To the source's releases of 2026-12-06 (decision 19). It leaves `loop` and `audit` at 0.1.3, tagged `loop--v0.1.3` and `audit--v0.1.3`, which no session has run.
4. To the source's releases of 2026-12-07 (decision 22). It leaves `rules` at 0.2.3 and `loop` at 0.1.4, tagged `rules--v0.2.3` and `loop--v0.1.4`, which no session has run.
5. To the source's `loop` 0.1.44 (decision 23). It leaves `loop` at 0.1.5, tagged `loop--v0.1.5`, which no session has run.
6. To the source's `loop` 0.1.45 (decision 24). It leaves `loop` at 0.1.6, tagged `loop--v0.1.6`, which no session has run.
7. To the source's `rules` 0.1.68 and `loop` 0.1.46 (decision 25). It leaves `rules` at 0.2.4 and `loop` at 0.1.7, tagged `rules--v0.2.4` and `loop--v0.1.7`, which no session has run.
8. To the source's `rules` 0.1.69, `loop` 0.1.47, `gate` 0.1.30, `audit` 0.1.40 and `review` 0.1.10 (decision 26). It leaves `rules` at 0.2.5, `loop` at 0.1.8, `gate` at 0.1.3, `audit` at 0.1.4 and `review` at 0.1.2, tagged `rules--v0.2.5`, `loop--v0.1.8`, `gate--v0.1.3`, `audit--v0.1.4` and `review--v0.1.2`, which no session has run.
9. To the source's `rules` 0.1.70 and `loop` 0.1.48 (decision 27). It leaves `rules` at 0.2.6 and `loop` at 0.1.9, tagged `rules--v0.2.6` and `loop--v0.1.9`, which no session has run.
10. To the source's `rules` 0.1.71 and `loop` 0.1.49 (decision 28). It leaves `rules` at 0.2.7 and `loop` at 0.1.10, tagged `rules--v0.2.7` and `loop--v0.1.10`, which no session has run.
11. To the source's `rules` 0.1.72 (decision 29). It leaves `rules` at 0.2.8, tagged `rules--v0.2.8`, which no session has run.
12. To the source's `rules` 0.1.73 (decision 30). It leaves `rules` at 0.2.9, tagged `rules--v0.2.9`, which no session has run.
13. To the source's `rules` 0.1.74 (decision 31). It leaves `rules` at 0.2.10, tagged `rules--v0.2.10`, which no session has run.
14. To the source's plain-sentence rewrite, each of its plugins at 0.2.0 (decision 32). It leaves `rules` at 0.3.0 and the other five at 0.2.0, tagged `rules--v0.3.0` and, for each of the five, `<plugin>--v0.2.0`. The runner ran items 6, 8 and 12 at this re-sync, each verdict not shown (decision 32). `docs/acceptance.md` holds no record of those runs, so the READMEs count them as not run. The rewrite is partial: decision 33 gives the counts.
15. To the source's `rules` 0.2.1 (decision 33). It leaves `rules` at 0.3.1 and `loop` at 0.2.1, tagged `rules--v0.3.1` and `loop--v0.2.1`, which no session has run. A version names what its tag holds, so a build pins the tag.
16. To the source's `rules` 0.2.2 and `loop` 0.2.1 (decision 34). It leaves `rules` at 0.3.2 and `loop` at 0.2.2, tagged `rules--v0.3.2` and `loop--v0.2.2`. No session has run that `rules`. A plan-only session ran that `loop` to its credentials question (decision 35), in no run `docs/acceptance.md` holds.
17. To the source's `loop` 0.2.2 and `rules` 0.2.3 (decision 35). It leaves `rules` at 0.3.3 and `loop` at 0.2.3, tagged `rules--v0.3.3` and `loop--v0.2.3`. No session has run that `rules`. One session ran that `loop` through a full build (decision 36), in no run `docs/acceptance.md` holds.
18. To the source's `loop` 0.2.3 (decision 36). It leaves `loop` at 0.2.4, tagged `loop--v0.2.4`. One session ran that `loop` through a full build with a caller (decision 37), in no run `docs/acceptance.md` holds.
19. To the source's `loop` 0.2.4 (decision 37). It leaves `loop` at 0.2.5, tagged `loop--v0.2.5`, which no session has run.
20. To the source's `rules` 0.3.0 (decision 38). It leaves `rules` at 0.4.0, tagged `rules--v0.4.0`, which no session has run.
21. To the source's `rules` 0.3.1 (decision 39). It leaves `rules` at 0.4.1, tagged `rules--v0.4.1`, which no session has run.
22. To the source's `loop` 0.3.1 (decision 40), without its run sizes and consult. It leaves `loop` at 0.2.6, tagged `loop--v0.2.6`, which no session has run.
23. To the source's `rules` 0.3.2, `loop` 0.3.2 and `audit` 0.2.2 (decision 41), without the effort setting of its `audit` 0.2.1. It leaves `rules` at 0.4.2, `loop` at 0.2.7 and `audit` at 0.2.1, tagged `rules--v0.4.2`, `loop--v0.2.7` and `audit--v0.2.1`, which no session has run.
A sixth plugin, `reimagine` 0.1.1, the port of the source's typed command over the loop, the gate and the audit (decision 20), is in the catalog at the source's `reimagine` 0.1.1, to which decision 21 re-synced it, tagged `reimagine--v0.1.1`.

## Runs on the host

What follows was run by hand on the versions of the first tags. All five plugins have run on the host, each in the Agents window alone.

- `rules`, in the Agents window: its block, its notice at session start and its skill `/rules` ran on an install from the catalog on GitHub, and its outbound check on an install from its folder.
- `review`, installed from the catalog on GitHub in the Agents window: it ran one first review to its drafts. In Copilot CLI, `review` was installed from the catalog, on GitHub and in a local folder.
- `gate`, installed from its folder: it took two branches to `pass`, each with one fix, and resumed one record.
- `loop`, installed from the catalog with `gate`: it ran 15 sessions on a throwaway GitHub repository, plan-only, prepared and published, with two pull requests opened, CI watched, tickets commented and a branch continued. `gate` took a manifest and a pull request of those runs to `pass` (`docs/acceptance.md`, item 10).
- `audit`, installed from the catalog: it ran five audits on pull requests of a throwaway GitHub repository, four of which ended `reported`, resumed one and acted on one item of it with a local commit.

No session has run the skills `document`, `draft` and `handoff-prompt` of `rules`, or a follow-up or the posting step of `review`, and no session of Copilot CLI has run any of them.

The runner ran acceptance item 12 of `reimagine` three times on 2026-12-06, over toy stages. At 0.1.0 no case passed in the first run and two of four in the second, and at 0.1.1 all four passed (`docs/acceptance.md`, item 12). No session has run it over the real stages.
