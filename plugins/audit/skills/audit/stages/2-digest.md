# Stage 2: digest

Stage 2 applies when `audit-brief.md` classes a source of truth as a document corpus. It starts as soon as stage 1 completes, together with stages 3 and 4.

- Inputs: `audit-brief.md`, `common.md`, `claims.md`, `groups.md`, every `diffs/<bundle>.stat`, and each corpus at its pinned sha.
- Outputs: one `guidelines/chunk-N.md` and one `guidelines/digest-N.md` per chunk, and `baseline/2-check.md`.
- Agents: one `audit:digester` per chunk.

A digest is a pointer for the auditors. They cite the original document at its sha, never the digest.

## Steps

1. **Applicability.** When the brief lists no document corpus, write the stage 2 entry
   with status `not_applicable`, no outputs and no agents. Stop.
2. **Entry.** Write the stage 2 entry as `running` (SKILL.md, State files). Its inputs are the `git -C "<run dir>" hash-object --no-filters "<run dir>/<file>"` hashes of
   `audit-brief.md`, `common.md`, `claims.md`, `groups.md` and each `diffs/<bundle>.stat`.
   They also include the pinned sha of each corpus and `plugin_version`.
3. **Chunk each corpus.** Every count and boundary below comes from a file on disk through
   `forms.sh count` and `forms.sh window`, never from model output. For each corpus `<source>`:
   1. List the tracked files with sizes into a file,
      `sh "<scripts>/forms.sh" run file "<run dir>/tmp/<source slug>.files" git -C "<repo>" ls-tree -r -l --full-tree <sha>`.
      List the text files into another,
      `sh "<scripts>/forms.sh" run file "<run dir>/tmp/<source slug>.text" git -C "<repo>" grep -I -l -e "^" <sha>`.
      Each path comes back as `<sha>:<path>`. Read both lists from those files with the file tool,
      a range of lines at a time where a list is long, since a tool result cannot hold a large
      output. Remove both lists, `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/<source slug>.files"`
      and `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/<source slug>.text"`, on every
      exit from this step, a stop or a failure part way included. A file of the tree with a size
      above 0 that the second list lacks is binary. Skip it and list it. Symlinks, submodules and LFS pointers are listed as the brief
      records them and never chunked.
   2. Walk the text files in path order, directory by directory. A chunk takes whole
      directories while it stays at or under 450,000 bytes. Split a directory that alone is
      larger by files in path order.
   3. A text file over 450,000 bytes becomes byte ranges, each its own chunk and never mixed
      with other files. A range is the chunk entry `<path> bytes <start>-<end>`, 0-based with
      `end` exclusive. From `start` 0, when 450,000 bytes or fewer remain, `end` is the file
      size. Otherwise `end` is `start` plus the output of
      `sh "<scripts>/forms.sh" window <start+1> 450001 "<file>"`, which cuts at the last LF
      in the window so no line is split. When that is 0 as a number, one line is longer than
      the window: cut at `start` plus 450,000 and mark the range `line split`. The next range
      starts at `end`.
   4. `<file>` is the file measured. Measure an exported tree in place at
      `<run dir>/trees/<name>/<path>`. Write a directly read tree once to a file,
      `sh "<scripts>/forms.sh" run file "<run dir>/tmp/<source slug>/<path>" git -C "<repo>" show "<sha>:<path>"`, and measure that
      copy. Remove each copy, `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/<source slug>/<path>"`,
      once every chunk file for its ranges is written. Remove the folder,
      `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/<source slug>"`, on every exit from this step, a stop or a
      failure part way included. A file whose path holds one of `{ } * ? [ ] " ' $` or a
      backtick is never named in a script argument. It is not chunked, and the corpus's first
      chunk lists it as `not read: path holds a character the audit cannot pass`.
   5. Make `guidelines/` in the run directory with
      `sh "<scripts>/forms.sh" mkdirs "<run dir>/guidelines"`. Number the chunks from 1 across all
      corpora in source order. For chunk `N`, write
      `guidelines/chunk-N.md`. It holds the source name, its sha, its read path and mode from
      the brief, the file list with sizes and the chunk's total bytes. In the corpus's first
      chunk only, it also lists the corpus's skipped binary files. A byte-range chunk lists its one
      entry `<path> bytes <start>-<end>`. It adds the range's first line number
      (`sh "<scripts>/forms.sh" count lines "<file>" 1 <start>`, plus 1), its line count
      (`sh "<scripts>/forms.sh" count lines "<file>" <start+1> <end-start>`, plus 1 when the range's
      last byte is not an LF) and the file's total size.
   6. The chunk's scope id is `digest-N`. Keep, for the entry, each file split by range
      with its ranges and their chunk numbers.
4. **Launch.** Queue one `audit:digester` per chunk (SKILL.md, Queue and Agent launch rules).
   Digests are the first jobs of the queue. A `_test` `hold` that names stage 2 holds them,
   as `fault-injection.md` says. The prompt names, by absolute path, `audit-brief.md`,
   `common.md`, `claims.md`, `groups.md`, every `diffs/<bundle>.stat`, the scope file
   `guidelines/chunk-N.md`, the output file `guidelines/digest-N.md`, the scripts folder `<scripts>` and the scratch folder
   `tmp/agents/digest-N/`. The agent definition holds the duties.
5. **On each completion.** Apply `_test` `fail` for role `digester` at scope `digest-N`
   or `any`. Read the output. On a failure, follow the ladder (SKILL.md, Roles).
   Record each agent in the entry. On success,
   run `git -C "<run dir>" hash-object --no-filters "<run dir>/guidelines/digest-<N>.md"` and record the hash in the
   entry's `output_hashes` map as `"guidelines/digest-N.md": "<hash>"`. The barrier of
   stage 4 compares these final digest hashes with each pass-one report's `consumed:` list.
6. **End.** When every chunk is complete or failed:
   1. Run the read-only check (SKILL.md, Read-only check) and write
      `baseline/2-check.md`.
   2. Write the stage 2 entry last. Set status `complete` when every chunk completed, else
      `failed` with a `failed_scopes` list naming each failed chunk and its files. List as outputs
      every `guidelines/chunk-N.md`, every completed `guidelines/digest-N.md`
      and `baseline/2-check.md`. Add `output_hashes` and `split_files`, one object per file
      split by range, `{ "source": "<source>", "path": "<path>", "bytes": <size>, "ranges":
      ["<start>-<end>", ...], "chunks": [<N>, ...] }`, or an empty list. The report lists
      every `split_files` entry in its Coverage.
   3. Print the stage boundary line (SKILL.md, Stage order and control flow). With
      `_test` `expire_budget_after_stage: 2`, the budget expires now.

A failed stage 2 counts as satisfied for the barrier, so the run goes on.
The chunks never digested are coverage loss and the run ends `partial`. Next, go to the barrier step of
`"<skill>/stages/4-pass-one.md"` for every scope whose pass-one
report is already complete.
