#!/bin/sh
# stage.sh: the shell and awk steps of stages 6 to 9 of an audit run, one subcommand each.
#
# Usage:
#   sh stage.sh sentinel <run dir> <run-relative path>
#   sh stage.sh batches <run dir>
#   sh stage.sh fill-ids <run dir> <k> <request file>
#   sh stage.sh ack <run dir> <k> <output file>
#   sh stage.sh batch-missing <run dir> <k>
#   sh stage.sh additions <run dir>
#   sh stage.sh missing-positions <run dir>
#   sh stage.sh slice-add <run dir> <id> <slice file>
#   sh stage.sh revision <run dir>
#   sh stage.sh revision-of <report file>
#
# sentinel      copies <run dir>/<path> to <run dir>/second-opinion/inputs/<path> behind the
#               line "audit-sentinel: <path> <token>" (a new token of 16 lowercase hex), appends
#               that line to <run dir>/tmp/sentinels.txt and prints it. Exit 1 when the token is
#               not 16 lowercase hex.
# batches       splits <run dir>/ledger/mandatory.txt, 60 ids to a file, into
#               <run dir>/second-opinion/batch-<k>.txt and prints the number of batches.
# fill-ids      replaces IDS-BATCH-<k> in the request file, in place, with the ids of batch <k>,
#               joined by ", ", through <run dir>/tmp/request-<k>.new, one temporary file per
#               batch. Exit 1, nothing moved, when no line holds the placeholder or the batch
#               holds no id.
# ack           writes the lines of tmp/sentinels.txt that the output file does not hold to
#               <run dir>/tmp/unack-<k>.txt and prints "unacknowledged <n>" and "not-read <n>"
#               (the lines of the output file that start with optional blanks and "not read:").
#               Exit 1 when either is above 0.
# batch-missing writes the ids of batch <k> that tmp/missing.txt lists to
#               <run dir>/tmp/missing-<k>.txt and prints their count (comm's exit code on failure).
# additions     appends each "### X<n>: " block of second-opinion/response.md to ledger/6.md with
#               the line "- origin: second-opinion" (a given origin line is replaced, else the
#               line follows the heading). A block runs to a line that ends a block under the
#               ledger parse rules (the next "## " or "### " line, or a line that is exactly
#               runs:, runs: none, consumed:, consumed: none, opened:, opened: none or
#               status: complete) or that starts "refused:" or is "none refused", trailing
#               blanks ignored; lines inside a code fence never start or end one.
# missing-positions
#               sets the one "missing_positions" line of <run dir>/stages.json.tmp to the
#               non-empty lines of tmp/missing.txt as a JSON array of strings. With no
#               ledger/mandatory.txt, as after a stage 6 whose step 2.3 built no set, the line
#               is set to null, whatever tmp/missing.txt holds, and that file is not made.
#               Else, with no tmp/missing.txt, as after a stage 6 that failed before its step 4,
#               that file is first written from ledger/mandatory.txt. Exit 1, nothing moved,
#               when stages.json.tmp holds no such line, with a list or null, or more than one.
# slice-add     appends to the slice file every section of <id> in ledger/5.md, 6.md, 7.md,
#               live/findings.md, the whole of live/carried/<id>.md and the lines of gate.md
#               that start "<id>: ", each section behind a "source:" line; what is absent is
#               skipped.
# revision      hashes <run dir>/report.body.tmp (SHA-256), writes <run dir>/report.md as
#               "revision: sha256:<hex>" and the body, and prints the hex. Exit 1 when the hash
#               is not 64 lowercase hex.
# revision-of   prints the SHA-256 hex of every byte after the first line of the report file.
#               Exit 1 when it is not 64 lowercase hex.
#
# Every backslash of every argument and of this script's own path becomes a forward slash
# before anything else, so a session on Windows may write either. additions reads the lines
# of response.md without a trailing CR; missing-positions keeps the CR of the line it
# replaces; sentinel, revision and revision-of work on bytes and take them as they are.
# The awk of a platform may drop a CR before an LF it reads (Git for Windows' does); no
# subcommand depends on keeping one.
#
# Exit 0 on success. Exit 120 with one line "stage: usage: <what>" on stderr on a usage
# error: the argument count, an unknown word, an argument that starts with a dash (but the
# <id> of slice-add, which a slug may start with a dash in), a path that is not run-relative,
# a number that is not digits. Exit 121 with one line "stage: cannot <what>: <path>" on stderr
# when the script's own read, write, move or folder fails. Exit 1 where a subcommand says so. Any
# other code, and any other stderr, is the wrapped program's (comm, grep, awk).
#
# POSIX sh plus awk; the awk programs use only features that mawk, gawk, and BSD awk all
# accept.
set -u

self=$0
while case $self in *\\*) true ;; *) false ;; esac; do
	self=${self%%\\*}/${self#*\\}
done
usage() {
	echo "stage: usage: $*" >&2
	exit 120
}
io() {
	echo "stage: cannot $1: $2" >&2
	exit 121
}

n=$#
pos=0
while [ "$n" -gt 0 ]; do
	a=$1
	shift
	pos=$((pos + 1))
	[ "$pos" -gt 1 ] || word=$a
	while case $a in *\\*) true ;; *) false ;; esac; do
		a=${a%%\\*}/${a#*\\}
	done
	case $a in
	-*) [ "$word $pos" = "slice-add 3" ] || usage "an argument starts with a dash: $a" ;;
	esac
	set -- "$@" "$a"
	n=$((n - 1))
done

LC_ALL=C
export LC_ALL

tmpf=
trap 'rm -f "$tmpf"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

# mkdirp <dir>: the folder and its parents.
mkdirp() {
	[ -d "$1" ] || mkdir -p "$1" 2> /dev/null || io "make folder" "$1"
}

# settle <temporary file> <dest>: the temporary file replaces dest.
settle() {
	mv -f "$1" "$2" 2> /dev/null || io "move to" "$2"
	tmpf=
}

# digits <k>: a batch number.
digits() {
	case $1 in
	'' | *[!0-9]*) usage "not a number: $1" ;;
	esac
}

# count <file>: the number of lines, a last line with no newline included.
count() {
	awk 'END { print NR }' < "$1"
}

# check_hex <hex>: exit 1 unless it is 64 lowercase hex.
check_hex() {
	case $1 in
	'' | *[!0-9a-f]*)
		printf 'stage: no sha-256 hex: %s\n' "$1" >&2
		exit 1
		;;
	esac
	[ ${#1} -eq 64 ] || {
		printf 'stage: no sha-256 hex: %s\n' "$1" >&2
		exit 1
	}
}

cmd_sentinel() {
	[ $# -eq 2 ] || usage "sentinel <run dir> <run-relative path>"
	dir=$1
	rel=$2
	case $rel in
	'' | /* | [A-Za-z]:* | .. | ../* | */.. | */../*) usage "not a run-relative path: $rel" ;;
	esac
	[ -f "$dir/$rel" ] || io "read" "$dir/$rel"
	token=$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')
	case $token in
	'' | *[!0-9a-f]*)
		printf 'stage: token is not 16 hex characters: %s\n' "$token" >&2
		exit 1
		;;
	esac
	[ ${#token} -eq 16 ] || {
		printf 'stage: token is not 16 hex characters: %s\n' "$token" >&2
		exit 1
	}
	copy=$dir/second-opinion/inputs/$rel
	mkdirp "$(dirname "$copy")"
	tmpf=$copy.tmp.$$
	{
		printf 'audit-sentinel: %s %s\n' "$rel" "$token" > "$tmpf" && cat "$dir/$rel" >> "$tmpf"
	} 2> /dev/null || io "write" "$copy"
	settle "$tmpf" "$copy"
	mkdirp "$dir/tmp"
	printf 'audit-sentinel: %s %s\n' "$rel" "$token" >> "$dir/tmp/sentinels.txt" || io "append to" "$dir/tmp/sentinels.txt"
	printf 'audit-sentinel: %s %s\n' "$rel" "$token"
}

cmd_batches() {
	[ $# -eq 1 ] || usage "batches <run dir>"
	dir=$1
	[ -f "$dir/ledger/mandatory.txt" ] || io "read" "$dir/ledger/mandatory.txt"
	mkdirp "$dir/second-opinion"
	made=$(BATCH_DIR=$dir/second-opinion awk 'NR % 60 == 1 { k++ } { print > (ENVIRON["BATCH_DIR"] "/batch-" k ".txt") } END { print k + 0 }' < "$dir/ledger/mandatory.txt") || io "write" "$dir/second-opinion"
	printf '%s\n' "$made"
}

cmd_fill_ids() {
	[ $# -eq 3 ] || usage "fill-ids <run dir> <k> <request file>"
	dir=$1
	k=$2
	req=$3
	digits "$k"
	batch=$dir/second-opinion/batch-$k.txt
	[ -f "$batch" ] || io "read" "$batch"
	[ -f "$req" ] || io "read" "$req"
	ids=$(paste -sd, "$batch" | sed 's/,/, /g')
	mkdirp "$dir/tmp"
	tmpf=$dir/tmp/request-$k.new
	awk -v p="IDS-BATCH-$k" -v ids="$ids" '{ i = index($0, p); if (i) { n++; $0 = substr($0, 1, i - 1) ids substr($0, i + length(p)) } print } END { exit (n == 0 || ids !~ /[^ ]/) }' < "$req" > "$tmpf"
	rc=$?
	case $rc in
	0) settle "$tmpf" "$req" ;;
	1)
		echo "stage: no IDS-BATCH-$k line in $req, or no id in $batch" >&2
		exit 1
		;;
	*) io "fill" "$req" ;;
	esac
}

cmd_ack() {
	[ $# -eq 3 ] || usage "ack <run dir> <k> <output file>"
	dir=$1
	k=$2
	out=$3
	digits "$k"
	[ -f "$dir/tmp/sentinels.txt" ] || io "read" "$dir/tmp/sentinels.txt"
	[ -f "$out" ] || io "read" "$out"
	unack=$dir/tmp/unack-$k.txt
	tmpf=$unack.tmp.$$
	: > "$tmpf" 2> /dev/null || io "write" "$unack"
	missed=0
	while IFS= read -r line || [ -n "$line" ]; do
		[ -n "$line" ] || continue
		if ! grep -qF -- "$line" "$out"; then
			printf '%s\n' "$line" >> "$tmpf"
			missed=$((missed + 1))
		fi
	done < "$dir/tmp/sentinels.txt"
	unread=$(grep -c '^ *not read:' "$out" || true)
	settle "$tmpf" "$unack"
	echo "unacknowledged $missed"
	echo "not-read $unread"
	[ "$missed" -eq 0 ] && [ "$unread" -eq 0 ]
}

cmd_batch_missing() {
	[ $# -eq 2 ] || usage "batch-missing <run dir> <k>"
	dir=$1
	k=$2
	digits "$k"
	[ -f "$dir/second-opinion/batch-$k.txt" ] || io "read" "$dir/second-opinion/batch-$k.txt"
	[ -f "$dir/tmp/missing.txt" ] || io "read" "$dir/tmp/missing.txt"
	out=$dir/tmp/missing-$k.txt
	tmpf=$out.tmp.$$
	comm -12 "$dir/second-opinion/batch-$k.txt" "$dir/tmp/missing.txt" > "$tmpf"
	rc=$?
	[ "$rc" -eq 0 ] || exit "$rc"
	settle "$tmpf" "$out"
	count "$out"
}

cmd_additions() {
	[ $# -eq 1 ] || usage "additions <run dir>"
	dir=$1
	[ -f "$dir/second-opinion/response.md" ] || io "read" "$dir/second-opinion/response.md"
	mkdirp "$dir/tmp"
	mkdirp "$dir/ledger"
	tmpf=$dir/tmp/additions.tmp.$$
	awk '
		function flush(   i) {
			if (!inb) return
			for (i = 1; i <= nb; i++) {
				print blk[i]
				if (i == 1 && !oi) print "- origin: second-opinion"
			}
			inb = 0
		}
		{
			l = $0
			sub(/\r$/, "", l)
			t = l
			sub(/^[ \t]+/, "", t)
			if (index(t, "```") == 1) {
				inf = !inf
				if (inb) blk[++nb] = l
				next
			}
			if (!inf) {
				e = l
				sub(/[ \t]+$/, "", e)
				if (l ~ /^## / || l ~ /^### / || e == "runs:" || e == "runs: none" || e == "consumed:" || e == "consumed: none" || e == "opened:" || e == "opened: none" || e == "status: complete" || e == "none refused" || index(e, "refused:") == 1) flush()
				if (l ~ /^### X[0-9]+: /) { inb = 1; nb = 0; oi = 0 }
			}
			if (inb) {
				if (!inf && l ~ /^- origin:/) { l = "- origin: second-opinion"; oi = 1 }
				blk[++nb] = l
			}
		}
		END { if (inb && inf) blk[++nb] = "```"; flush() }
	' < "$dir/second-opinion/response.md" > "$tmpf" || io "read" "$dir/second-opinion/response.md"
	cat "$tmpf" >> "$dir/ledger/6.md" || io "append to" "$dir/ledger/6.md"
}

cmd_missing_positions() {
	[ $# -eq 1 ] || usage "missing-positions <run dir>"
	dir=$1
	f=$dir/stages.json.tmp
	[ -f "$f" ] || io "read" "$f"
	if [ ! -f "$dir/ledger/mandatory.txt" ]; then
		arr=null
	else
		if [ ! -f "$dir/tmp/missing.txt" ]; then
			mkdirp "$dir/tmp"
			tmpf=$dir/tmp/missing.txt.tmp.$$
			cp "$dir/ledger/mandatory.txt" "$tmpf" 2> /dev/null || io "write" "$dir/tmp/missing.txt"
			settle "$tmpf" "$dir/tmp/missing.txt"
		fi
		arr=$(awk '
			function esc(s,   o, i, c) {
				o = ""
				for (i = 1; i <= length(s); i++) {
					c = substr(s, i, 1)
					if (c == "\\") o = o "\\\\"
					else if (c == "\"") o = o "\\\""
					else o = o c
				}
				return o
			}
			$0 != "" { j = j (n++ ? ", " : "") "\"" esc($0) "\"" }
			END { print "[" j "]" }
		' < "$dir/tmp/missing.txt") || io "read" "$dir/tmp/missing.txt"
	fi
	tmpf=$f.tmp.$$
	ARR=$arr awk '
		{
			l = $0
			if (l ~ /^[ \t]*"missing_positions"[ \t]*:[ \t]*(\[.*\]|null)[ \t]*,?[ \t]*\r?$/) {
				n++
				match(l, /^[ \t]*/)
				ind = substr(l, 1, RLENGTH)
				cr = (l ~ /\r$/) ? "\r" : ""
				sub(/\r$/, "", l)
				sub(/[ \t]+$/, "", l)
				l = ind "\"missing_positions\": " ENVIRON["ARR"] (l ~ /,$/ ? "," : "") cr
			}
			print l
		}
		END { exit (n != 1) }
	' < "$f" > "$tmpf"
	rc=$?
	case $rc in
	0) settle "$tmpf" "$f" ;;
	1)
		echo "stage: no missing_positions line" >&2
		exit 1
		;;
	*) io "write" "$f" ;;
	esac
}

# sec_check <awk program> <ledger file>: 0 when the id has a section, 1 when not.
sec_check() {
	awk -v id="$id" "$1" < "$2"
	rc=$?
	[ "$rc" -le 1 ] || io "read" "$2"
	return "$rc"
}

# sec_copy <awk program> <ledger file>: the section appended to the slice.
sec_copy() {
	awk -v id="$id" "$1" < "$2" >> "$slice" || io "append to" "$slice"
}

# src <source line>: the line that names where a section comes from.
src() {
	printf 'source: %s\n' "$1" >> "$slice" || io "append to" "$slice"
}

cmd_slice_add() {
	[ $# -eq 3 ] || usage "slice-add <run dir> <id> <slice file>"
	dir=$1
	id=$2
	slice=$3
	case $id in
	'' | */* | *' '*) usage "not an id: $id" ;;
	esac
	mkdirp "$(dirname "$slice")"
	if [ -f "$dir/ledger/5.md" ] &&
		sec_check '{t = $0; sub(/^[ \t]+/, "", t); if (index(t, "```") == 1) inf = !inf; else if (!inf && /^## /) {p = ($0 == "## " id); if (p) f = 1}} END{exit !f}' "$dir/ledger/5.md"; then
		src "ledger/5.md, section $id"
		sec_copy '{t = $0; sub(/^[ \t]+/, "", t); if (index(t, "```") == 1) inf = !inf; else if (!inf && /^## /) p = ($0 == "## " id)} p; END{if (p && inf) print "```"}' "$dir/ledger/5.md"
	fi
	for n in 6 7; do
		if [ -f "$dir/ledger/$n.md" ] &&
			sec_check '{t = $0; sub(/^[ \t]+/, "", t); if (index(t, "```") == 1) inf = !inf; else if (!inf && /^## |^### [^ :]+: /) {p = ($0 == "## " id || index($0, "### " id ": ") == 1); if (p) f = 1}} END{exit !f}' "$dir/ledger/$n.md"; then
			src "ledger/$n.md, section $id"
			sec_copy '{t = $0; sub(/^[ \t]+/, "", t); if (index(t, "```") == 1) inf = !inf; else if (!inf && /^## |^### [^ :]+: /) p = ($0 == "## " id || index($0, "### " id ": ") == 1)} p; END{if (p && inf) print "```"}' "$dir/ledger/$n.md"
		fi
	done
	if [ -f "$dir/live/findings.md" ] &&
		sec_check '/^## /{p = ($0 == "## " id); if (p) f = 1} END{exit !f}' "$dir/live/findings.md"; then
		src "live/findings.md, section $id"
		sec_copy '/^## /{p = ($0 == "## " id)} p' "$dir/live/findings.md"
	fi
	if [ -f "$dir/live/carried/$id.md" ]; then
		src "live/carried/$id.md"
		cat "$dir/live/carried/$id.md" >> "$slice" || io "append to" "$slice"
	fi
	if [ -f "$dir/gate.md" ]; then
		sec_copy 'index($0, id ": ") == 1' "$dir/gate.md"
	fi
}

cmd_revision() {
	[ $# -eq 1 ] || usage "revision <run dir>"
	dir=$1
	body=$dir/report.body.tmp
	[ -f "$body" ] || io "read" "$body"
	hex=$( (sha256sum "$body" 2> /dev/null || shasum -a 256 "$body") | cut -d' ' -f1)
	check_hex "$hex"
	tmpf=$dir/report.md.tmp.$$
	{
		printf 'revision: sha256:%s\n' "$hex"
		cat "$body"
	} > "$tmpf" 2> /dev/null || io "write" "$dir/report.md"
	settle "$tmpf" "$dir/report.md"
	printf '%s\n' "$hex"
}

cmd_revision_of() {
	[ $# -eq 1 ] || usage "revision-of <report file>"
	[ -f "$1" ] || io "read" "$1"
	hex=$(tail -n +2 "$1" | { sha256sum 2> /dev/null || shasum -a 256; } | cut -d' ' -f1)
	check_hex "$hex"
	printf '%s\n' "$hex"
}

[ $# -ge 1 ] || usage "<subcommand> <arguments>"
op=$1
shift
case $op in
sentinel) cmd_sentinel "$@" ;;
batches) cmd_batches "$@" ;;
fill-ids) cmd_fill_ids "$@" ;;
ack) cmd_ack "$@" ;;
batch-missing) cmd_batch_missing "$@" ;;
additions) cmd_additions "$@" ;;
missing-positions) cmd_missing_positions "$@" ;;
slice-add) cmd_slice_add "$@" ;;
revision) cmd_revision "$@" ;;
revision-of) cmd_revision_of "$@" ;;
*) usage "unknown subcommand: $op" ;;
esac
