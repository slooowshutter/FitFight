#!/usr/bin/env python3
"""Exercise custom character purchases against controllable StoreKit and API boundaries."""
from pathlib import Path
import platform
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
source = (root / "FitFight/CustomCharacterPurchases.swift").read_text()
source = source.replace("import StoreKit\n", "").replace("import PostHog\n", "")
# Analytics is out of scope here; a no-op stands in for the PostHog SDK.
source += "\nenum PostHogSDK { static let shared = PostHogStub() }\nstruct PostHogStub { func capture(_ event: String, properties: [String: Any]? = nil) {} }\n"
source += (root / "tests/CustomCharacterPurchaseTests.swift").read_text()
with tempfile.TemporaryDirectory(prefix="fitfight-character-tests-") as directory:
    generated = Path(directory) / "CustomCharacterPurchaseTests.swift"
    generated.write_text(source)
    executable = Path(directory) / "character-tests"
    subprocess.run([
        "swiftc", "-swift-version", "5", "-parse-as-library",
        "-target", f"{platform.machine()}-apple-macosx14.0",
        str(root / "FitFight/AppLocalization.swift"), str(root / "FitFight/PurchaseDraft.swift"), str(generated), "-o", str(executable),
    ], check=True)
    subprocess.run([str(executable)], check=True, timeout=20)
