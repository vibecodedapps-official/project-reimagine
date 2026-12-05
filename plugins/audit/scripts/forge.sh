#!/bin/sh
# forge.sh: the forge reads of stage 1 and of resume, as nine subcommands.
#
# Usage:
#   sh forge.sh partial-clone <repo>
#   sh forge.sh flagged <repo>
#   sh forge.sh gh-hosts <host>
#   sh forge.sh pr-field <json file> <field>
#   sh forge.sh collisions <open-prs.json> <PR number> <limit> <paths file> <sink>
#   sh forge.sh pr-hash <pr.json> <sink>
#   sh forge.sh review-comments <host> <owner> <repo> <n> <sink>
#   sh forge.sh issue <host> <owner> <repo> <n> <sink>
#   sh forge.sh parent <host> <owner> <repo> <n> <sink>
#
# partial-clone prints the keys of the repository's config that mark a partial clone: each
# remote.<name>.promisor that git reads as the boolean true, extensions.partialclone and
# each remote.<name>.partialclonefilter, whatever the promisor value. Exit 0 a partial
# clone, a promisor value git cannot read as a boolean included (git's message on
# stderr); 1 none; git's code for any other failure. flagged prints the number of paths
# that git ls-files -v, run with core.fsmonitor off, tags S, h or s, read whole from a temporary file; git's code when
# ls-files fails. gh-hosts prints the
# number of hosts gh is logged in to for <host>, with CR stripped. pr-field prints one
# field of a `gh pr view` JSON file, with CR stripped: <field> is headRefOid, headRefName,
# baseRefName, baseRefOid, url, number, state, title or mergeCommit, which prints the oid of
# the merge commit, or nothing when the file has none. collisions reads <paths file>, one
# repo-relative path per line (a trailing CR is stripped, an empty line is skipped), and
# runs collisions.sh beside this script on <open-prs.json>, <PR number>, <limit> and
# those paths. pr-hash, review-comments, issue and parent write the projection of the
# stage-1 forge file that the source's step names: jq on <pr.json>, and gh for <host>,
# <owner>, <repo> and the pull request or issue <n>. Each gives its output to the sink.
#
# The sink is the last words of a call:
#   file <path>    stdout to <path> through a temporary file in its folder (made first,
#                  with its parents); the move happens whatever the exit, so a failed
#                  read leaves its, possibly empty, file
#   append <path>  stdout appended to <path> (created when missing, parents made)
#   hash           on exit 0, prints the git hash-object --no-filters hash of the
#                  output; on any other exit prints nothing
#   null           stdout discarded
#   print          stdout passed through
#
# Every backslash of every argument and of this script's own path is turned into a
# forward slash before anything else. An argument is a path, an id, a ref, a number or a
# fixed word, never program text: this script holds every program text.
#
# A signal ends the script with 128 plus its number (129, 130, 143) after its temporary
# file is removed. A path may start with a dash: it is given to each program that takes
# options after --.
#
# Exit 120 with one line on stderr `forge: usage: <what>` on a usage error: the count, an
# unknown subcommand, field or sink word, an empty argument or one with a line break, a
# host, owner or repo that holds a character outside letters, digits and ._:- or starts
# with -, a number that is not digits (collisions checks no number: it passes on
# collisions.sh's own refusal and status). Exit 121 with one line `forge: cannot <what>:
# <path>` when this script itself cannot read, make, write or move a file. Any other
# code, and all other stderr, is the wrapped program's (git, gh, jq, collisions.sh).
# Nothing is run on exit 120 or 121 from a check made before the run.
#
# POSIX sh plus awk is the style of the scripts beside it; this one needs no awk.
set -u

bs='\'
# fix <value>: sets $fixed to the value with every backslash turned into a forward slash.
fix() {
	fv=$1
	fixed=
	while :; do
		case $fv in
		*"$bs"*)
			fixed=$fixed${fv%%"$bs"*}/
			fv=${fv#*"$bs"}
			;;
		*) break ;;
		esac
	done
	fixed=$fixed$fv
}
fix_n=$#
while [ "$fix_n" -gt 0 ]; do
	fix "$1"
	shift
	set -- "$@" "$fixed"
	fix_n=$((fix_n - 1))
done
fix "$0"
here=$(dirname -- "$fixed")

nl='
'
cr=$(printf '\r')
tmpf=
trap '[ -z "$tmpf" ] || rm -f -- "$tmpf"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

usage() {
	echo "forge: usage: $*" >&2
	exit 120
}
cannot() {
	echo "forge: cannot $1: $2" >&2
	exit 121
}

# the programs, one per subcommand; the arguments are in $a1 to $a4
p_partial_clone() {
	keys=$(git -C "$a1" config --get-regexp '^(extensions\.partialclone|remote\..*\.partialclonefilter)$')
	ks=$?
	[ "$ks" -le 1 ] || return "$ks"
	hit=0
	[ "$ks" -ne 0 ] || hit=1
	pv=$(git -C "$a1" config --type=bool --get-regexp '^remote\..*\.promisor$')
	case $? in
	0)
		while IFS= read -r line; do
			case $line in
			*' true')
				printf '%s\n' "$line"
				hit=1
				;;
			esac
		done <<EOF
$pv
EOF
		;;
	1) ;;
	*) hit=1 ;;
	esac
	[ -z "$keys" ] || printf '%s\n' "$keys"
	[ "$hit" -eq 1 ]
}
p_flagged() {
	tmpf=$(mktemp) || cannot "make a temporary file" "${TMPDIR:-/tmp}"
	git -c core.fsmonitor=false -C "$a1" ls-files -v > "$tmpf" || return $?
	fc=$(grep -c '^[Shs] ' < "$tmpf")
	[ $? -le 1 ] || cannot "read" "$tmpf"
	printf '%s\n' "$fc"
}
p_gh_hosts() {
	gh auth status --json hosts --hostname "$a1" --jq '.hosts | length'
}
p_pr_field() {
	if [ "$a2" = mergeCommit ]; then
		jq -r '.mergeCommit.oid // empty' -- "$a1"
	else
		jq -r ".$a2" -- "$a1"
	fi
}
p_collisions() {
	sh "$here/collisions.sh" "$a1" "$a2" "$a3" "$@"
}
p_pr_hash() {
	jq '{number,url,title,body,state,headRefName,baseRefName,closingIssuesReferences: [.closingIssuesReferences[] | {number, url}],reviews: [.reviews[] | {author: .author.login, state, body, submittedAt}], comments: [.comments[] | {author: .author.login, body, createdAt}]}' -- "$a1"
}
p_review_comments() {
	gh api --hostname "$a1" --paginate "repos/$a2/$a3/pulls/$a4/comments" --jq '.[] | {id, path, line, original_line, commit_id, body, user: .user.login, created_at, updated_at, in_reply_to_id}'
}
p_issue() {
	gh issue view "$a4" -R "$a1/$a2/$a3" --json number,url,title,body,state,labels,comments,closedByPullRequestsReferences --jq '{number,url,title,body,state,labels: [.labels[].name], closed_by: [.closedByPullRequestsReferences[] | {number, url}], comments: [.comments[] | {author: .author.login, body, createdAt}]}'
}
p_parent() {
	gh api --hostname "$a1" graphql -f query='query($owner: String!, $repo: String!, $n: Int!) { repository(owner: $owner, name: $repo) { issue(number: $n) { parent { number url repository { nameWithOwner } } } } }' -f owner="$a2" -f repo="$a3" -F n="$a4" --jq '{parent: (.data.repository.issue.parent | if . then {number, url, repo: .repository.nameWithOwner} else null end)}'
}

[ $# -ge 1 ] || usage "forge.sh partial-clone | flagged | gh-hosts | pr-field | collisions | pr-hash | review-comments | issue | parent, then its arguments"
sub=$1
shift
sunk=0
case $sub in
partial-clone) want=1 producer=p_partial_clone ;;
flagged) want=1 producer=p_flagged ;;
gh-hosts) want=1 producer=p_gh_hosts ;;
pr-field) want=2 producer=p_pr_field ;;
collisions) want=4 sunk=1 producer=p_collisions ;;
pr-hash) want=1 sunk=1 producer=p_pr_hash ;;
review-comments) want=4 sunk=1 producer=p_review_comments ;;
issue) want=4 sunk=1 producer=p_issue ;;
parent) want=4 sunk=1 producer=p_parent ;;
*) usage "unknown subcommand '$sub'" ;;
esac

for v in "$@"; do
	case $v in
	'') usage "an argument is empty" ;;
	*"$nl"*) usage "an argument holds a line break" ;;
	esac
done

# word_ok <value>: a host, owner or repo.
word_ok() {
	case $1 in
	-* | *[!A-Za-z0-9._:-]*) return 1 ;;
	esac
}
# number_ok <value>: digits only.
number_ok() {
	case $1 in
	*[!0-9]*) return 1 ;;
	esac
}

if [ "$sunk" = 0 ]; then
	[ $# -eq "$want" ] || usage "$sub takes $want argument(s), no sink"
else
	[ $# -gt "$want" ] || usage "$sub takes $want argument(s) and a sink: file <path>, append <path>, hash, null or print"
fi
a1=$1
a2=
a3=
a4=
[ "$want" -lt 2 ] || a2=$2
[ "$want" -lt 4 ] || a3=$3
[ "$want" -lt 4 ] || a4=$4
shift "$want"

case $sub in
gh-hosts) word_ok "$a1" || usage "the host holds a character outside letters, digits and ._:- or starts with -" ;;
pr-field)
	case $a2 in
	headRefOid | headRefName | baseRefName | baseRefOid | url | number | state | title | mergeCommit) ;;
	*) usage "unknown field '$a2'" ;;
	esac
	;;
review-comments | issue | parent)
	word_ok "$a1" || usage "the host holds a character outside letters, digits and ._:- or starts with -"
	word_ok "$a2" || usage "the owner holds a character outside letters, digits and ._:- or starts with -"
	word_ok "$a3" || usage "the repo holds a character outside letters, digits and ._:- or starts with -"
	number_ok "$a4" || usage "the number is not digits"
	;;
esac

sink=print
dest=
if [ "$sunk" = 1 ]; then
	sink=$1
	case $sink in
	file | append)
		[ $# -eq 2 ] || usage "the sink $sink takes one path"
		dest=$2
		;;
	hash | null | print) [ $# -eq 1 ] || usage "the sink $sink takes no word after it" ;;
	*) usage "unknown sink '$sink': file <path>, append <path>, hash, null or print" ;;
	esac
fi

# collisions: the paths file, one path per line, becomes the arguments of collisions.sh;
# for the others the arguments left are the sink's, and the program takes none.
set --
if [ "$sub" = collisions ]; then
	[ -f "$a4" ] && [ -r "$a4" ] || cannot "read the paths file" "$a4"
	while IFS= read -r line || [ -n "$line" ]; do
		line=${line%"$cr"}
		if [ -n "$line" ]; then
			set -- "$@" "$line"
		fi
	done < "$a4"
fi

# The destination's folder is made, and the destination checked, before the program runs.
dir=
case $sink in
file | append)
	dir=$(dirname -- "$dest")
	mkdir -p -- "$dir" 2> /dev/null || cannot "make the folder" "$dir"
	[ ! -d "$dest" ] || cannot "write" "$dest"
	;;
esac
case $sink in
append) true 2> /dev/null >> "$dest" || cannot "write" "$dest" ;;
esac

st=0
case $sink in
file)
	tmpf=$(mktemp -- "$dir/.forge.XXXXXX") || cannot "make a temporary file in" "$dir"
	"$producer" "$@" > "$tmpf"
	st=$?
	mv -f -- "$tmpf" "$dest" || cannot "move the output to" "$dest"
	tmpf=
	;;
append)
	"$producer" "$@" >> "$dest"
	st=$?
	;;
hash)
	tmpf=$(mktemp) || cannot "make a temporary file" "${TMPDIR:-/tmp}"
	"$producer" "$@" > "$tmpf"
	st=$?
	if [ "$st" -eq 0 ]; then
		git hash-object --no-filters -- "$tmpf" || cannot "hash the output" "$tmpf"
	fi
	;;
null)
	"$producer" "$@" > /dev/null
	st=$?
	;;
print)
	# gh-hosts and pr-field print with CR stripped; the others pass their bytes through.
	case $sub in
	gh-hosts | pr-field)
		tmpf=$(mktemp) || cannot "make a temporary file" "${TMPDIR:-/tmp}"
		"$producer" > "$tmpf"
		st=$?
		tr -d '\r' < "$tmpf"
		;;
	*)
		"$producer" "$@"
		st=$?
		;;
	esac
	;;
esac
exit "$st"
