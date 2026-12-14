#!/usr/bin/env python3
"""Run the 10K streak flame's real load and count over saved and fresh own profiles."""

from pathlib import Path
import re
import subprocess
import tempfile


root = Path(__file__).resolve().parents[1]
streak = (root / "FitFight/TenKStreak.swift").read_text()
you = (root / "FitFight/YouView.swift").read_text()
health = (root / "FitFight/HealthKitStepsStore.swift").read_text()


def closing(text, opening):
    depth = 1
    for position in range(opening + 1, len(text)):
        depth += (text[position] == "{") - (text[position] == "}")
        if depth == 0:
            return position
    raise ValueError("Unclosed body")


def body_after(text, marker):
    opening = text.index("{", text.index(marker))
    return text[opening + 1:closing(text, opening)]


def function(text, signature):
    start = text.index(signature)
    return text[start:closing(text, text.index("{", start)) + 1] + "\n"


badge = streak[streak.index("struct TenKStreakBadge"):streak.index("struct TenKStreakDrawer")]
drawer = streak[streak.index("struct TenKStreakDrawer"):]
source = (root / "tests/TenKStreakTests.swift").read_text()
for marker, implementation in {
    "// PROFILE_CACHE_PREFIX": re.search(r"static let profileCachePrefix = .*", you).group(),
    "// SAVED_STEPS": function(health, "struct SavedSteps: Codable"),
    "// STREAK_COUNT": function(drawer, "    static func current("),
    "// APPEAR": body_after(badge, ".task(id: session.authSession?.user.id)"),
    "// RETURN_TO_APP": body_after(body_after(badge, ".onChange(of: scenePhase)"), "Task"),
    "// BADGE_LOAD": function(badge, "    private func load("),
}.items():
    source = source.replace(marker, implementation)

with tempfile.TemporaryDirectory(prefix="fitfight-ten-k-streak-") as directory:
    generated = Path(directory) / "TenKStreakTests.swift"
    binary = Path(directory) / "ten-k-streak-tests"
    generated.write_text(source)
    subprocess.run([
        "swiftc", "-swift-version", "5", "-parse-as-library",
        str(root / "FitFight/SharedProfile.swift"), str(generated), "-o", str(binary),
    ], check=True)
    subprocess.run([str(binary), str(root / "contracts/fixtures/shared-profile-statistics.json")], check=True, timeout=20)
