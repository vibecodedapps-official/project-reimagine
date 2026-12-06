#!/bin/sh
# stage.sh: tests for scripts/stage.sh.
#
# Usage: sh tests/audit/stage.sh
#
# Runs every subcommand on run directories in a temp folder (the folder names hold a space)
# and compares stdout, exit code, stderr and each file written with a literal. Each
# subcommand has its normal case, a call with backslashes in its paths, the exits of its
# own (1, 120, 121), and the lines that end in CR where the script keeps or strips them.
# Stand-ins on PATH replace what the suite does not own where a case needs a value the real
# tool cannot give: od (the random token), sha256sum (a result that is not 64 hex) and comm
# (a failure).
#
# Prints one line per mismatch and `stage test: ok` on success; exits 1 on any
# mismatch.
set -u

root=$(cd "$(dirname "$0")/../.." && pwd)
ss=$root/plugins/audit/scripts/stage.sh

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
oldpath=$PATH

fails=0
fail() {
	echo "stage test: $*"
	fails=$((fails + 1))
}

nl='
'

# run <label> <expected exit> <expected stdout> <expected stderr> <args...>
run() {
	label=$1
	want_st=$2
	want_out=$3
	want_err=$4
	shift 4
	if out=$(sh "$ss" "$@" 2> "$tmp/err"); then st=0; else st=$?; fi
	err=$(cat "$tmp/err")
	[ "$st" = "$want_st" ] || fail "$label: expected exit $want_st, got $st"
	[ "$out" = "$want_out" ] || fail "$label: expected stdout '$want_out', got '$out'"
	[ "$err" = "$want_err" ] || fail "$label: expected stderr '$want_err', got '$err'"
}

# put <file> <printf format>: a file with exactly those bytes, parents made.
put() {
	mkdir -p "$(dirname "$1")"
	printf -- "$2" > "$1"
}

# is <label> <file> <printf format>: the file's bytes are exactly those.
is() {
	printf -- "$3" > "$tmp/want"
	cmp -s "$2" "$tmp/want" || fail "$1: $2 is not as expected"
}

# holds <label> <file> <expected content>: the file's bytes, with a final newline.
holds() {
	printf '%s\n' "$3" > "$tmp/want"
	cmp -s "$2" "$tmp/want" || fail "$1: $2 is not as expected"
}

# nocr <label> <file> <printf format>: the file's bytes without any CR are exactly those; a
# platform's awk may or may not keep a CR it read, the line it replaced is what is checked.
nocr() {
	printf -- "$3" > "$tmp/want"
	tr -d '\r' < "$2" > "$tmp/got"
	cmp -s "$tmp/got" "$tmp/want" || fail "$1: $2 is not as expected"
}

# absent <label> <path>
absent() {
	[ ! -e "$2" ] || fail "$1: $2 exists"
}

# clean <label> <dir>: no temporary file and no request.new or request-<k>.new is left under
# the folder.
clean() {
	left=$(find "$2" \( -name '*.tmp.[0-9]*' -o -name 'request*.new' \) | wc -l)
	[ "$left" -eq 0 ] || fail "$1: a temporary file is left"
}

# bs <path>: the path as a Windows session may write it, with backslashes.
bs() {
	if command -v cygpath > /dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1" | tr '/' '\\'; fi
}

# newrun: a fresh run directory in d, its name holding a space.
nr=0
newrun() {
	nr=$((nr + 1))
	d="$tmp/c$nr/run dir"
	mkdir -p "$d"
}

# shim <folder name> <program> <body>: a stand-in program in its own folder; using puts
# the folder first on PATH, nousing takes it off.
shim() {
	mkdir -p "$tmp/shim-$1"
	printf '#!/bin/sh\n%s\n' "$3" > "$tmp/shim-$1/$2"
	chmod +x "$tmp/shim-$1/$2"
}
using() { PATH=$tmp/shim-$1:$oldpath; }
nousing() { PATH=$oldpath; }
shim od-good od 'echo " 0a 1b 2c 3d 4e 5f 60 71"'
shim od-bad od 'echo " zz"'
shim sha-junk sha256sum 'echo "xyz  -"'
shim sha-short sha256sum 'echo "5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be0  -"'
shim comm-bad comm 'echo comm-oops >&2; exit 7'

# ---------------------------------------------------------------------------
# The script itself.
run "no subcommand" 120 "" "stage: usage: <subcommand> <arguments>"
run "unknown subcommand" 120 "" "stage: usage: unknown subcommand: bogus" bogus
newrun
put "$d/report.md" 'revision: sha256:old\nhello\n'
put "$d/2026-10-24-0912-app-1/report.md" 'revision: sha256:old\nhello\n'
run "an argument that starts with a dash" 120 "" "stage: usage: an argument starts with a dash: -x" revision-of -x
run "an argument that starts with a dash, after a path" 120 "" "stage: usage: an argument starts with a dash: -n" revision-of "$d/report.md" -n
run "a dash inside an argument is no dash" 0 "5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03" "" revision-of "$d/2026-10-24-0912-app-1/report.md"
if command -v cygpath > /dev/null 2>&1; then
	newrun
	put "$d/report.md" 'revision: sha256:old\nhello\n'
	win=$(cygpath -w "$ss")
	if out=$(sh "$win" revision-of "$(bs "$d/report.md")" 2> "$tmp/err"); then st=0; else st=$?; fi
	[ "$st" = 0 ] && [ "$out" = 5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03 ] ||
		fail "the script's own path with backslashes: exit $st, stdout '$out', stderr '$(cat "$tmp/err")'"
fi

# ---------------------------------------------------------------------------
# sentinel
newrun
put "$d/ledger/5.md" '## X1\nbody\n'
put "$d/notes/a b.md" 'a\r\nb'
using od-good
run "sentinel" 0 "audit-sentinel: ledger/5.md 0a1b2c3d4e5f6071" "" sentinel "$d" ledger/5.md
is "sentinel copy" "$d/second-opinion/inputs/ledger/5.md" 'audit-sentinel: ledger/5.md 0a1b2c3d4e5f6071\n## X1\nbody\n'
is "sentinel leaves the original" "$d/ledger/5.md" '## X1\nbody\n'
run "sentinel, backslashes and a space, bytes kept" 0 "audit-sentinel: notes/a b.md 0a1b2c3d4e5f6071" "" sentinel "$(bs "$d")" 'notes\a b.md'
is "sentinel copy with CR and no final newline" "$d/second-opinion/inputs/notes/a b.md" 'audit-sentinel: notes/a b.md 0a1b2c3d4e5f6071\na\r\nb'
is "sentinels.txt" "$d/tmp/sentinels.txt" 'audit-sentinel: ledger/5.md 0a1b2c3d4e5f6071\naudit-sentinel: notes/a b.md 0a1b2c3d4e5f6071\n'
clean "sentinel" "$d"
nousing
put "$tmp/plain/run/claims.md" 'c\n'
out=$(sh "$ss" sentinel "$tmp/plain/run" claims.md)
case $out in
"audit-sentinel: claims.md "????????????????) tok=${out##* } ;;
*)
	tok=zz
	fail "sentinel with the real od: got '$out'"
	;;
esac
case $tok in *[!0-9a-f]*) fail "sentinel with the real od: token '$tok' is not hex" ;; esac
out2=$(sh "$ss" sentinel "$tmp/plain/run" claims.md)
[ "$out" != "$out2" ] || fail "sentinel: two copies got the same token"
using od-bad
newrun
put "$d/claims.md" 'c\n'
run "sentinel, token not hex" 1 "" "stage: token is not 16 hex characters: zz" sentinel "$d" claims.md
absent "sentinel, token not hex" "$d/second-opinion"
absent "sentinel, token not hex" "$d/tmp/sentinels.txt"
nousing
run "sentinel, no arguments" 120 "" "stage: usage: sentinel <run dir> <run-relative path>" sentinel
run "sentinel, one argument" 120 "" "stage: usage: sentinel <run dir> <run-relative path>" sentinel "$d"
run "sentinel, parent component" 120 "" "stage: usage: not a run-relative path: ../claims.md" sentinel "$d" ../claims.md
run "sentinel, inner parent component" 120 "" "stage: usage: not a run-relative path: a/../claims.md" sentinel "$d" a/../claims.md
run "sentinel, absolute path" 120 "" "stage: usage: not a run-relative path: /claims.md" sentinel "$d" /claims.md
run "sentinel, drive path" 120 "" "stage: usage: not a run-relative path: C:/claims.md" sentinel "$d" C:/claims.md
run "sentinel, input missing" 121 "" "stage: cannot read: $d/nope.md" sentinel "$d" nope.md
put "$d/second-opinion/inputs" 'x'
run "sentinel, the copy cannot be made" 121 "" "stage: cannot make folder: $d/second-opinion/inputs" sentinel "$d" claims.md

# ---------------------------------------------------------------------------
# batches
newrun
awk 'BEGIN { for (i = 1; i <= 130; i++) printf "app-F%03d\n", i }' > "$tmp/ids130"
mkdir -p "$d/ledger"
cp "$tmp/ids130" "$d/ledger/mandatory.txt"
run "batches, 130 ids" 0 "3" "" batches "$d"
[ "$(wc -l < "$d/second-opinion/batch-1.txt" | tr -d ' ')" = 60 ] || fail "batches: batch 1 is not 60 lines"
[ "$(head -n 1 "$d/second-opinion/batch-1.txt")" = app-F001 ] || fail "batches: batch 1 does not start at app-F001"
[ "$(tail -n 1 "$d/second-opinion/batch-1.txt")" = app-F060 ] || fail "batches: batch 1 does not end at app-F060"
[ "$(head -n 1 "$d/second-opinion/batch-2.txt")" = app-F061 ] || fail "batches: batch 2 does not start at app-F061"
[ "$(tail -n 1 "$d/second-opinion/batch-2.txt")" = app-F120 ] || fail "batches: batch 2 does not end at app-F120"
[ "$(wc -l < "$d/second-opinion/batch-3.txt" | tr -d ' ')" = 10 ] || fail "batches: batch 3 is not 10 lines"
[ "$(head -n 1 "$d/second-opinion/batch-3.txt")" = app-F121 ] || fail "batches: batch 3 does not start at app-F121"
[ "$(tail -n 1 "$d/second-opinion/batch-3.txt")" = app-F130 ] || fail "batches: batch 3 does not end at app-F130"
absent "batches" "$d/second-opinion/batch-4.txt"
newrun
put "$d/ledger/mandatory.txt" 'app-F1\napp-F2\napp-F3\n'
run "batches, three ids, backslashes" 0 "1" "" batches "$(bs "$d")"
holds "batches, one batch" "$d/second-opinion/batch-1.txt" 'app-F1
app-F2
app-F3'
newrun
put "$d/ledger/mandatory.txt" ''
run "batches, no id" 0 "0" "" batches "$d"
run "batches, no argument" 120 "" "stage: usage: batches <run dir>" batches
run "batches, two arguments" 120 "" "stage: usage: batches <run dir>" batches "$d" x
run "batches, no mandatory file" 121 "" "stage: cannot read: $tmp/none/ledger/mandatory.txt" batches "$tmp/none"

# ---------------------------------------------------------------------------
# fill-ids
newrun
put "$d/second-opinion/batch-2.txt" 'app-F061\napp-F062\napp-F063\n'
put "$d/request-2.md" 'intro\nAsk 1: for these ids: IDS-BATCH-2\nAsk 2: for these ids: IDS-BATCH-2 now\nIDS-BATCH-3 stays\n'
run "fill-ids" 0 "" "" fill-ids "$d" 2 "$d/request-2.md"
holds "fill-ids" "$d/request-2.md" 'intro
Ask 1: for these ids: app-F061, app-F062, app-F063
Ask 2: for these ids: app-F061, app-F062, app-F063 now
IDS-BATCH-3 stays'
clean "fill-ids" "$d"
put "$d/second-opinion/batch-1.txt" 'app-F001\n'
put "$d/request.md" 'for these ids: IDS-BATCH-1\n'
run "fill-ids, backslashes, one id" 0 "" "" fill-ids "$(bs "$d")" 1 "$(bs "$d/request.md")"
is "fill-ids, one id" "$d/request.md" 'for these ids: app-F001\n'
put "$d/request.md" 'for every such finding\n'
run "fill-ids, no placeholder" 1 "" "stage: no IDS-BATCH-1 line in $d/request.md, or no id in $d/second-opinion/batch-1.txt" fill-ids "$d" 1 "$d/request.md"
is "fill-ids, no placeholder leaves the request" "$d/request.md" 'for every such finding\n'
clean "fill-ids, no placeholder" "$d"
put "$d/second-opinion/batch-4.txt" ''
put "$d/request.md" 'for these ids: IDS-BATCH-4\n'
run "fill-ids, no id" 1 "" "stage: no IDS-BATCH-4 line in $d/request.md, or no id in $d/second-opinion/batch-4.txt" fill-ids "$d" 4 "$d/request.md"
is "fill-ids, no id leaves the request" "$d/request.md" 'for these ids: IDS-BATCH-4\n'
clean "fill-ids, no id" "$d"
run "fill-ids, two arguments" 120 "" "stage: usage: fill-ids <run dir> <k> <request file>" fill-ids "$d" 1
run "fill-ids, k not a number" 120 "" "stage: usage: not a number: x" fill-ids "$d" x "$d/request.md"
run "fill-ids, no batch file" 121 "" "stage: cannot read: $d/second-opinion/batch-9.txt" fill-ids "$d" 9 "$d/request.md"
run "fill-ids, no request file" 121 "" "stage: cannot read: $d/none.md" fill-ids "$d" 1 "$d/none.md"
newrun
put "$d/second-opinion/batch-2.txt" 'app-F061\n'
put "$d/request-2.md" 'for these ids: IDS-BATCH-2\n'
put "$d/tmp/request.new" 'another fill\n'
put "$d/tmp/request-3.new" 'batch 3 fill\n'
run "fill-ids beside other fills" 0 "" "" fill-ids "$d" 2 "$d/request-2.md"
is "fill-ids beside other fills" "$d/request-2.md" 'for these ids: app-F061\n'
is "fill-ids leaves another fill's request.new" "$d/tmp/request.new" 'another fill\n'
is "fill-ids leaves batch 3's file" "$d/tmp/request-3.new" 'batch 3 fill\n'
absent "fill-ids leaves no file of its own" "$d/tmp/request-2.new"

# ---------------------------------------------------------------------------
# ack
newrun
put "$d/tmp/sentinels.txt" 'audit-sentinel: ledger/5.md 0a1b2c3d4e5f6071\naudit-sentinel: claims.md 1111222233334444\n'
put "$d/out.md" '- acknowledged: audit-sentinel: ledger/5.md 0a1b2c3d4e5f6071\n- acknowledged: audit-sentinel: claims.md 1111222233334444\nstatus: complete\n'
run "ack, all acknowledged" 0 "unacknowledged 0${nl}not-read 0" "" ack "$d" 1 "$d/out.md"
is "ack, nothing unacknowledged" "$d/tmp/unack-1.txt" ''
put "$d/out2.md" 'audit-sentinel: ledger/5.md 0a1b2c3d4e5f6071\nstatus: complete\n'
run "ack, backslashes, one input missed" 1 "unacknowledged 1${nl}not-read 0" "" ack "$(bs "$d")" 2 "$(bs "$d/out2.md")"
is "ack, the missed input" "$d/tmp/unack-2.txt" 'audit-sentinel: claims.md 1111222233334444\n'
put "$d/out3.md" 'audit-sentinel: ledger/5.md 0a1b2c3d4e5f6071\naudit-sentinel: claims.md 1111222233334444\n  not read: second-opinion/inputs/x.md\nnot read: y\nstatus: complete\n'
run "ack, not read lines" 1 "unacknowledged 0${nl}not-read 2" "" ack "$d" 3 "$d/out3.md"
is "ack, nothing unacknowledged beside not read" "$d/tmp/unack-3.txt" ''
put "$d/out4.md" 'nothing here\n'
run "ack, both inputs missed" 1 "unacknowledged 2${nl}not-read 0" "" ack "$d" 4 "$d/out4.md"
is "ack, both missed" "$d/tmp/unack-4.txt" 'audit-sentinel: ledger/5.md 0a1b2c3d4e5f6071\naudit-sentinel: claims.md 1111222233334444\n'
clean "ack" "$d"
run "ack, two arguments" 120 "" "stage: usage: ack <run dir> <k> <output file>" ack "$d" 1
run "ack, k not a number" 120 "" "stage: usage: not a number: x1" ack "$d" x1 "$d/out.md"
run "ack, no sentinels file" 121 "" "stage: cannot read: $tmp/none/tmp/sentinels.txt" ack "$tmp/none" 1 "$d/out.md"
run "ack, no output file" 121 "" "stage: cannot read: $d/none.md" ack "$d" 1 "$d/none.md"

# ---------------------------------------------------------------------------
# batch-missing
newrun
put "$d/second-opinion/batch-1.txt" 'app-F1\napp-F2\napp-F3\napp-F4\n'
put "$d/tmp/missing.txt" 'app-F2\napp-F4\napp-F9\n'
run "batch-missing" 0 "2" "" batch-missing "$d" 1
holds "batch-missing" "$d/tmp/missing-1.txt" 'app-F2
app-F4'
put "$d/second-opinion/batch-2.txt" 'app-F7\napp-F8\n'
run "batch-missing, backslashes, none in common" 0 "0" "" batch-missing "$(bs "$d")" 2
is "batch-missing, none in common" "$d/tmp/missing-2.txt" ''
clean "batch-missing" "$d"
rm -f "$d/tmp/missing-1.txt"
using comm-bad
run "batch-missing, comm fails" 7 "" "comm-oops" batch-missing "$d" 1
nousing
absent "batch-missing, comm fails" "$d/tmp/missing-1.txt"
clean "batch-missing, comm fails" "$d"
run "batch-missing, one argument" 120 "" "stage: usage: batch-missing <run dir> <k>" batch-missing "$d"
run "batch-missing, k not a number" 120 "" "stage: usage: not a number: 1a" batch-missing "$d" 1a
run "batch-missing, no batch file" 121 "" "stage: cannot read: $d/second-opinion/batch-9.txt" batch-missing "$d" 9
newrun
put "$d/second-opinion/batch-1.txt" 'app-F1\n'
run "batch-missing, no missing file" 121 "" "stage: cannot read: $d/tmp/missing.txt" batch-missing "$d" 1

# ---------------------------------------------------------------------------
# additions
newrun
put "$d/ledger/6.md" '## Role\nrole\n'
mkdir -p "$d/second-opinion"
cat > "$d/second-opinion/response.md" << 'EOF'
intro
### X1: First extra
- severity: low
- question: Q1
- label: convention
- evidence: e1

### X2: Second extra
- severity: medium
- origin: model
- evidence: e2
  ```text
### X99: inside a fence
## Not a heading
- origin: quoted
runs:
  ```
  - after the fence
## Merge verdict
verdict
### X3: Third extra
- severity: low
runs:
consumed:
### X4: Fourth extra
- severity: low
status: complete
### Not an addition
EOF
run "additions" 0 "" "" additions "$d"
holds "additions" "$d/ledger/6.md" '## Role
role
### X1: First extra
- origin: second-opinion
- severity: low
- question: Q1
- label: convention
- evidence: e1

### X2: Second extra
- severity: medium
- origin: second-opinion
- evidence: e2
  ```text
### X99: inside a fence
## Not a heading
- origin: quoted
runs:
  ```
  - after the fence
### X3: Third extra
- origin: second-opinion
- severity: low
### X4: Fourth extra
- origin: second-opinion
- severity: low'
clean "additions" "$d"
newrun
put "$d/second-opinion/response.md" '### X5: With CR\r\n- severity: low\r\nstatus: complete\r\n### X6: Open fence\r\n- evidence: x\r\n  ```text\r\ncode\r\n'
run "additions, backslashes, CR lines, a fence left open, no ledger/6.md" 0 "" "" additions "$(bs "$d")"
is "additions, CR stripped and the fence closed" "$d/ledger/6.md" '### X5: With CR\n- origin: second-opinion\n- severity: low\n### X6: Open fence\n- origin: second-opinion\n- evidence: x\n  ```text\ncode\n```\n'
newrun
put "$d/ledger/6.md" '## Role\n'
put "$d/second-opinion/response.md" 'no additions\nstatus: complete\n'
run "additions, none" 0 "" "" additions "$d"
is "additions, none leaves the ledger" "$d/ledger/6.md" '## Role\n'
newrun
put "$d/second-opinion/response.md" '### X7: Seventh\n- severity: low\nruns: kept as body\nruns: none\n### X8: Eighth\n- severity: low\nconsumed: none  \n## Recalibration\nrecal\n### X9: Ninth\n- severity: low\nopened: none\n### X10: Tenth\n- severity: low\nnone refused\n### X11: Eleventh\n- severity: low\nrefused: read a.md\n### X12: Twelfth\n- severity: low\nstatus: complete \t\n'
run "additions, each end line of the parse rules" 0 "" "" additions "$d"
is "additions, each end line of the parse rules" "$d/ledger/6.md" '### X7: Seventh\n- origin: second-opinion\n- severity: low\nruns: kept as body\n### X8: Eighth\n- origin: second-opinion\n- severity: low\n### X9: Ninth\n- origin: second-opinion\n- severity: low\n### X10: Tenth\n- origin: second-opinion\n- severity: low\n### X11: Eleventh\n- origin: second-opinion\n- severity: low\n### X12: Twelfth\n- origin: second-opinion\n- severity: low\n'
run "additions, two arguments" 120 "" "stage: usage: additions <run dir>" additions "$d" x
run "additions, no response" 121 "" "stage: cannot read: $tmp/none/second-opinion/response.md" additions "$tmp/none"

# ---------------------------------------------------------------------------
# missing-positions
newrun
cat > "$d/stages.json.tmp" << 'EOF'
{
  "6": {
    "status": "complete",
    "missing_positions": [],
    "batched": false
  }
}
EOF
mkdir -p "$d/tmp"
printf '%s\n' 'app-F2' 'app-F"4' 'app\F5' '' > "$d/tmp/missing.txt"
put "$d/ledger/mandatory.txt" 'app-F1\napp-F2\n'
run "missing-positions" 0 "" "" missing-positions "$d"
holds "missing-positions" "$d/stages.json.tmp" '{
  "6": {
    "status": "complete",
    "missing_positions": ["app-F2", "app-F\"4", "app\\F5"],
    "batched": false
  }
}'
clean "missing-positions" "$d"
run "missing-positions, again on a filled line, backslashes" 0 "" "" missing-positions "$(bs "$d")"
holds "missing-positions, again" "$d/stages.json.tmp" '{
  "6": {
    "status": "complete",
    "missing_positions": ["app-F2", "app-F\"4", "app\\F5"],
    "batched": false
  }
}'
put "$d/tmp/missing.txt" ''
put "$d/stages.json.tmp" '{\r\n\t"missing_positions": [],\r\n}\r\n'
run "missing-positions, no id, comma, tab, CR lines" 0 "" "" missing-positions "$d"
nocr "missing-positions, no id" "$d/stages.json.tmp" '{\n\t"missing_positions": [],\n}\n'
put "$d/tmp/missing.txt" 'app-F1\n'
put "$d/stages.json.tmp" '{\r\n\t"missing_positions": []\r\n}\r\n'
run "missing-positions, one id, no comma, tab, CR lines" 0 "" "" missing-positions "$d"
nocr "missing-positions, one id" "$d/stages.json.tmp" '{\n\t"missing_positions": ["app-F1"]\n}\n'
put "$d/stages.json.tmp" '{"6": {\n  "missing_positions": [],\n  "missing_positions": []\n}}\n'
run "missing-positions, two lines" 1 "" "stage: no missing_positions line" missing-positions "$d"
is "missing-positions, two lines leave the file" "$d/stages.json.tmp" '{"6": {\n  "missing_positions": [],\n  "missing_positions": []\n}}\n'
put "$d/stages.json.tmp" '{"6": {\n  "batched": false\n}}\n'
run "missing-positions, no line" 1 "" "stage: no missing_positions line" missing-positions "$d"
is "missing-positions, no line leaves the file" "$d/stages.json.tmp" '{"6": {\n  "batched": false\n}}\n'
clean "missing-positions, refused" "$d"
run "missing-positions, two arguments" 120 "" "stage: usage: missing-positions <run dir>" missing-positions "$d" x
run "missing-positions, no stages.json.tmp" 121 "" "stage: cannot read: $tmp/none/stages.json.tmp" missing-positions "$tmp/none"
# With no tmp/missing.txt, as after a stage 6 that failed before its step 4, the file is
# first written from ledger/mandatory.txt. With no ledger/mandatory.txt no set was built: the
# line is set to null, whatever tmp/missing.txt holds, and no tmp/missing.txt is made.
newrun
put "$d/stages.json.tmp" '{"6": {\n  "missing_positions": [],\n  "batched": false\n}}\n'
put "$d/ledger/mandatory.txt" 'app-F1\napp-F3\n'
run "missing-positions, no missing.txt" 0 "" "" missing-positions "$d"
is "missing-positions, the mandatory ids" "$d/stages.json.tmp" '{"6": {\n  "missing_positions": ["app-F1", "app-F3"],\n  "batched": false\n}}\n'
is "missing-positions, missing.txt from mandatory.txt" "$d/tmp/missing.txt" 'app-F1\napp-F3\n'
clean "missing-positions, no missing.txt" "$d"
rm -f "$d/tmp/missing.txt" "$d/ledger/mandatory.txt"
put "$d/stages.json.tmp" '{"6": {\n  "missing_positions": ["x"],\n  "batched": false\n}}\n'
run "missing-positions, no missing.txt and no mandatory.txt" 0 "" "" missing-positions "$d"
is "missing-positions, no set" "$d/stages.json.tmp" '{"6": {\n  "missing_positions": null,\n  "batched": false\n}}\n'
absent "missing-positions, no set makes no missing.txt" "$d/tmp/missing.txt"
put "$d/tmp/missing.txt" 'app-F1\n'
put "$d/stages.json.tmp" '{"6": {\n  "missing_positions": [],\n  "batched": false\n}}\n'
run "missing-positions, a missing.txt and no mandatory.txt" 0 "" "" missing-positions "$d"
is "missing-positions, no set whatever missing.txt holds" "$d/stages.json.tmp" '{"6": {\n  "missing_positions": null,\n  "batched": false\n}}\n'
is "missing-positions, no set leaves missing.txt" "$d/tmp/missing.txt" 'app-F1\n'
put "$d/ledger/mandatory.txt" 'app-F1\napp-F3\n'
run "missing-positions, again on a null line" 0 "" "" missing-positions "$d"
is "missing-positions, a null line takes the list" "$d/stages.json.tmp" '{"6": {\n  "missing_positions": ["app-F1"],\n  "batched": false\n}}\n'
clean "missing-positions, no set" "$d"

# ---------------------------------------------------------------------------
# slice-add: the sections of an id start and end only at a line outside a code fence.
# The ledgers hold headings inside a code fence; each expected section starts with its source line.
newrun
mkdir -p "$d/ledger"
cat > "$d/ledger/5.md" << 'EOF'
## Role
role
## X1
body 1
### Original
  ```text
## X9
## Not a heading
  ```
tail 1
## X2
body 2
EOF
sl="$d/ledger/slices/g 1.md"
run "slice-add, ledger/5.md" 0 "" "" slice-add "$d" X1 "$sl"
holds "slice-add, ledger/5.md" "$sl" 'source: ledger/5.md, section X1
## X1
body 1
### Original
  ```text
## X9
## Not a heading
  ```
tail 1'
run "slice-add, ledger/5.md, an id only inside a fence" 0 "" "" slice-add "$d" X9 "$sl"
holds "slice-add, X9 in a fence adds nothing" "$sl" 'source: ledger/5.md, section X1
## X1
body 1
### Original
  ```text
## X9
## Not a heading
  ```
tail 1'
newrun
mkdir -p "$d/ledger"
cat > "$d/ledger/6.md" << 'EOF'
## Role
role
### X1: first
body 1
  ```text
### X9: not a section
## Not a heading
  ```
tail 1
### X2: second
body 2
## Merge verdict
verdict
EOF
put "$d/slice.md" 'pre\n'
run "slice-add, ledger/6.md, backslashes" 0 "" "" slice-add "$(bs "$d")" X1 "$(bs "$d/slice.md")"
holds "slice-add, ledger/6.md" "$d/slice.md" 'pre
source: ledger/6.md, section X1
### X1: first
body 1
  ```text
### X9: not a section
## Not a heading
  ```
tail 1'
run "slice-add, ledger/6.md, an id only inside a fence" 0 "" "" slice-add "$d" X9 "$d/slice.md"
run "slice-add, ledger/6.md, an id with no section" 0 "" "" slice-add "$d" X7 "$d/slice.md"
holds "slice-add, ledger/6.md, nothing added" "$d/slice.md" 'pre
source: ledger/6.md, section X1
### X1: first
body 1
  ```text
### X9: not a section
## Not a heading
  ```
tail 1'
put "$d/slice2.md" ''
run "slice-add, ledger/6.md, the last section ends at a ## heading" 0 "" "" slice-add "$d" X2 "$d/slice2.md"
holds "slice-add, X2" "$d/slice2.md" 'source: ledger/6.md, section X2
### X2: second
body 2'
cat > "$d/ledger/6.md" << 'EOF'
## Role
role
### X2: second
body 2
### X3: third
  ```text
code
EOF
put "$d/slice3.md" ''
run "slice-add, ledger/6.md, a section that ends inside a fence" 0 "" "" slice-add "$d" X3 "$d/slice3.md"
holds "slice-add, X3 open fence closed" "$d/slice3.md" 'source: ledger/6.md, section X3
### X3: third
  ```text
code
```'
put "$d/slice4.md" ''
run "slice-add, the section before an open fence" 0 "" "" slice-add "$d" X2 "$d/slice4.md"
holds "slice-add, X2 before an open fence" "$d/slice4.md" 'source: ledger/6.md, section X2
### X2: second
body 2'
cat > "$d/ledger/6.md" << 'EOF'
## Role
role
### X3: third
body
### Evidence
  ```text
code
EOF
put "$d/slice5.md" ''
run "slice-add, ledger/6.md, a plain ### heading stays in the section" 0 "" "" slice-add "$d" X3 "$d/slice5.md"
holds "slice-add, X3 with a plain heading" "$d/slice5.md" 'source: ledger/6.md, section X3
### X3: third
body
### Evidence
  ```text
code
```'
newrun
mkdir -p "$d/ledger"
cat > "$d/ledger/7.md" << 'EOF'
## Role
role
## X3
body 3
  ```text
code
EOF
run "slice-add, ledger/7.md, the section ends inside a fence" 0 "" "" slice-add "$d" X3 "$d/slice.md"
holds "slice-add, ledger/7.md" "$d/slice.md" 'source: ledger/7.md, section X3
## X3
body 3
  ```text
code
```'
# Every source, in order, for one id; a second id appended to the same slice.
newrun
mkdir -p "$d/ledger" "$d/live/carried"
printf '## X1\nfive\n## X2\n' > "$d/ledger/5.md"
printf '### X1: six\nsix body\n### X10: ten\nten body\n' > "$d/ledger/6.md"
printf '## X1\nseven\n' > "$d/ledger/7.md"
printf '## X1\nlive one\n## X10\nlive ten\n' > "$d/live/findings.md"
printf '### X1: carried\ncarried body\n' > "$d/live/carried/X1.md"
printf 'X1: counts; late verdict\nX10: counts; late verdict\nX1x: no\n' > "$d/gate.md"
run "slice-add, every source" 0 "" "" slice-add "$d" X1 "$d/slice.md"
holds "slice-add, every source" "$d/slice.md" 'source: ledger/5.md, section X1
## X1
five
source: ledger/6.md, section X1
### X1: six
six body
source: ledger/7.md, section X1
## X1
seven
source: live/findings.md, section X1
## X1
live one
source: live/carried/X1.md
### X1: carried
carried body
X1: counts; late verdict'
run "slice-add, a second id on the same slice" 0 "" "" slice-add "$d" X10 "$d/slice.md"
holds "slice-add, a second id" "$d/slice.md" 'source: ledger/5.md, section X1
## X1
five
source: ledger/6.md, section X1
### X1: six
six body
source: ledger/7.md, section X1
## X1
seven
source: live/findings.md, section X1
## X1
live one
source: live/carried/X1.md
### X1: carried
carried body
X1: counts; late verdict
source: ledger/6.md, section X10
### X10: ten
ten body
source: live/findings.md, section X10
## X10
live ten
X10: counts; late verdict'
newrun
put "$d/slice.md" 'pre\n'
run "slice-add, no source at all" 0 "" "" slice-add "$d" X1 "$d/slice.md"
is "slice-add, no source at all" "$d/slice.md" 'pre\n'
newrun
mkdir -p "$d/ledger"
printf '## -dotfiles-gh-1-F1\nfive\n## X2\n' > "$d/ledger/5.md"
run "slice-add, an id that starts with a dash" 0 "" "" slice-add "$d" -dotfiles-gh-1-F1 "$d/slice.md"
holds "slice-add, an id that starts with a dash" "$d/slice.md" 'source: ledger/5.md, section -dotfiles-gh-1-F1
## -dotfiles-gh-1-F1
five'
run "slice-add, a slice file that starts with a dash" 120 "" "stage: usage: an argument starts with a dash: -slice.md" slice-add "$d" X1 -slice.md
run "slice-add, a run directory that starts with a dash" 120 "" "stage: usage: an argument starts with a dash: -run" slice-add -run X1 "$d/slice.md"
run "slice-add, two arguments" 120 "" "stage: usage: slice-add <run dir> <id> <slice file>" slice-add "$d" X1
run "slice-add, an id with a slash" 120 "" "stage: usage: not an id: a/b" slice-add "$d" a/b "$d/slice.md"
run "slice-add, an empty id" 120 "" "stage: usage: not an id: " slice-add "$d" "" "$d/slice.md"
put "$d/afile" 'x'
run "slice-add, the slice's folder cannot be made" 121 "" "stage: cannot make folder: $d/afile/sub" slice-add "$d" X1 "$d/afile/sub/slice.md"

# ---------------------------------------------------------------------------
# revision
newrun
put "$d/report.body.tmp" 'hello\n'
run "revision" 0 "5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03" "" revision "$d"
is "revision" "$d/report.md" 'revision: sha256:5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03\nhello\n'
clean "revision" "$d"
put "$d/report.body.tmp" 'a\r\nb\r\n'
run "revision, backslashes, CR bytes kept" 0 "58055bdcc73787eb88c78d36f0b4939e9c5dc1c3ad17e25cc85a6833cf1a0cab" "" revision "$(bs "$d")"
is "revision, CR bytes" "$d/report.md" 'revision: sha256:58055bdcc73787eb88c78d36f0b4939e9c5dc1c3ad17e25cc85a6833cf1a0cab\na\r\nb\r\n'
put "$d/report.md" 'old\n'
using sha-junk
run "revision, not a hash" 1 "" "stage: no sha-256 hex: xyz" revision "$d"
using sha-short
run "revision, hash too short" 1 "" "stage: no sha-256 hex: 5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be0" revision "$d"
nousing
is "revision, a refused hash leaves report.md" "$d/report.md" 'old\n'
clean "revision, refused" "$d"
run "revision, two arguments" 120 "" "stage: usage: revision <run dir>" revision "$d" x
run "revision, no body" 121 "" "stage: cannot read: $tmp/none/report.body.tmp" revision "$tmp/none"

# ---------------------------------------------------------------------------
# revision-of
newrun
put "$d/report.md" 'revision: sha256:old\nhello\n'
run "revision-of" 0 "5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03" "" revision-of "$d/report.md"
put "$d/report.md" 'revision: sha256:old\r\na\r\nb\r\n'
run "revision-of, backslashes, bytes after the first LF" 0 "58055bdcc73787eb88c78d36f0b4939e9c5dc1c3ad17e25cc85a6833cf1a0cab" "" revision-of "$(bs "$d/report.md")"
put "$d/report.md" 'revision: sha256:old\n'
run "revision-of, nothing after line 1" 0 "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" "" revision-of "$d/report.md"
using sha-junk
run "revision-of, not a hash" 1 "" "stage: no sha-256 hex: xyz" revision-of "$d/report.md"
nousing
run "revision-of, no argument" 120 "" "stage: usage: revision-of <report file>" revision-of
run "revision-of, no file" 121 "" "stage: cannot read: $d/none.md" revision-of "$d/none.md"

[ "$fails" -eq 0 ] || exit 1
echo "stage test: ok"
