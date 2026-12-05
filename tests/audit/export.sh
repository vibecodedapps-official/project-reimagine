#!/bin/sh
# export.sh: tests for scripts/export.sh.
#
# Usage: sh tests/audit/export.sh
#
# Builds a small git repository in a temp directory (a few files, one in a folder, one
# with a space in its name, one binary, one empty, one of 220000 bytes, an executable, a
# symlink, a submodule, an LFS pointer and a path with a newline) and runs both
# subcommands against it: the exported bytes are compared with literals and with
# git cat-file, the size with a literal. Then a path given with backslashes, paths that
# hold a space, a head that is not GNU (each blob then comes from cat-file blob), a git
# that lists sizes over 2^31, paths that would leave the destination, symlinks whose
# target holds a newline, a byte that the listing holds, a listing with nothing in it,
# and each exit code of the script's own and git's passed through.
#
# Prints one line per mismatch and "export test: ok" on success; exits 1 on any mismatch.
set -u

root=$(cd "$(dirname "$0")/../.." && pwd)
es=$root/plugins/audit/scripts/export.sh

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

fails=0
fail() {
	echo "export test: $*"
	fails=$((fails + 1))
}

mkdir -p "$tmp/want" "$tmp/tmpd"
TMPDIR=$tmp/tmpd
export TMPDIR
: > "$tmp/gitconfig"
GIT_CONFIG_GLOBAL=$tmp/gitconfig
GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL GIT_CONFIG_NOSYSTEM

# run <label> <expected exit> <expected stdout> <expected stderr> <args...>
run() {
	label=$1
	want_st=$2
	want_out=$3
	want_err=$4
	shift 4
	if out=$(sh "$es" "$@" 2> "$tmp/err"); then st=0; else st=$?; fi
	err=$(cat "$tmp/err")
	[ "$st" = "$want_st" ] || fail "$label: expected exit $want_st, got $st"
	[ "$out" = "$want_out" ] || fail "$label: expected stdout '$want_out', got '$out'"
	[ "$err" = "$want_err" ] || fail "$label: expected stderr '$want_err', got '$err'"
}

# runpre <label> <expected exit> <prefix of stderr> <args...>: stdout empty, stderr starts with the prefix.
runpre() {
	label=$1
	want_st=$2
	want_pre=$3
	shift 3
	if out=$(sh "$es" "$@" 2> "$tmp/err"); then st=0; else st=$?; fi
	err=$(cat "$tmp/err")
	[ "$st" = "$want_st" ] || fail "$label: expected exit $want_st, got $st"
	[ -z "$out" ] || fail "$label: expected no stdout, got '$out'"
	case $err in
	"$want_pre"*) ;;
	*) fail "$label: expected stderr to start '$want_pre', got '$err'" ;;
	esac
}

usage_line="export: usage: sh $es tree-size <repo> <sha> | export-tree <repo> <lstree file> <dest dir>"

# bs <path>: the path with every slash turned into a backslash.
bs() {
	printf '%s' "$1" | tr / '\\'
}

# ---------------------------------------------------------------------------
# The repository: every file's expected bytes are literals written here.
w=$tmp/want
printf 'hello\n' > "$w/a.txt"
awk 'BEGIN { for (i = 0; i < 20000; i++) printf "0123456789\n" }' > "$w/big.txt"
printf '\000\001\002\377\376abc\n\r\n\000' > "$w/bin.dat"
: > "$w/empty.txt"
printf 'version https://git-lfs.github.com/spec/v1\noid sha256:0123456789012345678901234567890123456789012345678901234567890123\nsize 12345\n' > "$w/lfs.bin"
printf 'a.txt' > "$w/link"
printf 'x' > "$w/nonl.txt"
printf 'version https://git-lfs.github.com/spec/v2\n' > "$w/notlfs.txt"
printf 'run me\n' > "$w/run.sh"
printf 'with space\n' > "$w/sp ace.txt"
printf 'second file\n' > "$w/sub_b.txt"
printf 'nl\n' > "$w/weird"

repo=$tmp/the\ repo
git init -q "$repo" || { echo "export test: git init failed"; exit 1; }
g() {
	git -C "$repo" "$@"
}
g config core.autocrlf false
h() {
	g hash-object -w --no-filters "$w/$1"
}
sub=$({
	printf '100644 blob %s\tb.txt\0' "$(h sub_b.txt)"
} | g mktree -z) || { echo "export test: mktree failed"; exit 1; }
tree=$({
	printf '100644 blob %s\ta.txt\0' "$(h a.txt)"
	printf '100644 blob %s\tbig.txt\0' "$(h big.txt)"
	printf '100644 blob %s\tbin.dat\0' "$(h bin.dat)"
	printf '100644 blob %s\tempty.txt\0' "$(h empty.txt)"
	printf '100644 blob %s\tlfs.bin\0' "$(h lfs.bin)"
	printf '120000 blob %s\tlink\0' "$(h link)"
	printf '100644 blob %s\tnonl.txt\0' "$(h nonl.txt)"
	printf '100644 blob %s\tnotlfs.txt\0' "$(h notlfs.txt)"
	printf '100755 blob %s\trun.sh\0' "$(h run.sh)"
	printf '160000 commit 1111111111111111111111111111111111111111\tsm\0'
	printf '100644 blob %s\tsp ace.txt\0' "$(h 'sp ace.txt')"
	printf '040000 tree %s\tsub\0' "$sub"
	printf '100644 blob %s\twe\nird\0' "$(h weird)"
} | g mktree -z --missing) || { echo "export test: mktree failed"; exit 1; }
commit=$(g -c user.name=t -c user.email=t@example.com commit-tree -m m "$tree")
g ls-tree -r -z --full-tree "$commit" > "$tmp/lstree"

want_list='lfs lfs.bin
symlink link a.txt
submodule sm 1111111111111111111111111111111111111111
not-written 13'

# Whether this file system keeps an executable bit (an NTFS mount of Git for Windows does not).
: > "$tmp/probe"
chmod +x "$tmp/probe"
xbit=0
[ ! -x "$tmp/probe" ] || xbit=1
# Whether it ignores case.
: > "$tmp/caseprobe"
fold=0
[ ! -e "$tmp/CASEPROBE" ] || fold=1
rm -f "$tmp/caseprobe"

# tree_ok <label> <dest>: the files under <dest> are exactly the plain ones, byte for byte.
tree_ok() {
	lbl=$1
	d=$2
	got=$(cd "$d" && LC_ALL=C find . -type f | LC_ALL=C sort)
	want='./a.txt
./big.txt
./bin.dat
./empty.txt
./lfs.bin
./link
./nonl.txt
./notlfs.txt
./run.sh
./sp ace.txt
./sub/b.txt'
	[ "$got" = "$want" ] || fail "$lbl: the files are '$got'"
	while IFS='|' read -r rel lit; do
		cmp -s "$d/$rel" "$w/$lit" || fail "$lbl: $rel is not its literal"
		g cat-file blob "$tree:$rel" > "$tmp/cat"
		cmp -s "$d/$rel" "$tmp/cat" || fail "$lbl: $rel is not what git cat-file prints"
	done << EOF
a.txt|a.txt
big.txt|big.txt
bin.dat|bin.dat
empty.txt|empty.txt
lfs.bin|lfs.bin
link|link
nonl.txt|nonl.txt
notlfs.txt|notlfs.txt
run.sh|run.sh
sp ace.txt|sp ace.txt
sub/b.txt|sub_b.txt
EOF
	[ "$(wc -c < "$d/big.txt" | tr -d ' ')" = 220000 ] || fail "$lbl: big.txt is not 220000 bytes"
	[ "$(wc -c < "$d/bin.dat" | tr -d ' ')" = 12 ] || fail "$lbl: bin.dat is not 12 bytes"
	if [ "$xbit" = 1 ]; then
		[ -x "$d/run.sh" ] || fail "$lbl: run.sh is not executable"
		[ ! -x "$d/a.txt" ] || fail "$lbl: a.txt is executable"
	fi
	[ ! -L "$d/link" ] || fail "$lbl: link is a link"
	[ ! -e "$d/sm" ] || fail "$lbl: the submodule is written"
}

# ---------------------------------------------------------------------------
# export-tree: the normal case, a backslash path, a path with a space.
# A chmod that logs its arguments and runs the real one: only the executable file is touched.
mkdir "$tmp/stubchmod"
cat > "$tmp/stubchmod/chmod" << 'EOF'
#!/bin/sh
printf '%s|' "$@" >> "$CHMOD_STUB_LOG"
exec "$REAL_CHMOD" "$@"
EOF
chmod +x "$tmp/stubchmod/chmod"
CHMOD_STUB_LOG=$tmp/chmodlog REAL_CHMOD=$(command -v chmod)
export CHMOD_STUB_LOG REAL_CHMOD
oldpath=$PATH
PATH=$tmp/stubchmod:$PATH
run "export-tree" 0 "$want_list" "" export-tree "$repo" "$tmp/lstree" "$tmp/out1"
PATH=$oldpath
tree_ok "export-tree" "$tmp/out1"
[ "$(cat "$tmp/chmodlog")" = "+x|$tmp/out1/run.sh|" ] || fail "export-tree: chmod was called as '$(cat "$tmp/chmodlog")'"

run "export-tree with backslashes" 0 "$want_list" "" export-tree "$(bs "$repo")" "$(bs "$tmp/lstree")" "$(bs "$tmp/out2")"
tree_ok "export-tree with backslashes" "$tmp/out2"

run "export-tree with a space" 0 "$want_list" "" export-tree "$repo" "$tmp/lstree" "$tmp/out dir/in a folder"
tree_ok "export-tree with a space" "$tmp/out dir/in a folder"

# A head that is not GNU: each blob is written by cat-file blob.
mkdir "$tmp/stubhead"
real_head=$(command -v head)
cat > "$tmp/stubhead/head" << 'EOF'
#!/bin/sh
case $1 in
--version) echo 'stub head' ;;
*) printf '%s|\n' "$*" | tr ' ' '|' >> "$HEAD_STUB_LOG"; exec "$REAL_HEAD" "$@" ;;
esac
EOF
chmod +x "$tmp/stubhead/head"
HEAD_STUB_LOG=$tmp/headlog REAL_HEAD=$real_head
export HEAD_STUB_LOG REAL_HEAD
PATH=$tmp/stubhead:$PATH
run "export-tree with a head that is not GNU" 0 "$want_list" "" export-tree "$repo" "$tmp/lstree" "$tmp/out3"
PATH=$oldpath
tree_ok "export-tree with a head that is not GNU" "$tmp/out3"
[ -s "$tmp/headlog" ] || fail "export-tree with a head that is not GNU: the stub head was not called"
grep -q '^-c|[0-9]*|$' "$tmp/headlog" && fail "export-tree with a head that is not GNU: head -c read a stream"

# A listing with nothing in it.
: > "$tmp/empty-lstree"
run "export-tree of an empty listing" 0 "" "" export-tree "$repo" "$tmp/empty-lstree" "$tmp/out4"
[ -d "$tmp/out4" ] && [ -z "$(ls -A "$tmp/out4")" ] || fail "export-tree of an empty listing: the destination is not an empty folder"

aoid=ce013625030ba8dba906f756967f9e9ca394464a
[ "$(g cat-file blob "$aoid")" = hello ] || fail "the literal id of hello is not in the repository"

# A file that cannot be written: one line, not the shell's own message too.
{
	printf '100644 blob %s\tk/x\0' "$aoid"
	printf '100644 blob %s\tk\0' "$aoid"
} > "$tmp/clash-lstree"
if [ "$fold" = 1 ]; then
	run "export-tree of a file and a folder of one name" 0 "not-written 2" "" export-tree "$repo" "$tmp/clash-lstree" "$tmp/out11"
else
	run "export-tree of a file and a folder of one name" 121 "" "export: cannot write: $tmp/out11/k" export-tree "$repo" "$tmp/clash-lstree" "$tmp/out11"
fi

# Paths that would leave the destination are not written.
{
	printf '100644 blob %s\t../evil.txt\0' "$aoid"
	printf '100644 blob %s\ta//b.txt\0' "$aoid"
	printf '100644 blob %s\t/abs.txt\0' "$aoid"
	printf '100644 blob %s\td/./e.txt\0' "$aoid"
	printf '100644 blob %s\tok.txt\0' "$aoid"
} > "$tmp/unsafe-lstree"
run "export-tree of paths that leave the destination" 0 "not-written 1
not-written 2
not-written 3
not-written 4" "" export-tree "$repo" "$tmp/unsafe-lstree" "$tmp/out5/dest"
[ "$(LC_ALL=C find "$tmp/out5" -type f)" = "$tmp/out5/dest/ok.txt" ] || fail "export-tree of paths that leave the destination: files are not only ok.txt"
[ "$(cat "$tmp/out5/dest/ok.txt")" = hello ] || fail "export-tree of paths that leave the destination: ok.txt is not hello"

# A path with a .git or git~1 component, in any letter case, is not written.
{
	printf '100644 blob %s\t.git/config\0' "$aoid"
	printf '100644 blob %s\tsub/.GIT/hooks/post-checkout\0' "$aoid"
	printf '100644 blob %s\tGit~1/config\0' "$aoid"
	printf '100644 blob %s\ta/.gitignore\0' "$aoid"
	printf '100644 blob %s\tok.txt\0' "$aoid"
} > "$tmp/gitdir-lstree"
run "export-tree of paths with a .git or git~1 component" 0 "not-written 1
not-written 2
not-written 3" "" export-tree "$repo" "$tmp/gitdir-lstree" "$tmp/out20/dest"
[ "$(LC_ALL=C find "$tmp/out20" -type f | LC_ALL=C sort)" = "$tmp/out20/dest/a/.gitignore
$tmp/out20/dest/ok.txt" ] || fail "export-tree of paths with a .git or git~1 component: files are not only a/.gitignore and ok.txt"

# Paths with a backslash are not written (Git for Windows' sh reads it as a separator).
{
	printf '100644 blob %s\t..\\escaped.txt\0' "$aoid"
	printf '100644 blob %s\tsub\\..\\..\\escaped2.txt\0' "$aoid"
	printf '100644 blob %s\tok.txt\0' "$aoid"
} > "$tmp/bslash-lstree"
run "export-tree of paths with a backslash" 0 "not-written 1
not-written 2" "" export-tree "$repo" "$tmp/bslash-lstree" "$tmp/out12/dest"
[ "$(LC_ALL=C find "$tmp/out12" -type f)" = "$tmp/out12/dest/ok.txt" ] || fail "export-tree of paths with a backslash: files are not only ok.txt"

# A symlink whose target holds a newline is one not-written line, whatever follows the newline, and is not written.
printf 'x\nsubmodule evil 1111111111111111111111111111111111111111' > "$w/link-nl"
printf 'a.txt\n' > "$w/link-trail"
{
	printf '120000 blob %s\tlink1\0' "$(h link-nl)"
	printf '120000 blob %s\tlink2\0' "$(h link-trail)"
	printf '100644 blob %s\tok.txt\0' "$aoid"
} > "$tmp/linknl-lstree"
run "export-tree of symlinks whose target holds a newline" 0 "not-written 1
not-written 2" "" export-tree "$repo" "$tmp/linknl-lstree" "$tmp/out19"
[ "$(LC_ALL=C find "$tmp/out19" -type f)" = "$tmp/out19/ok.txt" ] || fail "export-tree of symlinks whose target holds a newline: files are not only ok.txt"

# Entries that differ only in case: the later one is listed where the destination ignores case.
boid=$(g rev-parse "$tree:sub/b.txt")
# casecase <label> <folder> <ignored: stdout> <ignored: files> <kept: stdout> <kept: files>; the listing is $tmp/case-lstree
casecase() {
	lbl=$1
	d=$tmp/$2
	if [ "$fold" = 1 ]; then
		wo=$3
		wf=$4
	else
		wo=$5
		wf=$6
	fi
	run "$lbl" 0 "$wo" "" export-tree "$repo" "$tmp/case-lstree" "$d"
	got=$(cd "$d" && LC_ALL=C find . -type f | LC_ALL=C sort)
	[ "$got" = "$wf" ] || fail "$lbl: the files are '$got'"
}
{
	printf '100644 blob %s\tREADME\0' "$aoid"
	printf '100644 blob %s\treadme\0' "$boid"
} > "$tmp/case-lstree"
casecase "export-tree of README and readme" out13 "not-written 2" "./README" "" "./README
./readme"
[ "$(cat "$tmp/out13/README")" = hello ] || fail "export-tree of README and readme: README is not the first blob"
{
	printf '100644 blob %s\tFoo\0' "$aoid"
	printf '100644 blob %s\tfoo/x\0' "$aoid"
} > "$tmp/case-lstree"
casecase "export-tree of a file Foo and a folder foo" out14 "not-written 2" "./Foo" "" "./Foo
./foo/x"
{
	printf '100644 blob %s\tfoo/x\0' "$aoid"
	printf '100644 blob %s\tFoo\0' "$aoid"
} > "$tmp/case-lstree"
casecase "export-tree of a folder foo and a file Foo" out15 "not-written 2" "./foo/x" "" "./Foo
./foo/x"
{
	printf '100644 blob %s\ta/x\0' "$aoid"
	printf '100644 blob %s\tA/y\0' "$aoid"
} > "$tmp/case-lstree"
casecase "export-tree of folders a and A" out16 "not-written 2" "./a/x" "" "./A/y
./a/x"
# Names that differ in case beyond ASCII: where case is ignored the file already there is not overwritten.
{
	printf '100644 blob %s\t\303\204.txt\0' "$aoid"
	printf '100644 blob %s\t\303\244.txt\0' "$boid"
	printf '100644 blob %s\tz.txt\0' "$boid"
} > "$tmp/case-lstree"
upper=$(printf '\303\204.txt')
lower=$(printf '\303\244.txt')
casecase "export-tree of A-umlaut and a-umlaut" out17 "not-written 2" "./z.txt
./$upper" "" "./z.txt
./$upper
./$lower"
PATH=$tmp/stubhead:$PATH
casecase "export-tree of A-umlaut and a-umlaut, with a head that is not GNU" out17b "not-written 2" "./z.txt
./$upper" "" "./z.txt
./$upper
./$lower"
PATH=$oldpath
[ "$(cat "$tmp/out17/z.txt")" = "second file" ] || fail "export-tree of A-umlaut and a-umlaut: z.txt is not the second blob"
[ "$(cat "$tmp/out17/$upper")" = hello ] || fail "export-tree of A-umlaut and a-umlaut: the first file is not the first blob"
# A submodule is not written, so a folder of the same name apart from case is no clash.
{
	printf '160000 commit 1111111111111111111111111111111111111111\tSub\0'
	printf '100644 blob %s\tsub/x.txt\0' "$aoid"
} > "$tmp/case-lstree"
casecase "export-tree of a submodule Sub and a folder sub" out18 "submodule Sub 1111111111111111111111111111111111111111" "./sub/x.txt" "submodule Sub 1111111111111111111111111111111111111111" "./sub/x.txt"

# A path that holds the byte the script would first use for a newline.
if printf '' 2> /dev/null > "$tmp/probe$(printf '\001')"; then
	rm -f "$tmp/probe$(printf '\001')"
	{
		printf '100644 blob %s\tn\nl\0' "$aoid"
		printf '100644 blob %s\ta\001b\0' "$aoid"
	} > "$tmp/ctl-lstree"
	run "export-tree with a control byte in a path" 0 "not-written 1" "" export-tree "$repo" "$tmp/ctl-lstree" "$tmp/out6"
	[ "$(cat "$tmp/out6/a$(printf '\001')b")" = hello ] || fail "export-tree with a control byte in a path: the file is not hello"
fi

# ---------------------------------------------------------------------------
# tree-size: the sum of the blob sizes, 230 + 220000, for a commit and for a tree.
run "tree-size of a commit" 0 220230 "" tree-size "$repo" "$commit"
run "tree-size of a tree" 0 220230 "" tree-size "$repo" "$tree"
run "tree-size with backslashes" 0 220230 "" tree-size "$(bs "$repo")" "$commit"

# A git that lists sizes over 2^31 and a submodule line, and logs its arguments.
mkdir "$tmp/stubgit"
cat > "$tmp/stubgit/git" << 'EOF'
#!/bin/sh
printf '%s|' "$@" > "$GIT_STUB_LOG"
printf '100644 blob 0123456789012345678901234567890123456789  3000000000\tbig one.bin\n'
printf '160000 commit 1111111111111111111111111111111111111111        -\tsm\n'
printf '100755 blob 2222222222222222222222222222222222222222  3000000001\tb.bin\n'
exit "$GIT_STUB_EXIT"
EOF
chmod +x "$tmp/stubgit/git"
GIT_STUB_LOG=$tmp/gitlog GIT_STUB_EXIT=0
export GIT_STUB_LOG GIT_STUB_EXIT
PATH=$tmp/stubgit:$PATH
run "tree-size over 2^31" 0 6000000001 "" tree-size "$repo" abc123
[ "$(cat "$tmp/gitlog")" = "-C|$repo|ls-tree|-r|-l|--full-tree|abc123|" ] || fail "tree-size over 2^31: git was called as '$(cat "$tmp/gitlog")'"
run "tree-size over 2^31 with backslashes" 0 6000000001 "" tree-size "$(bs "$repo")" abc123
[ "$(cat "$tmp/gitlog")" = "-C|$repo|ls-tree|-r|-l|--full-tree|abc123|" ] || fail "tree-size over 2^31 with backslashes: git was called as '$(cat "$tmp/gitlog")'"
GIT_STUB_EXIT=7
run "tree-size when git fails" 7 "" "" tree-size "$repo" abc123
GIT_STUB_EXIT=0
PATH=$oldpath

# ---------------------------------------------------------------------------
# Exit 120: a usage error, one line.
run "no arguments" 120 "" "$usage_line"
run "unknown word" 120 "" "$usage_line" nothing "$repo"
run "tree-size with one argument" 120 "" "$usage_line" tree-size "$repo"
run "tree-size with three arguments" 120 "" "$usage_line" tree-size "$repo" "$commit" extra
run "export-tree with two arguments" 120 "" "$usage_line" export-tree "$repo" "$tmp/lstree"
run "export-tree with four arguments" 120 "" "$usage_line" export-tree "$repo" "$tmp/lstree" "$tmp/out7" extra
run "an empty argument" 120 "" "$usage_line" tree-size "" "$commit"
run "a sha that starts with a dash" 120 "" "$usage_line" tree-size "$repo" --all
run "a destination that starts with a dash" 120 "" "$usage_line" export-tree "$repo" "$tmp/lstree" -x
[ ! -e "$tmp/out7" ] || fail "a usage error: a destination is made"
if command -v cygpath > /dev/null 2>&1; then
	wes=$(cygpath -w "$es")
	mes=$(cygpath -m "$es")
	if out=$(sh "$wes" 2> "$tmp/err"); then st=0; else st=$?; fi
	[ "$st" = 120 ] || fail "the script's own path with backslashes: expected exit 120, got $st"
	[ "$(cat "$tmp/err")" = "export: usage: sh $mes tree-size <repo> <sha> | export-tree <repo> <lstree file> <dest dir>" ] || fail "the script's own path with backslashes: stderr is '$(cat "$tmp/err")'"
fi

# Exit 121: the script's own IO failure, one line.
run "a missing listing" 121 "" "export: cannot read: $tmp/none" export-tree "$repo" "$tmp/none" "$tmp/out8"
run "a missing listing given with backslashes" 121 "" "export: cannot read: $tmp/none" export-tree "$(bs "$repo")" "$(bs "$tmp/none")" "$(bs "$tmp/out8")"
run "a listing that is a folder" 121 "" "export: cannot read: $tmp" export-tree "$repo" "$tmp" "$tmp/out8"
: > "$tmp/afile"
run "a destination below a file" 121 "" "export: cannot make: $tmp/afile/x" export-tree "$repo" "$tmp/lstree" "$tmp/afile/x"
run "a destination below a file given with backslashes" 121 "" "export: cannot make: $tmp/afile/x" export-tree "$(bs "$repo")" "$(bs "$tmp/lstree")" "$(bs "$tmp/afile/x")"
printf 'garbage' > "$tmp/bad1"
run "an entry with no tab" 121 "" "export: cannot parse entry 1 of: $tmp/bad1" export-tree "$repo" "$tmp/bad1" "$tmp/out8"
{
	printf '100644 blob %s\tfine.txt\0' "$aoid"
	printf '100644 %s\tno-type.txt\0' "$aoid"
} > "$tmp/bad2"
run "an entry with no type" 121 "" "export: cannot parse entry 2 of: $tmp/bad2" export-tree "$repo" "$tmp/bad2" "$tmp/out8"
printf '100644 blob 0123456789012345678901234567890123456789\tgone.txt\0' > "$tmp/missing-lstree"
run "an object the repository lacks" 121 "" "export: cannot read object: 0123456789012345678901234567890123456789" export-tree "$repo" "$tmp/missing-lstree" "$tmp/out9"
PATH=$tmp/stubhead:$PATH
run "an object the repository lacks, with a head that is not GNU" 121 "" "export: cannot read object: 0123456789012345678901234567890123456789" export-tree "$repo" "$tmp/missing-lstree" "$tmp/out9b"
PATH=$oldpath
TMPDIR=$tmp/no-such-folder
run "tree-size without a temporary folder" 121 "" "export: cannot make a temporary folder: $tmp/no-such-folder" tree-size "$repo" "$commit"
run "export-tree without a temporary folder" 121 "" "export: cannot make a temporary folder: $tmp/no-such-folder" export-tree "$repo" "$tmp/lstree" "$tmp/out8"
TMPDIR=$tmp/tmpd

# Any other code and all other stderr are git's.
runpre "tree-size of a folder that is no repository" 128 "fatal: " tree-size "$tmp/none" "$commit"
runpre "tree-size of a sha git does not know" 128 "fatal: " tree-size "$repo" 0123456789012345678901234567890123456789
runpre "export-tree of a folder that is no repository" 128 "fatal: " export-tree "$tmp/none" "$tmp/lstree" "$tmp/out10"
PATH=$tmp/stubhead:$PATH
runpre "export-tree of a folder that is no repository, with a head that is not GNU" 128 "fatal: " export-tree "$tmp/none" "$tmp/lstree" "$tmp/out10b"
PATH=$oldpath

# No temporary file is left by any of the runs above.
[ -z "$(ls -A "$tmp/tmpd")" ] || fail "a temporary folder is left: $(ls -A "$tmp/tmpd")"

if [ "$fails" -eq 0 ]; then
	echo "export test: ok"
else
	exit 1
fi
