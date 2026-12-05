#!/bin/sh
# forge.sh: tests for scripts/forge.sh.
#
# Usage: sh tests/audit/forge.sh
#
# Runs each of the nine subcommands against files in a temp directory and a stub gh
# that is first on PATH, and compares exit status, stdout, stderr and the files written
# with literals: a normal call, each exit code of the script's own (120 and 121), the
# status and stderr of the wrapped program, each sink word, a path given with backslashes
# and a path that holds a space. The stub gh prints fixed output and records its
# arguments, so what the script asks the forge is read from the record; the filters it
# passes to gh are run here with jq on sample output.
#
# Prints one line per mismatch and `forge test: ok` on success; exits 1 on any mismatch.
set -u

root=$(cd "$(dirname "$0")/../.." && pwd)
fs=$root/plugins/audit/scripts/forge.sh

if ! command -v jq > /dev/null 2>&1; then
	echo "forge test: jq not found"
	exit 1
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

fails=0
fail() {
	echo "forge test: $*"
	fails=$((fails + 1))
}
tab=$(printf '\t')

# The forge is not this suite's to run: gh is a stub that records one line per call, its
# arguments in brackets, and keeps the argument after --jq in the file named by GH_JQ. It
# prints fixed output, or nothing and the exit code GH_EXIT when that is not 0. When
# GH_SIG names a signal, it sends it to its parent, the script, first.
mkdir "$tmp/bin"
cat > "$tmp/bin/gh" << 'EOF'
#!/bin/sh
{
	printf 'gh'
	for a in "$@"; do printf ' [%s]' "$a"; done
	printf '\n'
} >> "$GH_LOG"
prev=
for a in "$@"; do
	if [ "$prev" = --jq ]; then printf '%s' "$a" > "$GH_JQ"; fi
	prev=$a
done
if [ -n "${GH_SIG:-}" ]; then kill "-$GH_SIG" "$PPID"; fi
if [ "${GH_EXIT:-0}" != 0 ]; then
	echo "gh: stub failure" >&2
	exit "$GH_EXIT"
fi
case $1 in
auth) printf '1\r\n' ;;
issue) printf '%s\n' '{"stub":"issue"}' ;;
api) printf '%s\n' '{"stub":"api"}' ;;
esac
EOF
chmod +x "$tmp/bin/gh"
PATH=$tmp/bin:$PATH
GH_LOG=$tmp/gh.log
GH_JQ=$tmp/gh.jq
GH_EXIT=0
GH_SIG=
export GH_LOG GH_JQ GH_EXIT GH_SIG
rundir=.
GIT_CONFIG_GLOBAL=$tmp/no-global-config
GIT_CONFIG_NOSYSTEM=1
export GIT_CONFIG_GLOBAL GIT_CONFIG_NOSYSTEM
: > "$GH_LOG"

# crok=1 compares with CR taken out of what jq printed: jq on Windows ends its lines with CRLF.
crok=0

# run <label> <expected exit> <expected stdout> <expected stderr, or ANY> <args...>
run() {
	label=$1
	want_st=$2
	want_out=$3
	want_err=$4
	shift 4
	if (cd "$rundir" && sh "$fs" "$@") > "$tmp/out" 2> "$tmp/err"; then st=0; else st=$?; fi
	if [ "$crok" = 1 ]; then out=$(tr -d '\r' < "$tmp/out"); else out=$(cat "$tmp/out"); fi
	err=$(cat "$tmp/err")
	[ "$st" = "$want_st" ] || fail "$label: expected exit $want_st, got $st"
	[ "$out" = "$want_out" ] || fail "$label: expected stdout '$want_out', got '$out'"
	[ "$want_err" = ANY ] || [ "$err" = "$want_err" ] || fail "$label: expected stderr '$want_err', got '$err'"
}

# holds <label> <file> <expected content>: the file's bytes, with a final newline.
holds() {
	printf '%s\n' "$3" > "$tmp/want"
	if [ "$crok" = 1 ]; then tr -d '\r' < "$2" > "$tmp/got"; else cp "$2" "$tmp/got"; fi
	cmp -s "$tmp/got" "$tmp/want" || fail "$1: $2 is not as expected"
}

# gh_log <label> <expected record>: what the stub was called with since the last check.
gh_log() {
	printf '%s' "$2" > "$tmp/want"
	if [ -n "$2" ]; then printf '\n' >> "$tmp/want"; fi
	cmp -s "$GH_LOG" "$tmp/want" || fail "$1: gh was called with '$(cat "$GH_LOG")', expected '$2'"
	: > "$GH_LOG"
}

# bs <path>: the path with backslashes, as a Windows session writes it.
bs() {
	if command -v cygpath > /dev/null 2>&1; then
		cygpath -w "$1"
	else
		printf '%s' "$1" | tr / '\\'
	fi
}

# fwd <path>: the same path with forward slashes, which is how a script reports a path it was given with backslashes.
fwd() {
	if command -v cygpath > /dev/null 2>&1; then
		cygpath -m "$1"
	else
		printf '%s' "$1"
	fi
}

# ---------------------------------------------------------------------------
# A refused call exits 120 with one line on stderr, and nothing reaches gh.
u=forge:
run "no arguments" 120 "" "$u usage: forge.sh partial-clone | flagged | gh-hosts | pr-field | collisions | pr-hash | review-comments | issue | parent, then its arguments"
run "unknown subcommand" 120 "" "$u usage: unknown subcommand 'tree-size'" tree-size a b
run "partial-clone without its argument" 120 "" "$u usage: partial-clone takes 1 argument(s), no sink" partial-clone
run "partial-clone with two" 120 "" "$u usage: partial-clone takes 1 argument(s), no sink" partial-clone a b
run "flagged without its argument" 120 "" "$u usage: flagged takes 1 argument(s), no sink" flagged
run "flagged with a sink word" 120 "" "$u usage: flagged takes 1 argument(s), no sink" flagged a print
run "gh-hosts with a sink word" 120 "" "$u usage: gh-hosts takes 1 argument(s), no sink" gh-hosts github.com print
run "pr-field with one" 120 "" "$u usage: pr-field takes 2 argument(s), no sink" pr-field "$tmp/pr.json"
run "pr-field of a field not in the list" 120 "" "$u usage: unknown field 'body'" pr-field "$tmp/pr.json" body
run "pr-field of a field with a dot" 120 "" "$u usage: unknown field '.title'" pr-field "$tmp/pr.json" .title
run "pr-hash without a sink" 120 "" "$u usage: pr-hash takes 1 argument(s) and a sink: file <path>, append <path>, hash, null or print" pr-hash "$tmp/pr.json"
run "an unknown sink" 120 "" "$u usage: unknown sink 'stdout': file <path>, append <path>, hash, null or print" pr-hash "$tmp/pr.json" stdout
run "file without a path" 120 "" "$u usage: the sink file takes one path" pr-hash "$tmp/pr.json" file
run "file with two paths" 120 "" "$u usage: the sink file takes one path" pr-hash "$tmp/pr.json" file a b
run "hash with a word after it" 120 "" "$u usage: the sink hash takes no word after it" pr-hash "$tmp/pr.json" hash x
run "an empty argument" 120 "" "$u usage: an argument is empty" issue github.com "" r 7 print
run "an empty sink path" 120 "" "$u usage: an argument is empty" pr-hash "$tmp/pr.json" file ""
run "a line break in an argument" 120 "" "$u usage: an argument holds a line break" issue github.com "o
x" r 7 print
run "a host that starts with a dash" 120 "" "$u usage: the host holds a character outside letters, digits and ._:- or starts with -" issue -R o r 7 print
run "a host with a slash" 120 "" "$u usage: the host holds a character outside letters, digits and ._:- or starts with -" gh-hosts github.com/x
run "an owner with a blank" 120 "" "$u usage: the owner holds a character outside letters, digits and ._:- or starts with -" parent github.com "o x" r 7 print
run "a repo that starts with a dash" 120 "" "$u usage: the repo holds a character outside letters, digits and ._:- or starts with -" review-comments github.com o -r 7 print
run "a number that is not digits" 120 "" "$u usage: the number is not digits" issue github.com o r 7a print
gh_log "no usage error reached gh" ""

# ---------------------------------------------------------------------------
# partial-clone: git's own status. A folder with a space, and the same with backslashes.
repo="$tmp/re po"
git init -q "$repo"
run "partial-clone of a repository that is not partial" 1 "" "" partial-clone "$repo"
git -C "$repo" config remote.origin.promisor true
git -C "$repo" config extensions.partialclone origin
want="remote.origin.promisor true
extensions.partialclone origin"
run "partial-clone" 0 "$want" "" partial-clone "$repo"
run "partial-clone with backslashes" 0 "$want" "" partial-clone "$(bs "$repo")"
run "partial-clone of a folder that is not there" 128 "" ANY partial-clone "$tmp/no such repo"
# A promisor key counts only when git reads it as true, or cannot read it as a boolean; a
# partial clone filter counts whatever the promisor value.
pc="$tmp/pc repo"
git init -q "$pc"
git -C "$pc" config remote.origin.promisor false
run "partial-clone of a promisor key that is false" 1 "" "" partial-clone "$pc"
git -C "$pc" config remote.origin.partialclonefilter blob:none
run "partial-clone of a filter with a promisor key that is false" 0 "remote.origin.partialclonefilter blob:none" "" partial-clone "$pc"
pc="$tmp/pc yes"
git init -q "$pc"
git -C "$pc" config remote.origin.promisor yes
run "partial-clone of a promisor key that is yes" 0 "remote.origin.promisor true" "" partial-clone "$pc"
pc="$tmp/pc maybe"
git init -q "$pc"
git -C "$pc" config remote.origin.promisor maybe
run "partial-clone of a promisor key that is not a boolean" 0 "" ANY partial-clone "$pc"

# ---------------------------------------------------------------------------
# flagged: the count of paths ls-files -v tags S, h or s, and git's status on a failure.
fr="$tmp/fl repo"
git init -q "$fr"
printf 'a\n' > "$fr/a.txt"
printf 'b\n' > "$fr/b.txt"
printf 'c\n' > "$fr/c.txt"
git -C "$fr" add a.txt b.txt c.txt
git -C "$fr" -c user.name=t -c user.email=t@example.com commit -qm init
run "flagged of a repository with none" 0 0 "" flagged "$fr"
git -C "$fr" update-index --skip-worktree a.txt
run "flagged of a skip-worktree path" 0 1 "" flagged "$fr"
git -C "$fr" update-index --assume-unchanged b.txt
git -C "$fr" update-index --skip-worktree --assume-unchanged c.txt
run "flagged of the three tags" 0 3 "" flagged "$fr"
run "flagged with backslashes" 0 3 "" flagged "$(bs "$fr")"
run "flagged of a folder that is not there" 128 "" ANY flagged "$tmp/no such repo"
printf '%s\n' "touch '$tmp/fsmonitor-ran'" 'exit 1' > "$tmp/fsmonitor.sh"
git -C "$fr" config core.fsmonitor "sh '$tmp/fsmonitor.sh'"
run "flagged with a configured fsmonitor hook" 0 3 "" flagged "$fr"
[ ! -e "$tmp/fsmonitor-ran" ] || fail "flagged: the fsmonitor hook ran"
git -C "$fr" config --unset core.fsmonitor

# ---------------------------------------------------------------------------
# gh-hosts: gh's number with the CR stripped, gh's status and stderr otherwise.
run "gh-hosts" 0 1 "" gh-hosts github.com
[ "$(sh "$fs" gh-hosts github.com | od -An -c | tr -d ' \n')" = '1\n' ] || fail "gh-hosts: the output is not 1 and a line feed"
gh_log "gh-hosts" "gh [auth] [status] [--json] [hosts] [--hostname] [github.com] [--jq] [.hosts | length]
gh [auth] [status] [--json] [hosts] [--hostname] [github.com] [--jq] [.hosts | length]"
GH_EXIT=4
run "gh-hosts when gh fails" 4 "" "gh: stub failure" gh-hosts ghe.example.com:8443
GH_EXIT=0
gh_log "gh-hosts failing" "gh [auth] [status] [--json] [hosts] [--hostname] [ghe.example.com:8443] [--jq] [.hosts | length]"

# ---------------------------------------------------------------------------
# pr-field: each field of a gh pr view file, the CR stripped, jq's status on a bad file.
mkdir "$tmp/p r"
printf '%s\n' '{"headRefOid":"abc123","headRefName":"feat/x","baseRefName":"main","baseRefOid":"def456","url":"https://github.com/o/r/pull/5","number":5,"state":"OPEN","title":"T\r"}' > "$tmp/p r/pr.json"
run "pr-field headRefOid" 0 abc123 "" pr-field "$tmp/p r/pr.json" headRefOid
run "pr-field headRefName" 0 feat/x "" pr-field "$tmp/p r/pr.json" headRefName
run "pr-field baseRefName" 0 main "" pr-field "$tmp/p r/pr.json" baseRefName
run "pr-field baseRefOid" 0 def456 "" pr-field "$tmp/p r/pr.json" baseRefOid
run "pr-field url" 0 https://github.com/o/r/pull/5 "" pr-field "$tmp/p r/pr.json" url
run "pr-field number" 0 5 "" pr-field "$tmp/p r/pr.json" number
run "pr-field state" 0 OPEN "" pr-field "$tmp/p r/pr.json" state
run "pr-field title with a CR in the value" 0 T "" pr-field "$tmp/p r/pr.json" title
run "pr-field with backslashes" 0 abc123 "" pr-field "$(bs "$tmp/p r/pr.json")" headRefOid
printf '%s\n' '{"state":"MERGED","mergeCommit":{"oid":"m789"}}' > "$tmp/p r/merged.json"
printf '%s\n' '{"state":"OPEN","mergeCommit":null}' > "$tmp/p r/open-pr.json"
run "pr-field mergeCommit of a merged pull request" 0 m789 "" pr-field "$tmp/p r/merged.json" mergeCommit
run "pr-field mergeCommit when it is null" 0 "" "" pr-field "$tmp/p r/open-pr.json" mergeCommit
run "pr-field mergeCommit when the file has none" 0 "" "" pr-field "$tmp/p r/pr.json" mergeCommit
run "pr-field of a file that is not there" 2 "" ANY pr-field "$tmp/p r/none.json" url
printf '%s\n' '{"url":' > "$tmp/bad.json"
run "pr-field of a file that is not JSON" 5 "" ANY pr-field "$tmp/bad.json" url

# ---------------------------------------------------------------------------
# pr-hash: the projection of pr.json, to each sink.
printf '%s\n' '{"number":5,"url":"https://github.com/o/r/pull/5","title":"T","body":"B","state":"OPEN","headRefName":"feat/x","baseRefName":"main","headRefOid":"abc","closingIssuesReferences":[{"number":3,"url":"https://github.com/o/r/issues/3","id":"I1"}],"reviews":[{"author":{"login":"al"},"state":"APPROVED","body":"ok","submittedAt":"2026-01-02T00:00:00Z","id":"R1"}],"comments":[{"author":{"login":"bo"},"body":"hi","createdAt":"2026-01-03T00:00:00Z","id":"C1"}]}' > "$tmp/p r/pr2.json"
hashed='{
  "number": 5,
  "url": "https://github.com/o/r/pull/5",
  "title": "T",
  "body": "B",
  "state": "OPEN",
  "headRefName": "feat/x",
  "baseRefName": "main",
  "closingIssuesReferences": [
    {
      "number": 3,
      "url": "https://github.com/o/r/issues/3"
    }
  ],
  "reviews": [
    {
      "author": "al",
      "state": "APPROVED",
      "body": "ok",
      "submittedAt": "2026-01-02T00:00:00Z"
    }
  ],
  "comments": [
    {
      "author": "bo",
      "body": "hi",
      "createdAt": "2026-01-03T00:00:00Z"
    }
  ]
}'
crok=1
run "pr-hash print" 0 "$hashed" "" pr-hash "$tmp/p r/pr2.json" print
run "pr-hash null" 0 "" "" pr-hash "$tmp/p r/pr2.json" null
run "pr-hash file" 0 "" "" pr-hash "$tmp/p r/pr2.json" file "$tmp/o u t/forge/pr.hash.json"
holds "pr-hash file" "$tmp/o u t/forge/pr.hash.json" "$hashed"
run "pr-hash file with backslashes" 0 "" "" pr-hash "$(bs "$tmp/p r/pr2.json")" file "$(bs "$tmp/back/slash dir/pr.hash.json")"
holds "pr-hash file with backslashes" "$tmp/back/slash dir/pr.hash.json" "$hashed"
run "pr-hash append" 0 "" "" pr-hash "$tmp/p r/pr2.json" append "$tmp/app/pr.log"
run "pr-hash append again" 0 "" "" pr-hash "$tmp/p r/pr2.json" append "$tmp/app/pr.log"
{ printf '%s\n' "$hashed"; printf '%s\n' "$hashed"; } > "$tmp/want2"
tr -d '\r' < "$tmp/app/pr.log" > "$tmp/got"
cmp -s "$tmp/got" "$tmp/want2" || fail "pr-hash append: the file is not two copies"
[ "$(ls -A "$tmp/o u t/forge")" = pr.hash.json ] || fail "pr-hash file: a temporary file is left"
# The hash is of the bytes jq wrote, with LF or, as jq on Windows, CRLF line ends: one of two literals.
if out=$(sh "$fs" pr-hash "$tmp/p r/pr2.json" hash 2> "$tmp/err"); then st=0; else st=$?; fi
[ "$st" = 0 ] || fail "pr-hash hash: expected exit 0, got $st"
case $out in
73c7260bf37041be7fa043bdc8e14b2ba36b9e24 | 96f823664466e1567f7ad691860f34fa12240408) ;;
*) fail "pr-hash hash: got '$out'" ;;
esac
crok=0
run "pr-hash of a file that is not there, to a file" 2 "" ANY pr-hash "$tmp/none.json" file "$tmp/failed/pr.hash.json"
[ -f "$tmp/failed/pr.hash.json" ] && [ ! -s "$tmp/failed/pr.hash.json" ] || fail "pr-hash failed: the file is not left empty"
[ "$(ls -A "$tmp/failed")" = pr.hash.json ] || fail "pr-hash failed: a temporary file is left"
run "pr-hash of a file that is not there, hash" 2 "" ANY pr-hash "$tmp/none.json" hash
run "pr-hash of a file that is not there, append" 2 "" ANY pr-hash "$tmp/none.json" append "$tmp/failed/append.log"
[ -f "$tmp/failed/append.log" ] && [ ! -s "$tmp/failed/append.log" ] || fail "pr-hash failed: the appended file is not left empty"

# ---------------------------------------------------------------------------
# review-comments, issue and parent: what is asked of gh, and what each filter makes of
# a sample of gh's output.
run "review-comments print" 0 '{"stub":"api"}' "" review-comments github.com o r 5 print
gh_log "review-comments" "gh [api] [--hostname] [github.com] [--paginate] [repos/o/r/pulls/5/comments] [--jq] [.[] | {id, path, line, original_line, commit_id, body, user: .user.login, created_at, updated_at, in_reply_to_id}]"
got=$(printf '%s' '[{"id":1,"path":"a b.js","line":2,"original_line":2,"commit_id":"c","body":"b","user":{"login":"al"},"created_at":"x","updated_at":"y","in_reply_to_id":null,"extra":1}]' | jq -c "$(cat "$GH_JQ")" | tr -d '\r')
[ "$got" = '{"id":1,"path":"a b.js","line":2,"original_line":2,"commit_id":"c","body":"b","user":"al","created_at":"x","updated_at":"y","in_reply_to_id":null}' ] || fail "review-comments: the filter made '$got'"

run "issue print" 0 '{"stub":"issue"}' "" issue github.com o r 7 print
gh_log "issue" "gh [issue] [view] [7] [-R] [github.com/o/r] [--json] [number,url,title,body,state,labels,comments,closedByPullRequestsReferences] [--jq] [{number,url,title,body,state,labels: [.labels[].name], closed_by: [.closedByPullRequestsReferences[] | {number, url}], comments: [.comments[] | {author: .author.login, body, createdAt}]}]"
got=$(printf '%s' '{"number":7,"url":"https://h/o/r/issues/7","title":"T","body":"B","state":"OPEN","labels":[{"name":"bug"},{"name":"x"}],"comments":[{"author":{"login":"al"},"body":"c1","createdAt":"2026-01-01T00:00:00Z","id":1}],"closedByPullRequestsReferences":[{"number":9,"url":"https://h/o/r/pull/9","id":2}]}' | jq -c "$(cat "$GH_JQ")" | tr -d '\r')
[ "$got" = '{"number":7,"url":"https://h/o/r/issues/7","title":"T","body":"B","state":"OPEN","labels":["bug","x"],"closed_by":[{"number":9,"url":"https://h/o/r/pull/9"}],"comments":[{"author":"al","body":"c1","createdAt":"2026-01-01T00:00:00Z"}]}' ] || fail "issue: the filter made '$got'"

run "parent print" 0 '{"stub":"api"}' "" parent github.com o r 7 print
gh_log "parent" 'gh [api] [--hostname] [github.com] [graphql] [-f] [query=query($owner: String!, $repo: String!, $n: Int!) { repository(owner: $owner, name: $repo) { issue(number: $n) { parent { number url repository { nameWithOwner } } } } }] [-f] [owner=o] [-f] [repo=r] [-F] [n=7] [--jq] [{parent: (.data.repository.issue.parent | if . then {number, url, repo: .repository.nameWithOwner} else null end)}]'
got=$(printf '%s' '{"data":{"repository":{"issue":{"parent":{"number":3,"url":"https://h/o/r/issues/3","repository":{"nameWithOwner":"o/r"},"id":1}}}}}' | jq -c "$(cat "$GH_JQ")" | tr -d '\r')
[ "$got" = '{"parent":{"number":3,"url":"https://h/o/r/issues/3","repo":"o/r"}}' ] || fail "parent: the filter made '$got'"
got=$(printf '%s' '{"data":{"repository":{"issue":{"parent":null}}}}' | jq -c "$(cat "$GH_JQ")" | tr -d '\r')
[ "$got" = '{"parent":null}' ] || fail "parent without a parent: the filter made '$got'"

# Each sink, on a host with a port, and gh's failure passed through.
run "issue file" 0 "" "" issue ghe.example.com:8443 o r 7 file "$tmp/forge dir/7.json"
holds "issue file" "$tmp/forge dir/7.json" '{"stub":"issue"}'
gh_log "issue file" "gh [issue] [view] [7] [-R] [ghe.example.com:8443/o/r] [--json] [number,url,title,body,state,labels,comments,closedByPullRequestsReferences] [--jq] [{number,url,title,body,state,labels: [.labels[].name], closed_by: [.closedByPullRequestsReferences[] | {number, url}], comments: [.comments[] | {author: .author.login, body, createdAt}]}]"
run "issue file with backslashes" 0 "" "" issue github.com o r 8 file "$(bs "$tmp/forge dir/8.json")"
holds "issue file with backslashes" "$tmp/forge dir/8.json" '{"stub":"issue"}'
run "parent append" 0 "" "" parent github.com o r 7 append "$tmp/forge dir/7.parent.json"
run "parent append again" 0 "" "" parent github.com o r 7 append "$tmp/forge dir/7.parent.json"
holds "parent append" "$tmp/forge dir/7.parent.json" '{"stub":"api"}
{"stub":"api"}'
run "review-comments null" 0 "" "" review-comments github.com o r 5 null
run "review-comments hash" 0 2bdcc7ef72f5927dc96f9d7d9c7db18b8fa9e470 "" review-comments github.com o r 5 hash
: > "$GH_LOG"
GH_EXIT=3
run "issue when gh fails, print" 3 "" "gh: stub failure" issue github.com o r 7 print
run "issue when gh fails, hash" 3 "" "gh: stub failure" issue github.com o r 7 hash
run "issue when gh fails, file" 3 "" "gh: stub failure" issue github.com o r 7 file "$tmp/forge dir/failed.json"
run "parent when gh fails, null" 3 "" "gh: stub failure" parent github.com o r 7 null
GH_EXIT=0
: > "$GH_LOG"
[ -f "$tmp/forge dir/failed.json" ] && [ ! -s "$tmp/forge dir/failed.json" ] || fail "issue when gh fails: the file is not left empty"
[ "$(ls -A "$tmp/forge dir" | grep -c '^\.forge')" = 0 ] || fail "issue: a temporary file is left"

# ---------------------------------------------------------------------------
# collisions: the paths file is read one path per line (CR stripped, blank lines left
# out) and handed to collisions.sh beside the script; its status and stderr are kept.
printf '%s\n' '[{"number":1,"url":"https://github.com/o/r/pull/1","changedFiles":1,"files":[{"path":"db/V3__a.sql","changeType":"ADDED"}]},{"number":2,"url":"https://github.com/o/r/pull/2","changedFiles":3,"files":[{"path":"db/V3__a.sql","changeType":"ADDED"},{"path":"db/my dir/V9__s.sql","changeType":"ADDED"},{"path":"README.md","changeType":"MODIFIED"}]}]' > "$tmp/p r/open.json"
printf 'db/V3__a.sql\r\n\r\ndb/my dir/V9__s.sql\r\ndb/V4__b.sql' > "$tmp/p r/paths.txt"
want="collision${tab}db/V3__a.sql${tab}same name${tab}https://github.com/o/r/pull/2${tab}db/V3__a.sql${tab}ADDED
collision${tab}db/my dir/V9__s.sql${tab}same name${tab}https://github.com/o/r/pull/2${tab}db/my dir/V9__s.sql${tab}ADDED"
run "collisions print" 0 "$want" "" collisions "$tmp/p r/open.json" 1 100 "$tmp/p r/paths.txt" print
run "collisions with backslashes" 0 "$want" "" collisions "$(bs "$tmp/p r/open.json")" 1 100 "$(bs "$tmp/p r/paths.txt")" print
run "collisions file" 0 "" "" collisions "$tmp/p r/open.json" 1 100 "$tmp/p r/paths.txt" file "$tmp/col lisions/out.tsv"
holds "collisions file" "$tmp/col lisions/out.tsv" "$want"
run "collisions append with backslashes" 0 "" "" collisions "$tmp/p r/open.json" 1 100 "$tmp/p r/paths.txt" append "$(bs "$tmp/col lisions/more.tsv")"
holds "collisions append" "$tmp/col lisions/more.tsv" "$want"
run "collisions hash" 0 05865db483fcfb7ff63b819f247717b56433654c "" collisions "$tmp/p r/open.json" 1 100 "$tmp/p r/paths.txt" hash
run "collisions null" 0 "" "" collisions "$tmp/p r/open.json" 1 100 "$tmp/p r/paths.txt" null
# A limit the list reaches, and a PR that is not in the list.
run "collisions with the limit reached" 0 "$want
cut-list${tab}2" "" collisions "$tmp/p r/open.json" 1 2 "$tmp/p r/paths.txt" print
printf 'db/V3__a.sql\n' > "$tmp/p r/one.txt"
run "collisions as PR 2" 0 "collision${tab}db/V3__a.sql${tab}same name${tab}https://github.com/o/r/pull/1${tab}db/V3__a.sql${tab}ADDED" "" collisions "$tmp/p r/open.json" 2 100 "$tmp/p r/one.txt" print
sed 's/"changedFiles":3/"changedFiles":5/' "$tmp/p r/open.json" > "$tmp/p r/cut.json"
run "collisions with a cut PR" 0 "$want
cut${tab}https://github.com/o/r/pull/2${tab}3${tab}5" "" collisions "$tmp/p r/cut.json" 1 100 "$tmp/p r/paths.txt" print
# collisions.sh's own refusals keep its status and stderr.
: > "$tmp/p r/empty.txt"
run "collisions of a PR number that is not digits" 2 "" "usage: collisions.sh <open-prs.json> <own PR number> <limit> <new path>..." collisions "$tmp/p r/open.json" x 100 "$tmp/p r/one.txt" print
run "collisions of a limit that is not digits" 2 "" "usage: collisions.sh <open-prs.json> <own PR number> <limit> <new path>..." collisions "$tmp/p r/open.json" 1 -5 "$tmp/p r/one.txt" print
run "collisions with an empty paths file" 2 "" "usage: collisions.sh <open-prs.json> <own PR number> <limit> <new path>..." collisions "$tmp/p r/open.json" 1 100 "$tmp/p r/empty.txt" print
printf '%s\n' '{"not":"a list"}' > "$tmp/p r/obj.json"
run "collisions of a file that is not a list" 2 "" "collisions: $tmp/p r/obj.json is not a pull request list" collisions "$tmp/p r/obj.json" 1 100 "$tmp/p r/one.txt" print
run "collisions of a file that is not a list, with backslashes" 2 "" "collisions: $(fwd "$tmp/p r/obj.json") is not a pull request list" collisions "$(bs "$tmp/p r/obj.json")" 1 100 "$tmp/p r/one.txt" print

# ---------------------------------------------------------------------------
# The script's own path with backslashes: collisions.sh is found beside it.
if command -v cygpath > /dev/null 2>&1; then
	if out=$(sh "$(cygpath -w "$fs")" collisions "$tmp/p r/open.json" 1 100 "$tmp/p r/paths.txt" print 2> "$tmp/err"); then st=0; else st=$?; fi
	[ "$st" = 0 ] || fail "the script's path with backslashes: expected exit 0, got $st: $(cat "$tmp/err")"
	[ "$out" = "$want" ] || fail "the script's path with backslashes: got '$out'"
fi

# ---------------------------------------------------------------------------
# Exit 121: the script's own IO failure, with nothing asked of gh or collisions.sh.
: > "$tmp/a file"
run "a sink folder under a file" 121 "" "$u cannot make the folder: $tmp/a file/sub" issue github.com o r 7 file "$tmp/a file/sub/7.json"
run "an append folder under a file" 121 "" "$u cannot make the folder: $tmp/a file" parent github.com o r 7 append "$tmp/a file/7.json"
mkdir "$tmp/a dir"
run "a sink that is a folder" 121 "" "$u cannot write: $tmp/a dir" issue github.com o r 7 file "$tmp/a dir"
run "an append that is a folder" 121 "" "$u cannot write: $tmp/a dir" pr-hash "$tmp/p r/pr2.json" append "$tmp/a dir"
run "a paths file that is not there" 121 "" "$u cannot read the paths file: $tmp/p r/none.txt" collisions "$tmp/p r/open.json" 1 100 "$tmp/p r/none.txt" print
run "a paths file that is a folder" 121 "" "$u cannot read the paths file: $tmp/a dir" collisions "$tmp/p r/open.json" 1 100 "$tmp/a dir" print
run "a paths file given with backslashes, not there" 121 "" "$u cannot read the paths file: $(fwd "$tmp/p r/none.txt")" collisions "$tmp/p r/open.json" 1 100 "$(bs "$tmp/p r/none.txt")" print
gh_log "no IO failure reached gh" ""

# An append that cannot be written: the check before the run reports it (skipped where a
# read-only file is still writable, as for root).
: > "$tmp/ro.log"
chmod 444 "$tmp/ro.log"
if ! ( true >> "$tmp/ro.log" ) 2> /dev/null; then
	run "an append to a file that cannot be written" 121 "" "$u cannot write: $tmp/ro.log" parent github.com o r 7 append "$tmp/ro.log"
	gh_log "an append that cannot be written" ""
fi
chmod 644 "$tmp/ro.log"

# A signal ends the script with 128 plus its number, and the temporary file is gone. The
# stub sends it to the script while the program runs. A shell cannot trap a signal that
# was ignored when it started (under nohup, or in the background of a non-interactive
# shell), so each signal is probed first and its case is left out when it is ignored.
mkdir "$tmp/sig dir"
for sig in HUP:129 INT:130 TERM:143; do
	if sh -c "trap 'exit 7' ${sig%:*}; kill -${sig%:*} \$\$; exit 0" 2> /dev/null; then probe=0; else probe=$?; fi
	[ "$probe" = 7 ] || continue
	GH_SIG=${sig%:*}
	run "issue ended by ${sig%:*}" "${sig#*:}" "" "" issue github.com o r 7 file "$tmp/sig dir/${sig%:*}.json"
	GH_SIG=
	[ -z "$(ls -A "$tmp/sig dir")" ] || fail "issue ended by ${sig%:*}: $(ls -A "$tmp/sig dir") is left"
done
: > "$GH_LOG"

# A relative path that starts with a dash is not read as an option.
mkdir "$tmp/dash"
cp "$tmp/p r/pr.json" "$tmp/dash/-pr.json"
cp "$tmp/p r/pr2.json" "$tmp/dash/-pr2.json"
cp "$tmp/p r/open.json" "$tmp/dash/-open.json"
cp "$tmp/p r/paths.txt" "$tmp/dash/-paths.txt"
rundir=$tmp/dash
run "pr-field of a path that starts with a dash" 0 abc123 "" pr-field -pr.json headRefOid
crok=1
run "pr-hash of a path that starts with a dash" 0 "$hashed" "" pr-hash -pr2.json print
crok=0
run "issue to a path that starts with a dash" 0 "" "" issue github.com o r 7 file -out/7.json
holds "issue to a path that starts with a dash" "$tmp/dash/-out/7.json" '{"stub":"issue"}'
run "parent appended to a path that starts with a dash" 0 "" "" parent github.com o r 7 append -app/7.json
holds "parent appended to a path that starts with a dash" "$tmp/dash/-app/7.json" '{"stub":"api"}'
run "collisions of paths that start with a dash" 0 "" "" collisions -open.json 1 100 -paths.txt file -col/out.tsv
holds "collisions of paths that start with a dash" "$tmp/dash/-col/out.tsv" "$want"
rundir=.
: > "$GH_LOG"

if [ "$fails" -ne 0 ]; then
	exit 1
fi
echo "forge test: ok"
