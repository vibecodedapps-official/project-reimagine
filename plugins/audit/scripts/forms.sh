#!/bin/sh
# forms.sh: the generic helpers of the audit plugin, which keep what a session would pipe,
# redirect, loop or compute by shell out of the commands it shows.
#
# Usage:
#   sh forms.sh run <sink> <program> [<argument>...]
#   sh forms.sh append <src> <dest>
#   sh forms.sh copy <src> <dest>
#   sh forms.sh move <src> <dest>
#   sh forms.sh remove <run dir> <path>
#   sh forms.sh mkdir-new <dir>
#   sh forms.sh mkdirs <dir>
#   sh forms.sh count lines|records|bytes <file> [<s> <len>]
#   sh forms.sh sha256 <file>
#   sh forms.sh stamp
#   sh forms.sh window <s> <n> <file> | <repo> <sha> <path>
#   sh forms.sh slice-len <s> <bytes left> <file> | <repo> <sha> <path>
#   sh forms.sh slice <s> <len> <line> <file> | <repo> <sha> <path>
#
# Every backslash of every argument, and of this script's own path, is turned into a
# forward slash before anything else, so a session may write the separators its shell
# takes; the pinned copies compare and walk paths as written. An argument is a path, an id,
# a ref, a number or a fixed word: every program text is in this file.
#
# run: the sink is one of
#   file <path>    stdout to <path> through a temporary file beside it, the folder and its
#                  parents made first; the move happens whatever the exit, so a failed read
#                  leaves its (possibly empty) file
#   append <path>  stdout appended to <path> (created when missing, parents made)
#   hash           stdout to a temporary file; on exit 0 prints its git blob hash
#                  (hash-object --no-filters), on another exit prints nothing
#   null           stdout discarded
#   print          stdout passed through; the script replaces itself with the program
# The program is git, gh, or one of the twelve copies beside this file by its bare name
# (collisions handoff ledger live memory readonly registry report revert-tests run-copies
# working-tree work-items), run as sh "<folder of forms.sh>/<name>.sh". For git these are
# refused (exit 120): an argument -c before the git subcommand word; an argument that starts
# with -O; a group of short options that holds O (-iOrm), unless the subcommand word is log,
# show or diff (so an alias of grep is caught); and, wherever it stands, a long option whose name (the part before =) is a prefix of, or
# has as a prefix, one of --output, --open-files-in-pager, --upload-pack, --exec or
# --config-env, so git's abbreviations of them are caught too. The exit is the program's.
#
# count: lines is wc -l, records is awk 'END { print NR }' (a last line with no newline
# counts), bytes is wc -c; with <s> <len> the bytes are tail -c +<s> | head -c <len>.
# sha256 prints 64 lowercase hex characters. stamp prints the local time as
# YYYY-MM-DD-HHMM. window prints the byte length of tail -c +<s> | head -c <n> with its
# last, possibly cut, line dropped; slice-len prints the length of a digester's next slice,
# at most 18,000 bytes and 1,000 lines: with <bytes left> 18,000 or fewer, the byte length of
# tail -c +<s> | head -c <bytes left> | head -n 1000; else that of tail -c +<s> |
# head -c 18001 | head -n 1001 with its last, possibly cut, line dropped, so 0 means the
# first 18,000 bytes hold no LF; slice prints tail -c +<s> | head -c <len> with each line
# numbered from <line>, as <number>:<text>. The three read a file, or the blob <sha>:<path> of a
# repository, and for a blob that is missing exit with the code of git's cat-file -e.
#
# Exit 0 on success. Exit 120 with one line on stderr, forms: usage: <what>, on a usage
# error: the argument count, an unknown word, a refused program or option, a number that is
# not digits, a remove path outside its run directory. Exit 121 with one line on stderr,
# forms: cannot <what>: <path>, when the script's own input or output fails. mkdir-new exits
# 1 when the folder exists (forms: exists: <dir>); sha256 exits 1 when no 64-hex result
# comes (forms: no sha-256 hex: <text>). Any other code, and all other stderr, is the
# wrapped program's.
#
# POSIX sh plus awk; the awk program uses only features that mawk, gawk, and BSD awk all
# accept.
set -u

usage() {
	echo "forms: usage: $*" >&2
	exit 120
}
cannot() {
	echo "forms: cannot $1: $2" >&2
	exit 121
}

# fwd <string>: REPLY is the string with every backslash a forward slash.
fwd() {
	fwd_s=$1
	REPLY=
	while :; do
		case $fwd_s in
		*\\*)
			REPLY=$REPLY${fwd_s%%\\*}/
			fwd_s=${fwd_s#*\\}
			;;
		*) break ;;
		esac
	done
	REPLY=$REPLY$fwd_s
}

fwd "$0"
self=$REPLY
n=$#
while [ "$n" -gt 0 ]; do
	fwd "$1"
	shift
	set -- "$@" "$REPLY"
	n=$((n - 1))
done
case $self in
*/*) dir=${self%/*} ;;
*) dir=. ;;
esac
[ -n "$dir" ] || dir=/

# trim <path>: REPLY is the path without trailing slashes (a lone / stays).
trim() {
	REPLY=$1
	while :; do
		case $REPLY in
		?*/) REPLY=${REPLY%/} ;;
		*) break ;;
		esac
	done
}

# mkparent <path>: makes the folder that holds the path, and its parents.
mkparent() {
	case $1 in
	*/*)
		mp_d=${1%/*}
		[ -n "$mp_d" ] || mp_d=/
		;;
	*) mp_d=. ;;
	esac
	mkdir -p -- "$mp_d" 2> /dev/null || cannot "make folder" "$mp_d"
}

# readable <file>: the file is a readable regular file.
readable() {
	[ -f "$1" ] && [ -r "$1" ] || cannot "read" "$1"
}

# digits <label> <value>: the value is one or more digits.
digits() {
	case $2 in
	'' | *[!0-9]*) usage "$1 is not a number: $2" ;;
	esac
}

# needs <path>...: no path is empty.
needs() {
	for nd_a in "$@"; do
		[ -n "$nd_a" ] || usage "an argument is empty"
	done
}

# strip <number>: REPLY is the number without the blanks wc may put before it.
strip() {
	REPLY=${1##* }
}

do_run() {
	[ $# -ge 1 ] || usage "run <sink> <program> [<argument>...]"
	sink=$1
	shift
	sinkpath=
	case $sink in
	file | append)
		[ $# -ge 1 ] || usage "run $sink <path> <program> [<argument>...]"
		sinkpath=$1
		shift
		needs "$sinkpath"
		trim "$sinkpath"
		sinkpath=$REPLY
		;;
	hash | null | print) ;;
	*) usage "run: unknown sink: $sink" ;;
	esac
	[ $# -ge 1 ] || usage "run $sink: no program"
	prog=$1
	shift
	case $prog in
	git) refuse_git "$@" ;;
	gh | collisions | handoff | ledger | live | memory | readonly | registry | report | revert-tests | run-copies | working-tree | work-items) ;;
	*) usage "run: program not allowed: $prog" ;;
	esac
	case $sink in
	print)
		case $prog in
		git | gh) exec "$prog" "$@" ;;
		*) exec sh "$dir/$prog.sh" "$@" ;;
		esac
		;;
	null)
		program "$@" > /dev/null
		exit $?
		;;
	append)
		mkparent "$sinkpath"
		true 2> /dev/null >> "$sinkpath" || cannot "append to" "$sinkpath"
		program "$@" >> "$sinkpath"
		exit $?
		;;
	file)
		mkparent "$sinkpath"
		[ ! -d "$sinkpath" ] || cannot "write" "$sinkpath"
		t=$sinkpath.$$.tmp
		true 2> /dev/null > "$t" || cannot "write" "$t"
		program "$@" > "$t"
		st=$?
		mv -f -- "$t" "$sinkpath" 2> /dev/null || {
			rm -f -- "$t"
			cannot "move to" "$sinkpath"
		}
		exit $st
		;;
	hash)
		t=$(mktemp "${TMPDIR:-/tmp}/forms.XXXXXX" 2> /dev/null) || cannot "make a temporary file" "${TMPDIR:-/tmp}"
		program "$@" > "$t"
		st=$?
		h=
		if [ $st -eq 0 ]; then
			h=$(git hash-object --no-filters "$t" 2> /dev/null) || {
				rm -f -- "$t"
				cannot "hash" "$t"
			}
		fi
		rm -f -- "$t"
		[ $st -ne 0 ] || echo "$h"
		exit $st
		;;
	esac
}

# program <argument>...: runs the program of run (prog) with the arguments.
program() {
	case $prog in
	git | gh) "$prog" "$@" ;;
	*) sh "$dir/$prog.sh" "$@" ;;
	esac
}

# refuse_git <argument>...: exit 120 on an option that runs a program, writes a file or
# sets configuration: -c before the subcommand word; -O anywhere; a group of short options
# that holds O unless the subcommand word is log, show or diff; a long option that abbreviates, or extends, --output,
# --open-files-in-pager, --upload-pack, --exec or --config-env. A lone -- is not an option.
refuse_git() {
	rg_sub=0
	rg_skip=0
	rg_cmd=
	for rg_a in "$@"; do
		case $rg_a in
		-O*) usage "run: git option refused: $rg_a" ;;
		-[!-]*O*) case $rg_cmd in log | show | diff) ;; *) usage "run: git option refused: $rg_a" ;; esac ;;
		--?*)
			rg_n=${rg_a%%=*}
			for rg_r in --output --open-files-in-pager --upload-pack --exec --config-env; do
				case $rg_n in "$rg_r"*) usage "run: git option refused: $rg_a" ;; esac
				case $rg_r in "$rg_n"*) usage "run: git option refused: $rg_a" ;; esac
			done
			;;
		esac
		[ "$rg_sub" -eq 0 ] || continue
		if [ "$rg_skip" -eq 1 ]; then
			rg_skip=0
			continue
		fi
		case $rg_a in
		-c) usage "run: git option refused before the subcommand: $rg_a" ;;
		-C | --git-dir | --work-tree | --namespace | --super-prefix | --attr-source) rg_skip=1 ;;
		-*) ;;
		*)
			rg_sub=1
			rg_cmd=$rg_a
			;;
		esac
	done
}

do_append() {
	[ $# -eq 2 ] || usage "append <src> <dest>"
	needs "$1" "$2"
	readable "$1"
	mkparent "$2"
	cat -- "$1" 2> /dev/null >> "$2" || cannot "append to" "$2"
}

do_copy() {
	[ $# -eq 2 ] || usage "copy <src> <dest>"
	needs "$1" "$2"
	trim "$1"
	cp_s=$REPLY
	trim "$2"
	cp_d=$REPLY
	readable "$cp_s"
	mkparent "$cp_d"
	[ ! -d "$cp_d" ] || cannot "copy to" "$cp_d"
	t=$cp_d.$$.tmp
	if cat -- "$cp_s" 2> /dev/null > "$t" && mv -f -- "$t" "$cp_d" 2> /dev/null; then
		:
	else
		rm -f -- "$t"
		cannot "copy to" "$cp_d"
	fi
}

do_move() {
	[ $# -eq 2 ] || usage "move <src> <dest>"
	needs "$1" "$2"
	trim "$1"
	mv_s=$REPLY
	trim "$2"
	mv_d=$REPLY
	[ -e "$mv_s" ] || [ -L "$mv_s" ] || cannot "move" "$mv_s"
	mkparent "$mv_d"
	[ ! -d "$mv_d" ] || cannot "move to" "$mv_d"
	mv -f -- "$mv_s" "$mv_d" 2> /dev/null || cannot "move to" "$mv_d"
}

do_remove() {
	[ $# -eq 2 ] || usage "remove <run dir> <path>"
	needs "$1" "$2"
	trim "$1"
	rd=$REPLY
	trim "$2"
	rp=$REPLY
	[ -f "$rd/invocations.md" ] || usage "remove: no invocations.md in $rd"
	case $rp in
	"$rd" | "$rd"/*) ;;
	*) usage "remove: $rp is not $rd or under it" ;;
	esac
	case /$rp/ in
	*/../*) usage "remove: $rp holds a .. component" ;;
	esac
	rm -rf -- "$rp" 2> /dev/null || cannot "remove" "$rp"
}

do_mkdir_new() {
	[ $# -eq 1 ] || usage "mkdir-new <dir>"
	needs "$1"
	if mkdir -- "$1" 2> /dev/null; then
		:
	elif [ -e "$1" ] || [ -L "$1" ]; then
		echo "forms: exists: $1" >&2
		exit 1
	else
		cannot "make folder" "$1"
	fi
}

do_mkdirs() {
	[ $# -eq 1 ] || usage "mkdirs <dir>"
	needs "$1"
	mkdir -p -- "$1" 2> /dev/null || cannot "make folder" "$1"
}

do_count() {
	[ $# -eq 2 ] || [ $# -eq 4 ] || usage "count lines|records|bytes <file> [<s> <len>]"
	what=$1
	f=$2
	s=
	len=
	case $what in
	lines | records | bytes) ;;
	*) usage "count: unknown word: $what" ;;
	esac
	needs "$f"
	if [ $# -eq 4 ]; then
		digits "count: <s>" "$3"
		digits "count: <len>" "$4"
		s=$3
		len=$4
	fi
	readable "$f"
	case $what in
	lines) c=$(count_feed | wc -l) ;;
	records) c=$(count_feed | awk 'END { print NR }') ;;
	bytes) c=$(count_feed | wc -c) ;;
	esac
	strip "$c"
	echo "$REPLY"
}

count_feed() {
	if [ -n "$s" ]; then
		cat -- "$f" | tail -c +"$s" | head -c "$len"
	else
		cat -- "$f"
	fi
}

do_sha256() {
	[ $# -eq 1 ] || usage "sha256 <file>"
	needs "$1"
	readable "$1"
	hex=$( (sha256sum -- "$1" 2> /dev/null || shasum -a 256 -- "$1") | cut -d' ' -f1)
	case $hex in
	'' | *[!0-9a-f]*)
		printf 'forms: no sha-256 hex: %s\n' "$hex" >&2
		exit 1
		;;
	esac
	[ ${#hex} -eq 64 ] || {
		printf 'forms: no sha-256 hex: %s\n' "$hex" >&2
		exit 1
	}
	echo "$hex"
}

do_stamp() {
	[ $# -eq 0 ] || usage "stamp"
	date +%Y-%m-%d-%H%M
}

# source_args <argument>...: the file, or the repository, sha and path, of window and
# slice; checks that the source can be read.
source_args() {
	repo=
	f=
	case $# in
	1)
		needs "$1"
		f=$1
		readable "$f"
		;;
	3)
		needs "$1" "$2" "$3"
		repo=$1
		sha=$2
		bpath=$3
		git -C "$repo" cat-file -e "$sha:$bpath" || exit $?
		;;
	*) usage "$op: the source is <file> or <repo> <sha> <path>" ;;
	esac
}

# emit_source <s> <len>: the bytes from the 1-based byte <s>, at most <len> of them.
emit_source() {
	if [ -n "$repo" ]; then
		git -C "$repo" show "$sha:$bpath"
	else
		cat -- "$f"
	fi | tail -c +"$1" | head -c "$2"
}

do_window() {
	[ $# -ge 3 ] || usage "window <s> <n> <file> | <repo> <sha> <path>"
	digits "window: <s>" "$1"
	digits "window: <n>" "$2"
	ws=$1
	wn=$2
	shift 2
	source_args "$@"
	# The tr keeps sed from dropping a CR (GNU sed does on Windows); it changes no length.
	c=$(emit_source "$ws" "$wn" | tr '\r' '\001' | sed '$d' | wc -c)
	strip "$c"
	echo "$REPLY"
}

do_slice_len() {
	[ $# -ge 3 ] || usage "slice-len <s> <bytes left> <file> | <repo> <sha> <path>"
	digits "slice-len: <s>" "$1"
	digits "slice-len: <bytes left>" "$2"
	ls=$1
	ll=$2
	shift 2
	source_args "$@"
	if [ "$ll" -le 18000 ]; then
		c=$(emit_source "$ls" "$ll" | head -n 1000 | wc -c)
	else
		c=$(emit_source "$ls" 18001 | head -n 1001 | tr '\r' '\001' | sed '$d' | wc -c)
	fi
	strip "$c"
	echo "$REPLY"
}

do_slice() {
	[ $# -ge 4 ] || usage "slice <s> <len> <line> <file> | <repo> <sha> <path>"
	digits "slice: <s>" "$1"
	digits "slice: <len>" "$2"
	digits "slice: <line>" "$3"
	ss=$1
	sl=$2
	sn=$3
	shift 3
	source_args "$@"
	# BINMODE keeps gawk on Windows from dropping a CR; other awks take it as a plain variable.
	emit_source "$ss" "$sl" | awk -v BINMODE=3 -v n="$sn" '{print n+NR-1 ":" $0}'
}

[ $# -ge 1 ] || usage "forms.sh run|append|copy|move|remove|mkdir-new|mkdirs|count|sha256|stamp|window|slice-len|slice"
op=$1
shift
case $op in
run) do_run "$@" ;;
append) do_append "$@" ;;
copy) do_copy "$@" ;;
move) do_move "$@" ;;
remove) do_remove "$@" ;;
mkdir-new) do_mkdir_new "$@" ;;
mkdirs) do_mkdirs "$@" ;;
count) do_count "$@" ;;
sha256) do_sha256 "$@" ;;
stamp) do_stamp "$@" ;;
window) do_window "$@" ;;
slice-len) do_slice_len "$@" ;;
slice) do_slice "$@" ;;
*) usage "unknown subcommand: $op" ;;
esac
