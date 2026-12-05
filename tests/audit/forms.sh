#!/bin/sh
# forms.sh: tests for scripts/forms.sh.
#
# Usage: sh tests/audit/forms.sh
#
# Runs each subcommand against files, folders and a git repository in a temp directory and
# compares the stdout, the stderr and the exit code with literals, and each file the script
# writes with its bytes: run with each sink, the programs it takes and the git options it
# refuses; append, copy, move, remove, mkdir-new and mkdirs; count, sha256, stamp, window and
# slice, the last two on a file and on a blob whose path starts with a dot or holds a
# blank. Every subcommand is also called with a path that holds backslashes (read as
# slashes), and with a path that holds a space. The programs the suite does not own are
# stood in for by a stub on the PATH: gh, sha256sum, date and a git that reports its parent.
# Each exit code of the script's own is run: 120, 121 and the 1 of mkdir-new and sha256.
#
# Prints one line per mismatch and forms test: ok on success; exits 1 on any mismatch.
set -u

root=$(cd "$(dirname "$0")/../.." && pwd)
fs=$root/plugins/audit/scripts/forms.sh

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
chmod -R u+w "$tmp" 2> /dev/null

fails=0
fail() {
	echo "forms test: $*"
	fails=$((fails + 1))
}

# A repository and a configuration of its own, so nothing of the user's applies.
printf '[core]\n\tautocrlf = false\n\teol = lf\n' > "$tmp/gitconfig"
GIT_CONFIG_GLOBAL=$tmp/gitconfig
GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL GIT_CONFIG_NOSYSTEM
mkdir "$tmp/tmpdir" "$tmp/work"
TMPDIR=$tmp/tmpdir
export TMPDIR
cd "$tmp/work" || exit 1

# run <label> <expected exit> <expected stdout> <expected stderr> <args...>
run() {
	label=$1
	want_st=$2
	want_out=$3
	want_err=$4
	shift 4
	if out=$(sh "$fs" "$@" 2> "$tmp/err"); then st=0; else st=$?; fi
	err=$(cat "$tmp/err")
	[ "$st" = "$want_st" ] || fail "$label: expected exit $want_st, got $st"
	[ "$out" = "$want_out" ] || fail "$label: expected stdout '$want_out', got '$out'"
	[ "$err" = "$want_err" ] || fail "$label: expected stderr '$want_err', got '$err'"
}

# runp <label> <expected exit> <expected stdout> <expected stderr prefix> <args...>
runp() {
	label=$1
	want_st=$2
	want_out=$3
	want_pre=$4
	shift 4
	if out=$(sh "$fs" "$@" 2> "$tmp/err"); then st=0; else st=$?; fi
	err=$(cat "$tmp/err")
	[ "$st" = "$want_st" ] || fail "$label: expected exit $want_st, got $st"
	[ "$out" = "$want_out" ] || fail "$label: expected stdout '$want_out', got '$out'"
	case $err in
	"$want_pre"*) ;;
	*) fail "$label: expected stderr to start '$want_pre', got '$err'" ;;
	esac
}

# holds <label> <file> <expected content>: the file's bytes, with a final newline.
holds() {
	printf '%s\n' "$3" > "$tmp/want"
	cmp -s "$2" "$tmp/want" || fail "$1: $2 is not as expected"
}

# holdsb <label> <file> <printf format>: the file's bytes are exactly what the format prints.
holdsb() {
	printf "$3" > "$tmp/want"
	cmp -s "$2" "$tmp/want" || fail "$1: $2 is not as expected"
}

# gone <label> <path>: nothing is at the path.
gone() {
	{ [ ! -e "$2" ] && [ ! -L "$2" ]; } || fail "$1: $2 exists"
}

# only <label> <folder> <name>...: the folder holds exactly the names listed, in ls order.
only() {
	o_label=$1
	o_dir=$2
	shift 2
	o_want=$(printf '%s\n' "$@")
	o_got=$(ls "$o_dir")
	[ "$o_got" = "$o_want" ] || fail "$o_label: $o_dir holds '$o_got', expected '$o_want'"
}

# ---------------------------------------------------------------------------
# A repository: a file, a blob whose path starts with a dot, and one in a folder with a
# blank. Every file ends with a line feed.
repo=$tmp/re\ po
mkdir "$repo"
git -C "$repo" init -q
printf 'hello\n' > "$repo/a.txt"
printf '*.txt text\n*.md text\n' > "$repo/.gitattributes"
mkdir "$repo/a b"
printf 'one\ntwo\nthree\n' > "$repo/a b/c.txt"
git -C "$repo" add -A
git -C "$repo" -c core.autocrlf=false -c user.name=t -c user.email=t@example.test -c commit.gpgsign=false commit -q -m initial
sha=$(git -C "$repo" rev-parse HEAD)

# ---------------------------------------------------------------------------
# Calls with no subcommand, an unknown one, and each subcommand with the wrong arguments.
run "no subcommand" 120 "" "forms: usage: forms.sh run|append|copy|move|remove|mkdir-new|mkdirs|count|sha256|stamp|window|slice-len|slice"
run "unknown subcommand" 120 "" "forms: usage: unknown subcommand: foo" foo
run "run without a sink" 120 "" "forms: usage: run <sink> <program> [<argument>...]" run
run "append with one argument" 120 "" "forms: usage: append <src> <dest>" append x
run "copy with three arguments" 120 "" "forms: usage: copy <src> <dest>" copy a b c
run "move with no argument" 120 "" "forms: usage: move <src> <dest>" move
run "remove with one argument" 120 "" "forms: usage: remove <run dir> <path>" remove x
run "mkdir-new with two arguments" 120 "" "forms: usage: mkdir-new <dir>" mkdir-new a b
run "mkdirs with no argument" 120 "" "forms: usage: mkdirs <dir>" mkdirs
run "count with two arguments" 120 "" "forms: usage: count lines|records|bytes <file> [<s> <len>]" count lines
run "sha256 with two arguments" 120 "" "forms: usage: sha256 <file>" sha256 a b
run "stamp with an argument" 120 "" "forms: usage: stamp" stamp x
run "window with two arguments" 120 "" "forms: usage: window <s> <n> <file> | <repo> <sha> <path>" window 1 2
run "window with two sources" 120 "" "forms: usage: window: the source is <file> or <repo> <sha> <path>" window 1 2 x y
run "slice with three arguments" 120 "" "forms: usage: slice <s> <len> <line> <file> | <repo> <sha> <path>" slice 1 2 3
run "an empty path" 120 "" "forms: usage: an argument is empty" mkdirs ""

# ---------------------------------------------------------------------------
# run: the programs it takes and the sink print.
run "print git" 0 "hello" "" run print git -C "$repo" show HEAD:a.txt
run "print git with backslashes in the path" 0 "hello" "" run print git -C '..\re po' show HEAD:a.txt
run "print git, a git option after the subcommand word" 0 "initial" "" run print git -C "$repo" log -1 -c -s --pretty=format:%s
run "print a program that is not allowed" 120 "" "forms: usage: run: program not allowed: jq" run print jq .
run "print sh" 120 "" "forms: usage: run: program not allowed: sh" run print sh -c true
run "print a path" 120 "" "forms: usage: run: program not allowed: $fs" run print "$fs"
run "an unknown sink" 120 "" "forms: usage: run: unknown sink: tee" run tee git status
run "a sink with no program" 120 "" "forms: usage: run print: no program" run print
run "file with no path" 120 "" "forms: usage: run file <path> <program> [<argument>...]" run file
run "append with an empty path" 120 "" "forms: usage: an argument is empty" run append "" git status

# The git options that run a program, write a file or set configuration are refused.
run "git -c before the subcommand" 120 "" "forms: usage: run: git option refused before the subcommand: -c" run print git -c core.pager=x log
run "git -C then -c" 120 "" "forms: usage: run: git option refused before the subcommand: -c" run print git -C "$repo" -c core.pager=x log
run "git --output" 120 "" "forms: usage: run: git option refused: --output=o.txt" run print git -C "$repo" log --output=o.txt
run "git --output with its value apart" 120 "" "forms: usage: run: git option refused: --output" run print git -C "$repo" log --output o.txt
run "git -O" 120 "" "forms: usage: run: git option refused: -Omore" run print git -C "$repo" grep -Omore hello
run "git --open-files-in-pager" 120 "" "forms: usage: run: git option refused: --open-files-in-pager=x" run print git -C "$repo" grep --open-files-in-pager=x hello
run "git --upload-pack" 120 "" "forms: usage: run: git option refused: --upload-pack=x" run print git ls-remote --upload-pack=x origin
run "git --exec-path" 120 "" "forms: usage: run: git option refused: --exec-path=x" run print git --exec-path=x log
run "git --config-env with its value apart" 120 "" "forms: usage: run: git option refused: --config-env" run print git -C . --config-env core.x=HOME -c core.abbrev=12 log
run "git --config-env" 120 "" "forms: usage: run: git option refused: --config-env=core.pager=X" run print git --config-env=core.pager=X log
run "git an abbreviated long option" 120 "" "forms: usage: run: git option refused: --open-files-in=rm" run print git -C "$repo" grep --open-files-in=rm hi
run "git an abbreviated --output" 120 "" "forms: usage: run: git option refused: --out=o.txt" run print git -C "$repo" log --out=o.txt
run "git an abbreviated --upload-pack" 120 "" "forms: usage: run: git option refused: --upload=x" run print git ls-remote --upload=x origin
run "git short options that hold O after grep" 120 "" "forms: usage: run: git option refused: -iOrm" run print git -C "$repo" grep -iOrm hi
git -C "$repo" config alias.gg grep
run "git short options that hold O after an alias of grep" 120 "" "forms: usage: run: git option refused: -iOtrue" run print git -C "$repo" gg -iOtrue hello
run "git short options that hold O after log still run" 0 "" "" run print git -C "$repo" log -1 -SFOO --pretty=format:%s
run "git grep still runs" 0 "a.txt:1:hello" "" run print git -C "$repo" grep -n hello -- a.txt
# The options the text's own calls use are not refused: git may fail on them, never with 120.
for opt in -- --no-ext-diff --no-textconv --no-color --full-index --format=%s --oneline --verify --quiet --full-tree --name-only --numstat --is-inside-work-tree --show-toplevel --git-dir --abbrev-ref --porcelain --untracked-files=all --stdin; do
	if sh "$fs" run null git -C "$repo" rev-parse "$opt" > /dev/null 2>&1 < /dev/null; then st=0; else st=$?; fi
	[ "$st" != 120 ] || fail "git $opt is refused"
done
run "git --output with the sink file" 120 "" "forms: usage: run: git option refused: --output=o.txt" run file out/never.txt git -C "$repo" log --output=o.txt
gone "a refused git writes nothing" "$tmp/work/o.txt"
gone "a refused git makes no sink file" "$tmp/work/out/never.txt"

# The twelve copies by their bare names: each is found beside forms.sh and run as its own
# script, which prints its usage and exits 1 or 2, readonly 4, never the 120 or 127 of a
# missing one.
for name in collisions handoff ledger live memory readonly registry report revert-tests run-copies working-tree work-items; do
	if sh "$fs" run null "$name" > /dev/null 2>&1 < /dev/null; then st=0; else st=$?; fi
	case $name:$st in
	readonly:4) ;;
	readonly:*) fail "run null readonly: expected exit 4, got $st" ;;
	*:1 | *:2) ;;
	*) fail "run null $name: expected exit 1 or 2, got $st" ;;
	esac
done

# A copy through print: the same run directory spelled with slashes and with backslashes.
A=2026-10-24-0912-app-1
run "registry add" 0 "added $A" "" run print registry add data/runs.json "$A" runs/a /work/app 2026-10-24T09:12:00Z
run "registry add, backslashes" 0 "kept $A" "" run print registry add 'data\runs.json' "$A" 'runs\a' /work/app 2026-10-24T09:12:00Z
holds "registry add twice" data/runs.json '[
  {"run_id": "2026-10-24-0912-app-1", "path": "runs/a", "primary_repo": "/work/app", "created": "2026-10-24T09:12:00Z", "state": "running"}
]'
run "registry set" 0 "set $A reported" "" run print registry set data/runs.json "$A" reported
run "registry exit 3 is kept" 3 "" "registry: $A is in data/runs.json with another run directory" run print registry add data/runs.json "$A" elsewhere /work/app 2026-10-24T09:12:00Z
runp "registry exit 1 is kept" 1 "" "usage: registry.sh" run print registry
# The script's own path with backslashes, where the platform has a way to spell it so.
if command -v cygpath > /dev/null 2>&1; then
	win=$(cygpath -w "$fs")
	if out=$(sh "$win" run print registry set data/runs.json "$A" running 2> "$tmp/err"); then st=0; else st=$?; fi
	[ "$st" = 0 ] || fail "own path with backslashes: expected exit 0, got $st: $(cat "$tmp/err")"
	[ "$out" = "set $A running" ] || fail "own path with backslashes: expected stdout 'set $A running', got '$out'"
fi

# print replaces the script with the program: the program's parent is the caller of the
# script, and its exit code is the script's.
mkdir "$tmp/bin-git"
printf '#!/bin/sh\necho "$PPID"\nexit 7\n' > "$tmp/bin-git/git"
chmod +x "$tmp/bin-git/git"
path=$PATH
PATH=$tmp/bin-git:$PATH
out=$(sh -c 'echo $$; sh "$1" run print git x; echo "st=$?"; echo end' sh "$fs")
PATH=$path
want=$(printf '%s\n%s\nst=7\nend' "$(printf '%s\n' "$out" | sed -n 1p)" "$(printf '%s\n' "$out" | sed -n 1p)")
[ "$out" = "$want" ] || fail "print: the program is not run in place of the script: '$out'"

# gh by a stub, since it is not the suite's.
mkdir "$tmp/bin-gh"
printf '#!/bin/sh\nprintf "stub-gh %%s\\n" "$*"\n' > "$tmp/bin-gh/gh"
chmod +x "$tmp/bin-gh/gh"
PATH=$tmp/bin-gh:$path
run "print gh" 0 "stub-gh api repos/x/y" "" run print gh api repos/x/y
run "gh to a file" 0 "" "" run file out/gh.txt gh api repos/x/y
PATH=$path
holds "gh to a file" out/gh.txt "stub-gh api repos/x/y"

# ---------------------------------------------------------------------------
# run: the sinks file, append, hash and null.
run "file" 0 "" "" run file out/a/b.txt git -C "$repo" show HEAD:a.txt
holds "file" out/a/b.txt "hello"
only "file leaves no temporary file" out/a b.txt
printf 'old\n' > out/a/b.txt
run "file replaces" 0 "" "" run file out/a/b.txt git -C "$repo" show "HEAD:a b/c.txt"
holds "file replaces" out/a/b.txt "one
two
three"
run "file with backslashes" 0 "" "" run file 'out\bs\x.txt' git -C "$repo" show HEAD:a.txt
holds "file with backslashes" out/bs/x.txt "hello"
run "file with a space" 0 "" "" run file "out/sp ace/x y.txt" git -C "$repo" show HEAD:a.txt
holds "file with a space" "out/sp ace/x y.txt" "hello"
printf 'old\n' > out/kept.txt
runp "file of a failed read" 128 "" "fatal:" run file out/kept.txt git -C "$repo" show HEAD:nope
[ -f out/kept.txt ] || fail "file of a failed read: the file is gone"
[ ! -s out/kept.txt ] || fail "file of a failed read: the file is not empty"
only "file of a failed read leaves no temporary file" out a bs gh.txt kept.txt "sp ace"
run "file of a copy" 0 "" "" run file out/cp.txt registry set data/runs.json "$A" reported
holds "file of a copy" out/cp.txt "set $A reported"

run "append" 0 "" "" run append out/ap/log.txt git -C "$repo" show HEAD:a.txt
run "append again" 0 "" "" run append 'out\ap\log.txt' git -C "$repo" show HEAD:a.txt
holds "append twice" out/ap/log.txt "hello
hello"
runp "append of a failed read" 128 "" "fatal:" run append out/ap/log.txt git -C "$repo" show HEAD:nope
holds "append of a failed read adds nothing" out/ap/log.txt "hello
hello"
run "append with a space" 0 "" "" run append "out/ap ace/l g.txt" git -C "$repo" show HEAD:a.txt
holds "append with a space" "out/ap ace/l g.txt" "hello"

run "hash" 0 "ce013625030ba8dba906f756967f9e9ca394464a" "" run hash git -C "$repo" show HEAD:a.txt
runp "hash of a failed read" 128 "" "fatal:" run hash git -C "$repo" show HEAD:nope
only "hash leaves no temporary file" "$tmp/tmpdir"
run "null" 0 "" "" run null git -C "$repo" show HEAD:a.txt
runp "null of a failed read" 128 "" "fatal:" run null git -C "$repo" show HEAD:nope

: > "$tmp/plain"
run "file under a file" 121 "" "forms: cannot make folder: $tmp/plain" run file "$tmp/plain/x" git status
run "append under a file" 121 "" "forms: cannot make folder: $tmp/plain" run append "$tmp/plain/x" git status
mkdir "$tmp/adir"
run "file onto a folder" 121 "" "forms: cannot write: $tmp/adir" run file "$tmp/adir" git status
run "append onto a folder" 121 "" "forms: cannot append to: $tmp/adir" run append "$tmp/adir" git status
TMPDIR=$tmp/none
run "hash without a temporary folder" 121 "" "forms: cannot make a temporary file: $tmp/none" run hash git status
TMPDIR=$tmp/tmpdir

# ---------------------------------------------------------------------------
# append, copy, move.
printf 'a\r\n' > one.txt
printf 'b' > two.txt
run "append" 0 "" "" append one.txt ap/pend/dest.txt
run "append a second" 0 "" "" append two.txt ap/pend/dest.txt
holdsb "append keeps bytes" ap/pend/dest.txt 'a\r\nb'
run "append, backslashes" 0 "" "" append 'one.txt' 'ap\bs\dest.txt'
holdsb "append, backslashes" ap/bs/dest.txt 'a\r\n'
cp one.txt "src sp.txt"
run "append, a space" 0 "" "" append "src sp.txt" "ap/a space/d e.txt"
holdsb "append, a space" "ap/a space/d e.txt" 'a\r\n'
run "append, no src" 121 "" "forms: cannot read: nosuch.txt" append nosuch.txt ap/x.txt
gone "append, no src" ap/x.txt
run "append onto a folder" 121 "" "forms: cannot append to: ap" append one.txt ap

printf 'a\r\n\0\377b' > bin.dat
run "copy" 0 "" "" copy bin.dat cp/deep/dir/out.bin
holdsb "copy keeps bytes" cp/deep/dir/out.bin 'a\r\n\0\377b'
only "copy leaves no temporary file" cp/deep/dir out.bin
printf 'old' > cp/deep/dir/out.bin
run "copy replaces" 0 "" "" copy one.txt cp/deep/dir/out.bin
holdsb "copy replaces" cp/deep/dir/out.bin 'a\r\n'
run "copy, backslashes" 0 "" "" copy 'bin.dat' 'cp\bs\out.bin'
holdsb "copy, backslashes" cp/bs/out.bin 'a\r\n\0\377b'
run "copy, a space" 0 "" "" copy "src sp.txt" "cp/a space/o ut.txt"
holdsb "copy, a space" "cp/a space/o ut.txt" 'a\r\n'
run "copy, no src" 121 "" "forms: cannot read: nosuch.txt" copy nosuch.txt cp/x.txt
gone "copy, no src" cp/x.txt
run "copy onto a folder" 121 "" "forms: cannot copy to: cp" copy one.txt cp
only "copy onto a folder leaves nothing" cp a\ space bs deep

run "move" 0 "" "" move two.txt mv/deep/moved.txt
holdsb "move" mv/deep/moved.txt 'b'
gone "move takes the source" two.txt
printf 'old' > mv/deep/moved.txt
run "move replaces" 0 "" "" move one.txt mv/deep/moved.txt
holdsb "move replaces" mv/deep/moved.txt 'a\r\n'
run "move, backslashes" 0 "" "" move 'bin.dat' 'mv\bs\moved.bin'
holdsb "move, backslashes" mv/bs/moved.bin 'a\r\n\0\377b'
run "move, a space" 0 "" "" move "src sp.txt" "mv/a space/m v.txt"
holdsb "move, a space" "mv/a space/m v.txt" 'a\r\n'
mkdir -p mvf/src/sub
printf 'q' > mvf/src/sub/f
run "move a folder with trailing slashes" 0 "" "" move mvf/src/ mvf/dst/deep/moved/
[ -f mvf/dst/deep/moved/sub/f ] || fail "move a folder with trailing slashes: the folder did not arrive"
gone "move a folder with trailing slashes" mvf/src
run "move a folder back, trailing backslashes" 0 "" "" move 'mvf\dst\deep\moved\' 'mvf\src\'
[ -f mvf/src/sub/f ] || fail "move a folder back, trailing backslashes: the folder did not arrive"
gone "move a folder back, trailing backslashes" mvf/dst/deep/moved
printf 'c' > tr.txt
run "copy with trailing slashes" 0 "" "" copy tr.txt/ cp/trail/tr.txt/
holdsb "copy with trailing slashes" cp/trail/tr.txt 'c'
run "move, no src" 121 "" "forms: cannot move: nosuch.txt" move nosuch.txt mv/x.txt
gone "move, no src" mv/x.txt
printf 'z' > z.txt
run "move onto a folder" 121 "" "forms: cannot move to: mv" move z.txt mv
[ -f z.txt ] || fail "move onto a folder: the source is gone"

# ---------------------------------------------------------------------------
# remove: only the run directory and what is under it, and only a run directory.
rd=$tmp/work/run\ one
mkdir -p "$rd/a" "$rd/t x"
: > "$rd/invocations.md"
printf 'x' > "$rd/a/b.txt"
printf 'x' > "$rd/t x/y"
mkdir "$tmp/work/run one2" "$tmp/work/outside"
: > "$tmp/work/run one2/invocations.md"
printf 'x' > "$tmp/work/run one2/f"
printf 'x' > "$tmp/work/outside/f"
run "remove a file" 0 "" "" remove "$rd" "$rd/a/b.txt"
gone "remove a file" "$rd/a/b.txt"
run "remove a folder" 0 "" "" remove "$rd/" "$rd/t x/"
gone "remove a folder" "$rd/t x"
run "remove what is absent" 0 "" "" remove "$rd" "$rd/a/b.txt"
run "remove outside the run directory" 120 "" "forms: usage: remove: $tmp/work/outside/f is not $rd or under it" remove "$rd" "$tmp/work/outside/f"
run "remove a sibling with the same start" 120 "" "forms: usage: remove: $tmp/work/run one2/f is not $rd or under it" remove "$rd" "$tmp/work/run one2/f"
run "remove with a .. component" 120 "" "forms: usage: remove: $rd/a/../../outside/f holds a .. component" remove "$rd" "$rd/a/../../outside/f"
[ -f "$tmp/work/outside/f" ] || fail "remove with a .. component: the file is gone"
run "remove under a folder with no invocations.md" 120 "" "forms: usage: remove: no invocations.md in $tmp/work/outside" remove "$tmp/work/outside" "$tmp/work/outside/f"
[ -f "$tmp/work/outside/f" ] || fail "remove with no invocations.md: the file is gone"
mkdir -p rr/r/sub
: > rr/r/invocations.md
printf 'x' > rr/r/sub/f.txt
run "remove, backslashes" 0 "" "" remove 'rr\r' 'rr\r\sub\f.txt'
gone "remove, backslashes" rr/r/sub/f.txt
[ -d rr/r/sub ] || fail "remove, backslashes: the folder is gone"
mkdir -p "$rd/locked"
printf 'x' > "$rd/locked/f"
chmod a-w "$rd/locked" 2> /dev/null
if [ ! -w "$rd/locked" ]; then
	run "remove what cannot be removed" 121 "" "forms: cannot remove: $rd/locked/f" remove "$rd" "$rd/locked/f"
fi
chmod u+w "$rd/locked" 2> /dev/null
run "remove the run directory" 0 "" "" remove "$rd" "$rd"
gone "remove the run directory" "$rd"

# ---------------------------------------------------------------------------
# mkdir-new and mkdirs.
mkdir mn
run "mkdir-new" 0 "" "" mkdir-new mn/new
[ -d mn/new ] || fail "mkdir-new: no folder"
run "mkdir-new of a folder that is there" 1 "" "forms: exists: mn/new" mkdir-new mn/new
: > mn/afile
run "mkdir-new of a file that is there" 1 "" "forms: exists: mn/afile" mkdir-new mn/afile
run "mkdir-new without its parent" 121 "" "forms: cannot make folder: mn/nope/x" mkdir-new mn/nope/x
gone "mkdir-new without its parent" mn/nope
run "mkdir-new, backslashes" 0 "" "" mkdir-new 'mn\bs'
[ -d mn/bs ] || fail "mkdir-new, backslashes: no folder"
run "mkdir-new, a space" 0 "" "" mkdir-new "mn/a space"
[ -d "mn/a space" ] || fail "mkdir-new, a space: no folder"

run "mkdirs" 0 "" "" mkdirs md/a/b/c
[ -d md/a/b/c ] || fail "mkdirs: no folder"
run "mkdirs of a folder that is there" 0 "" "" mkdirs md/a/b/c
run "mkdirs, backslashes" 0 "" "" mkdirs 'md\x\y'
[ -d md/x/y ] || fail "mkdirs, backslashes: no folder"
run "mkdirs, a space" 0 "" "" mkdirs "md/a space/b c"
[ -d "md/a space/b c" ] || fail "mkdirs, a space: no folder"
run "mkdirs under a file" 121 "" "forms: cannot make folder: mn/afile/x" mkdirs mn/afile/x

# ---------------------------------------------------------------------------
# count.
printf 'a\nb\nc' > cnt.txt
printf 'a\nb\n' > cnt2.txt
: > cnt0.txt
cp cnt.txt "cnt sp.txt"
run "count lines" 0 2 "" count lines cnt.txt
run "count records" 0 3 "" count records cnt.txt
run "count bytes" 0 5 "" count bytes cnt.txt
run "count lines, a last line with a line feed" 0 2 "" count lines cnt2.txt
run "count records, a last line with a line feed" 0 2 "" count records cnt2.txt
run "count lines of an empty file" 0 0 "" count lines cnt0.txt
run "count records of an empty file" 0 0 "" count records cnt0.txt
run "count bytes of an empty file" 0 0 "" count bytes cnt0.txt
run "count lines of a range" 0 2 "" count lines cnt.txt 2 3
run "count records of a range" 0 2 "" count records cnt.txt 2 3
run "count bytes of a range" 0 3 "" count bytes cnt.txt 2 3
run "count lines of a range at the end" 0 1 "" count lines cnt.txt 4 10
run "count records of a range at the end" 0 2 "" count records cnt.txt 4 10
run "count bytes of a range at the end" 0 2 "" count bytes cnt.txt 4 10
run "count bytes of a range past the end" 0 0 "" count bytes cnt.txt 9 10
mkdir cd
cp cnt.txt cd/cnt.txt
run "count, backslashes in a folder" 0 5 "" count bytes 'cd\cnt.txt'
run "count, a space" 0 2 "" count lines "cnt sp.txt" 2 3
run "count of a file that is not there" 121 "" "forms: cannot read: nosuch.txt" count lines nosuch.txt
run "count of a folder" 121 "" "forms: cannot read: cd" count lines cd
run "count with an unknown word" 120 "" "forms: usage: count: unknown word: words" count words cnt.txt
run "count with a start that is not a number" 120 "" "forms: usage: count: <s> is not a number: x" count lines cnt.txt x 3
run "count with a length that is not a number" 120 "" "forms: usage: count: <len> is not a number: -1" count lines cnt.txt 1 -1

# ---------------------------------------------------------------------------
# sha256 and stamp.
printf 'abc' > abc.txt
cp abc.txt "abc sp.txt"
cp abc.txt cd/abc.txt
run "sha256" 0 "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" "" sha256 abc.txt
run "sha256 of an empty file" 0 "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" "" sha256 cnt0.txt
run "sha256, backslashes" 0 "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" "" sha256 'cd\abc.txt'
run "sha256, a space" 0 "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" "" sha256 "abc sp.txt"
run "sha256 of a file that is not there" 121 "" "forms: cannot read: nosuch.txt" sha256 nosuch.txt
mkdir "$tmp/bin-sha"
printf '#!/bin/sh\nprintf "%%s  x\\n" "$STUB_HEX"\n' > "$tmp/bin-sha/sha256sum"
chmod +x "$tmp/bin-sha/sha256sum"
PATH=$tmp/bin-sha:$path
STUB_HEX=zz
export STUB_HEX
run "sha256 with no hex" 1 "" "forms: no sha-256 hex: zz" sha256 abc.txt
STUB_HEX=ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015a
run "sha256 with a short hex" 1 "" "forms: no sha-256 hex: ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015a" sha256 abc.txt
STUB_HEX=
run "sha256 with an empty result" 1 "" "forms: no sha-256 hex: " sha256 abc.txt
PATH=$path

stamp=$(sh "$fs" stamp)
printf '%s\n' "$stamp" | grep -Eq '^[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{4}$' || fail "stamp: '$stamp' is not YYYY-MM-DD-HHMM"
mkdir "$tmp/bin-date"
printf '#!/bin/sh\nprintf "%%s\\n" "$*"\n' > "$tmp/bin-date/date"
chmod +x "$tmp/bin-date/date"
PATH=$tmp/bin-date:$path
run "stamp asks date for the format" 0 "+%Y-%m-%d-%H%M" "" stamp
PATH=$path

# ---------------------------------------------------------------------------
# window and slice on a file.
printf 'line1\nline2\nline3\n' > w.txt
cp w.txt "w sp.txt"
mkdir wd
cp w.txt wd/w.txt
run "window of the whole file" 0 12 "" window 1 100 w.txt
run "window cut inside a line" 0 6 "" window 1 10 w.txt
run "window from the second line" 0 6 "" window 7 100 w.txt
run "window of a single line" 0 0 "" window 1 6 w.txt
run "window past the end" 0 0 "" window 100 10 w.txt
run "window, backslashes" 0 12 "" window 1 100 'wd\w.txt'
run "window, a space" 0 12 "" window 1 100 "w sp.txt"
# A relative path that starts with a dash is a path, not an option.
printf 'line1\nline2\nline3\n' > ./-x.txt
printf 'abc' > ./-y.txt
run "count of a range, a path with a dash" 0 5 "" count bytes -x.txt 7 5
run "sha256, a path with a dash" 0 "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" "" sha256 -y.txt
run "window, a path with a dash" 0 12 "" window 1 100 -x.txt
run "slice, a path with a dash" 0 "1:line1" "" slice 1 5 1 -x.txt
run "copy, a path with a dash" 0 "" "" copy -y.txt cp/dash.txt
holdsb "copy, a path with a dash" cp/dash.txt 'abc'
run "window of a file that is not there" 121 "" "forms: cannot read: nosuch.txt" window 1 100 nosuch.txt
run "window with a start that is not a number" 120 "" "forms: usage: window: <s> is not a number: a" window a 100 w.txt
run "window with a size that is not a number" 120 "" "forms: usage: window: <n> is not a number: 1.5" window 1 1.5 w.txt

# slice-len: the length of a digester's next slice, at most 18,000 bytes and 1,000 lines.
run "slice-len of a range under the caps" 0 18 "" slice-len 1 18 w.txt
run "slice-len of a range that ends inside a line" 0 10 "" slice-len 1 10 w.txt
run "slice-len from the second line" 0 12 "" slice-len 7 12 w.txt
run "slice-len, backslashes" 0 18 "" slice-len 1 18 'wd\w.txt'
yes x | head -n 1500 > short.txt
run "slice-len of 1,500 short lines in 3,000 bytes" 0 2000 "" slice-len 1 3000 short.txt
yes x | head -n 10000 > many.txt
run "slice-len of 10,000 short lines in 20,000 bytes" 0 2000 "" slice-len 1 20000 many.txt
yes "$(printf '%099d' 0 | tr 0 y)" | head -n 200 > long.txt
run "slice-len of 200 lines of 100 bytes" 0 18000 "" slice-len 1 20000 long.txt
{ printf '%017999d' 0 | tr 0 z; printf '\nmore\n'; } > edge.txt
run "slice-len of a line whose LF is the 18,000th byte" 0 18000 "" slice-len 1 18005 edge.txt
{ printf '%018000d' 0 | tr 0 z; printf '\nmore\n'; } > nolf.txt
run "slice-len of 18,000 bytes with no LF" 0 0 "" slice-len 1 18006 nolf.txt
run "slice-len of a blob" 0 20 "" slice-len 1 20 "$repo" "$sha" .gitattributes
run "slice-len with two arguments" 120 "" "forms: usage: slice-len <s> <bytes left> <file> | <repo> <sha> <path>" slice-len 1 2
run "slice-len with a count that is not a number" 120 "" "forms: usage: slice-len: <bytes left> is not a number: x" slice-len 1 x w.txt
run "slice-len of a file that is not there" 121 "" "forms: cannot read: nosuch.txt" slice-len 1 10 nosuch.txt

run "slice of the whole file" 0 "5:line1
6:line2
7:line3" "" slice 1 100 5 w.txt
run "slice cut inside a line" 0 "10:line1
11:li" "" slice 1 8 10 w.txt
run "slice from the second line" 0 "1:line2" "" slice 7 6 1 w.txt
run "slice, backslashes" 0 "1:line1" "" slice 1 5 1 'wd\w.txt'
run "slice, a space" 0 "1:line1" "" slice 1 5 1 "w sp.txt"
printf 'a\r\nb\n' > crlf.txt
run "window counts a CR" 0 3 "" window 1 100 crlf.txt
run "count bytes counts a CR" 0 5 "" count bytes crlf.txt
sh "$fs" slice 1 100 1 crlf.txt > crlf.out
holdsb "slice keeps a CR" crlf.out '1:a\r\n2:b\n'
run "slice of a file that is not there" 121 "" "forms: cannot read: nosuch.txt" slice 1 5 1 nosuch.txt
run "slice with a line that is not a number" 120 "" "forms: usage: slice: <line> is not a number: x" slice 1 5 x w.txt

# ---------------------------------------------------------------------------
# window and slice on a blob: a path that starts with a dot, and one with a blank.
run "window of a blob with a dot path" 0 11 "" window 1 100 "$repo" "$sha" .gitattributes
run "slice of a blob with a dot path" 0 "5:*.txt text
6:*.md text" "" slice 1 100 5 "$repo" "$sha" .gitattributes
run "window of a blob, a ref" 0 11 "" window 1 100 "$repo" HEAD .gitattributes
run "window of a blob in a folder with a blank" 0 8 "" window 1 100 "$repo" "$sha" "a b/c.txt"
run "slice of a blob in a folder with a blank" 0 "1:two" "" slice 5 4 1 "$repo" "$sha" "a b/c.txt"
runp "window of a blob that is not there" 128 "" "fatal:" window 1 100 "$repo" "$sha" nope
runp "slice of a blob that is not there" 128 "" "fatal:" slice 1 100 1 "$repo" "$sha" nope
runp "window of a revision that is not there" 128 "" "fatal:" window 1 100 "$repo" 0000000000000000000000000000000000000000 a.txt

# No file the script made has a backslash in its name: the folders it made are the ones with slashes.
bs=$(find "$tmp" -name '*\\*')
[ -z "$bs" ] || fail "a file or folder has a backslash in its name: $bs"

if [ "$fails" -ne 0 ]; then
	exit 1
fi
echo "forms test: ok"
