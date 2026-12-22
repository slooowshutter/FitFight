#!/bin/bash
# Every check this machine can run, and the same list CI runs. Exit 0 = green, 1 = red.
# Usage: scripts/check.sh [static] [web] [ios]   (no argument runs all three)
# Not here: database tests, next build and the Simulator build. CI runs those on every pull request.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
for part in "$@"; do
    case "$part" in static|web|ios) ;; *) echo "Unknown part: $part. Use static, web or ios." >&2; exit 2 ;; esac
done
wants() { [[ $parts == *" $1 "* ]]; }
parts=" ${*:-static web ios} "
out="$(mktemp -d)"; export out; trap 'rm -rf "$out"' EXIT

run() { # name, command
    local start=$SECONDS
    if bash -c "$2" > "$out/$1.log" 2>&1; then echo "ok    $1 ($((SECONDS - start))s)"
    else mv "$out/$1.log" "$out/$1.failed"; echo "FAIL  $1 ($((SECONDS - start))s)"; fi
}
swift_test() { # name, files. Every test gets the API fixtures folder; only two read it.
    swiftc -swift-version 5 -target "$(uname -m)-apple-macosx14.0" "${@:2}" -o "$out/$1" && "$out/$1" contracts/fixtures
}
export -f run swift_test

if wants static; then
    run localizations "python3 scripts/check_localizations.py"
    run native-api "python3 scripts/check_native_api_boundary.py"
    run destructive-sql "python3 scripts/forbid-destructive-sql.py"
    run tokens "cmp FitFight/DesignSystem/tokens.json docs/design/source/tokens.json && python3 -m json.tool docs/design/source/tokens.json > /dev/null"
fi

if wants web; then
    # npm writes this file last, so an older one means the lockfile changed since the install.
    [[ web/node_modules/.package-lock.json -nt web/package-lock.json ]] ||
        run web-install "npm --prefix web ci --no-audit --no-fund"
    run web-types "cd web && npx next typegen && npm run typecheck" &
    # The spec reporter prints failed tests last, where the summary below can show them.
    run web-tests "cd web && NODE_OPTIONS=--test-reporter=spec npm test" &
    command -v ruby > /dev/null && run api-contract "ruby -ryaml -e 'YAML.load_file(\"contracts/openapi.yaml\")'"
    wait
fi

if wants ios; then
    if [[ $(uname) == Darwin ]] && command -v swiftc > /dev/null; then
        run update-toasts "swift_test a FitFight/AppUpdateChecker.swift tests/AppUpdateCheckerTests.swift" &
        run remaining-time "swift_test b FitFight/{AppLocalization,RemainingTime}.swift tests/RemainingTimeTests.swift" &
        run image-cache "swift_test c FitFight/RemoteImageCache.swift tests/RemoteImageCacheTests.swift" &
        run api-contracts "swift_test d FitFight/{AppLocalization,AIWorkflowRequest,Media,Profile,FightSnapshot,InAppAlert}.swift tests/APIContractTests.swift" &
        run profile-store "swift_test e FitFight/{SharedProfile,ProfileScreenStore}.swift tests/ProfileScreenStoreTests.swift" &
        wait
        # A new scripts/test_*.py runs here without an edit. The keychain one needs a built app: ios-screenshots.yml runs it.
        find scripts \( -name 'test_*.py' ! -name test_simulator_keychain.py -o -name check_remote_photo_loading.py \) -print0 |
            xargs -0 -P 4 -I{} bash -c 'run "$(basename {} .py)" "python3 {}"'
    else
        echo "skip  iPhone logic tests: they need swiftc on a Mac. CI runs them."
    fi
fi

status=0
for log in "$out"/*.failed; do
    [[ -e $log ]] || continue
    status=1
    printf '\n---- %s failed:\n' "$(basename "$log" .failed)"
    tail -40 "$log"
done
exit $status
