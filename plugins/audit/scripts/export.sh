#!/bin/sh
# export.sh: size a tree and write it out of the object store, for the audit's export mode.
#
# Usage:
#   sh export.sh tree-size <repo> <sha>
#   sh export.sh export-tree <repo> <lstree file> <dest dir>
#
# tree-size prints the sum of the sizes of the blobs that "git -C <repo> ls-tree -r -l
# --full-tree <sha>" lists, as bare digits (the sum may pass 2^31). A submodule entry adds
# nothing. The listing goes to a temporary file first, so a failed ls-tree exits with git's
# code and prints nothing.
#
# export-tree reads <lstree file>, the output of "git -C <repo> ls-tree -r -z --full-tree
# <sha>": entries "<mode> <type> <object>", a tab and the path, each ended by a NUL. It
# writes every blob under <dest dir>/<path> (folders made; <dest dir> is not emptied) and
# prints one line for each entry that is not a plain file, in entry order:
#   symlink <path> <target>   mode 120000: a regular file holding the link target
#   submodule <path> <commit> type commit: not written
#   lfs <path>                a blob that starts with "version https://git-lfs.github.com/spec/v1":
#                             written as the pointer file
#   not-written <n>           entry number n (counted from 1) has a path with a newline or a
#                             backslash, with an empty, "." or ".." component, a ".git" or
#                             "git~1" component in any letter case, or a leading
#                             slash, is a mode 120000 blob that holds a newline (its target
#                             would need more than one line), or, where the destination's
#                             file system ignores case (found by one probe file in
#                             <dest dir>), one whose path, or a folder of it, differs only
#                             in case from an entry already written or from a folder of
#                             one, clashes as a file against a folder, or is already
#                             there: nothing is written for it
# <dest dir> is expected to hold no file of an earlier export (the caller removes the tree
# first); where case is ignored, a file already there is listed, not overwritten. The case
# comparison of the entries folds ASCII only; the file already there catches the rest.
# Mode 100755 gives the executable bit; any other blob is a regular file. Blob bytes come
# from one "git -C <repo> cat-file --batch" stream fed from a file of ids, copying exactly
# <size> bytes per reply header and dropping the LF after them with "head -c", which does
# not read ahead in GNU coreutils; with any other head each blob is written by
# "git -C <repo> cat-file blob <id>" instead. Objects are read, never checked out, so no
# filter, driver or attribute runs.
#
# Exit codes of this script's own: 120 on a usage error (an unknown word, the wrong number
# of arguments, an empty argument, a <sha> or <dest dir> that starts with a dash); 121 on
# its own IO failure (no temporary folder, an unreadable <lstree file>, an entry that
# does not parse, a folder or file that cannot be made, an object the repository does not
# hold). Each is one line on stderr that starts "export:". Any
# other code, and all other stderr, is git's.
#
# Every backslash of every argument, and of this script's own path, is turned into a
# forward slash before anything else.
#
# POSIX sh plus awk; the awk program uses only features that mawk, gawk, and BSD awk all
# accept. Values reach awk through the environment, so a backslash in a path is kept.
set -u

self=$(printf '%s' "$0" | tr '\\' '/')
argc=$#
while [ "$argc" -gt 0 ]; do
	arg=$1
	shift
	set -- "$@" "$(printf '%s' "$arg" | tr '\\' '/')"
	argc=$((argc - 1))
done

usage() {
	printf 'export: usage: sh %s tree-size <repo> <sha> | export-tree <repo> <lstree file> <dest dir>\n' "$self" >&2
	exit 120
}
say() {
	printf 'export: cannot %s: %s\n' "$1" "$2" >&2
}
fail() {
	say "$1" "$2"
	exit 121
}

tmp=
cleanup() {
	[ -z "$tmp" ] || rm -rf "$tmp"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

make_tmp() {
	tmp=$(mktemp -d 2>/dev/null) || fail "make a temporary folder" "${TMPDIR:-/tmp}"
}

tree_size() {
	case $2 in -*) usage ;; esac
	make_tmp
	git -C "$1" ls-tree -r -l --full-tree "$2" > "$tmp/ls"
	st=$?
	[ "$st" -eq 0 ] || exit "$st"
	awk '{
		t = index($0, "\t")
		if (t == 0) next
		if (split(substr($0, 1, t - 1), a, " ") == 4 && a[2] == "blob") sum += a[4]
	}
	END { printf "%.0f\n", sum }' "$tmp/ls" || fail "sum" "$tmp/ls"
}

# One plan line per entry (tag, then the id, the entry number and the path; x and its number;
# s, the commit and the path), read on file
# descriptor 4; each blob's bytes come from standard input when stream is 1.
emit() {
	lastdir=
	while IFS= read -r line <&4; do
		tag=${line%% *}
		rest=${line#* }
		if [ "$tag" = x ]; then
			printf 'not-written %s\n' "$rest"
			continue
		fi
		oid=${rest%% *}
		path=${rest#* }
		if [ "$tag" = s ]; then
			printf 'submodule %s %s\n' "$path" "$oid"
			continue
		fi
		rest=$path
		n=${rest%% *}
		path=${rest#* }
		out=$dest/$path
		if [ "$stream" -eq 1 ]; then
			IFS=' ' read -r hoid htype hsize || return 119
			if [ "$htype" != blob ]; then
				say "read object" "$oid"
				return 121
			fi
		fi
		if [ "$fold" -eq 1 ] && { [ -e "$out" ] || [ -L "$out" ]; }; then
			printf 'not-written %s\n' "$n"
			if [ "$stream" -eq 1 ]; then
				head -c "$hsize" > /dev/null
				head -c 1 > /dev/null
			fi
			continue
		fi
		dir=${out%/*}
		if [ "$dir" != "$lastdir" ]; then
			mkdir -p "$dir" 2>/dev/null || { say "make" "$dir"; return 121; }
			lastdir=$dir
		fi
		printf '' 2> /dev/null > "$out" || { say "write" "$out"; return 121; }
		size=$lfsn
		if [ "$stream" -eq 1 ]; then
			size=$hsize
			head -c "$size" > "$out" || { say "write" "$out"; return 121; }
			head -c 1 > /dev/null
		else
			git -C "$repo" cat-file -e "$oid"
			st=$?
			if [ "$st" -eq 1 ]; then
				say "read object" "$oid"
				return 121
			fi
			[ "$st" -eq 0 ] || return "$st"
			git -C "$repo" cat-file blob "$oid" > "$out" || return $?
		fi
		if [ "$tag" = l ]; then
			if [ "$(wc -l < "$out")" -ne 0 ]; then
				rm -f "$out"
				printf 'not-written %s\n' "$n"
				continue
			fi
			target=$(cat "$out")
			printf 'symlink %s %s\n' "$path" "$target"
			continue
		fi
		if [ "$tag" = e ]; then
			chmod +x "$out" || { say "set the executable bit of" "$out"; return 121; }
		fi
		if [ "$size" -ge "$lfsn" ] && head -c "$lfsn" "$out" | cmp -s - "$tmp/lfs"; then
			printf 'lfs %s\n' "$path"
		fi
	done
}

export_tree() {
	repo=$1
	lst=$2
	dest=$3
	case $dest in -*) usage ;; esac
	{ [ -f "$lst" ] && [ -r "$lst" ]; } || fail "read" "$lst"
	make_tmp
	mkdir -p "$dest" 2> /dev/null || fail "make" "$dest"
	probe=$dest/.export-case-probe-$$
	printf '' 2> /dev/null > "$probe" || fail "write" "$probe"
	fold=0
	[ ! -e "$dest/.EXPORT-CASE-PROBE-$$" ] || fold=1
	rm -f "$probe"
	esc=
	o=
	for o in 001 002 003 004 005 006 007 010; do
		if [ "$(LC_ALL=C tr -cd "\\$o" < "$lst" | wc -c)" -eq 0 ]; then
			esc=$(printf "\\$o")
			break
		fi
	done
	[ -n "$esc" ] || fail "find a free byte in" "$lst"
	set2=$(printf '\\%s\\n' "$o")
	lfs='version https://git-lfs.github.com/spec/v1'
	lfsn=${#lfs}
	{ printf '%s' "$lfs" > "$tmp/lfs" && printf '' > "$tmp/plan" && printf '' > "$tmp/ids"; } || fail "write" "$tmp"
	bad=$(LC_ALL=C tr '\n\000' "$set2" < "$lst" | EXPORT_ESC=$esc EXPORT_FOLD=$fold EXPORT_PLAN=$tmp/plan EXPORT_IDS=$tmp/ids LC_ALL=C awk '
	BEGIN {
		esc = ENVIRON["EXPORT_ESC"]
		fold = ENVIRON["EXPORT_FOLD"]
		plan = ENVIRON["EXPORT_PLAN"]
		ids = ENVIRON["EXPORT_IDS"]
	}
	{
		t = index($0, "\t")
		if (t == 0) { print NR; exit 2 }
		n = split(substr($0, 1, t - 1), f, " ")
		path = substr($0, t + 1)
		if (n != 3 || f[1] !~ /^[0-7]+$/ || f[3] !~ /^[0-9a-f]+$/ || (length(f[3]) != 40 && length(f[3]) != 64) || (f[2] != "blob" && f[2] != "commit")) { print NR; exit 2 }
		p = "/" path "/"
		lp = tolower(p)
		if (index(path, esc) || index(path, "\\") || index(p, "//") || index(p, "/./") || index(p, "/../") || index(lp, "/.git/") || index(lp, "/git~1/")) { print "x " NR > plan; next }
		if (f[2] == "commit") { print "s " f[3] " " path > plan; next }
		if (fold == 1) {
			m = split(path, c, "/")
			clash = 0
			pre = ""
			for (i = 1; i <= m; i++) {
				pre = (i == 1) ? c[1] : pre "/" c[i]
				k = tolower(pre)
				kd = (i < m) ? "d" : "f"
				if (k in kind && (kind[k] != kd || spell[k] != pre)) clash = 1
			}
			if (clash) { print "x " NR > plan; next }
			pre = ""
			for (i = 1; i <= m; i++) {
				pre = (i == 1) ? c[1] : pre "/" c[i]
				k = tolower(pre)
				kind[k] = (i < m) ? "d" : "f"
				spell[k] = pre
			}
		}
		tag = "f"
		if (f[1] == "120000") tag = "l"
		if (f[1] == "100755") tag = "e"
		print tag " " f[3] " " NR " " path > plan
		print f[3] > ids
	}')
	st=$?
	[ "$st" -eq 0 ] || fail "parse entry $bad of" "$lst"
	case $(head --version 2> /dev/null) in
	*'GNU coreutils'*) stream=1 ;;
	*) stream=0 ;;
	esac
	exec 4< "$tmp/plan"
	if [ "$stream" -eq 1 ]; then
		echo 1 > "$tmp/gitst"
		{ git -C "$repo" cat-file --batch; echo $? > "$tmp/gitst"; } < "$tmp/ids" | emit
		est=$?
		gst=$(cat "$tmp/gitst")
		[ "$est" -ne 121 ] || exit 121
		[ "$gst" -eq 0 ] || exit "$gst"
		[ "$est" -eq 0 ] || fail "read objects of" "$repo"
	else
		emit < /dev/null
		est=$?
		[ "$est" -eq 0 ] || exit "$est"
	fi
}

[ $# -ge 1 ] || usage
for arg in "$@"; do
	[ -n "$arg" ] || usage
done
op=$1
shift
case $op in
tree-size)
	[ $# -eq 2 ] || usage
	tree_size "$1" "$2"
	;;
export-tree)
	[ $# -eq 3 ] || usage
	export_tree "$1" "$2" "$3"
	;;
*) usage ;;
esac
