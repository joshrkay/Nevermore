#!/usr/bin/env bash
# Runs every SQL test in this folder, each in its own throwaway database, and stops reporting
# success unless all of them pass. Needs a Postgres you can create databases on (NOT production):
#
#   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres supabase/tests/run.sh
#
# Standard libpq variables choose the server. Pass test names to run a subset:
#   supabase/tests/run.sh advisor_operations certification
# SQL_TEST_JOBS=2 runs that many files at once. The first runs alone: it makes the roles, which every database on the server shares.
set -uo pipefail

cd "$(dirname "$0")/../.."

if [ "$#" -gt 0 ]; then
  tests=("$@")
else
  tests=()
  for f in supabase/tests/*.sql; do tests+=("$(basename "$f" .sql)"); done
fi
[ -e "supabase/tests/${tests[0]}.sql" ] || { echo "No SQL tests found." >&2; exit 1; }

jobs="${SQL_TEST_JOBS:-1}"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT

# One test, its output kept together and printed when it ends. A failure leaves its name in $out.
run_one() {
  local t="$1" db="eaa_test_$1"
  {
    echo "::group::$t"
    dropdb --if-exists --force "$db" >/dev/null 2>&1
    if ! createdb "$db"; then
      echo "Could not create $db"
      false
    else
      psql -d "$db" -v ON_ERROR_STOP=1 -q -f "supabase/tests/$t.sql" 2>&1 | grep -v "NOTICE:  \(drop cascades\|schema .* does not exist\)\|^DETAIL:  drop cascades"
      [ "${PIPESTATUS[0]}" -eq 0 ]
    fi
    if [ $? -eq 0 ]; then echo "PASS $t"; else echo "FAIL $t"; touch "$out/$t.failed"; fi
    echo "::endgroup::"
    dropdb --if-exists --force "$db" >/dev/null 2>&1
  } >"$out/$t.log" 2>&1
  touch "$out/$t.ran"
  # One write at a time, so two tests that end together don't mix their lines.
  flock "$out/lock" cat "$out/$t.log"
}

run_one "${tests[0]}"
for t in "${tests[@]:1}"; do
  while [ "$(jobs -rp | wc -l)" -ge "$jobs" ]; do wait -n || true; done
  run_one "$t" &
done
wait

failed=()
for t in "${tests[@]}"; do
  # A test that never finished counts as failed, never as passed.
  if [ -e "$out/$t.failed" ] || [ ! -e "$out/$t.ran" ]; then failed+=("$t"); fi
done

if [ "${#failed[@]}" -gt 0 ]; then
  echo "SQL tests failed: ${failed[*]}" >&2
  exit 1
fi
echo "All ${#tests[@]} SQL tests passed."
