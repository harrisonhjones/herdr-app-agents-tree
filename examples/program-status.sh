#!/bin/sh
# An example of a program naming its own row in agents-tree, with the OSC 7501 program-status
# protocol (https://www.superlogical.com/rex/docs/build/program-status). Any program can do this;
# herdr-core keeps the report and agents-tree shows:
#   - title: the row's name, when the tab has no name of its own
#   - msg:   what it's doing now, as the name's tooltip
#
# Each report replaces the program's whole record, so send state, app, title and msg together
# every time. title and msg are base64 of UTF-8 text (title up to 192 bytes, msg up to 2048).
#
#   . examples/program-status.sh
#   status working "Fix the login bug" "Running the tests"
#   status idle    "Fix the login bug" "Waiting for review"

status() {
  state=$1 title=$2 msg=$3
  b64() { printf '%s' "$1" | base64 | tr -d '\n'; }
  printf '\033]7501;state=%s:app=%s:title=%s:msg=%s\033\\' \
    "$state" "${STATUS_APP:-my-tool}" "$(b64 "$title")" "$(b64 "$msg")"
}
