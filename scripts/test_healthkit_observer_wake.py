#!/usr/bin/env python3
"""Exercise the production Apple Health wake handler: a wake uploads unless an upload already runs."""

from pathlib import Path
import re
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
store = (root / "FitFight/HealthKitStepsStore.swift").read_text()
query = store[store.index("                let query = HKObserverQuery("):store.index("                observerQueries.append(query)")]
constants = "\n".join(re.findall(r"^    private static let \w+(?:: TimeInterval)? = (?:\"[^\"\n]*\"|[\d_ .*]+)$", store, re.M))
completion = store[store.index("private final class ObserverCompletion"):]

source = (root / "tests/HealthKitObserverWakeTests.swift").read_text()
source = source.replace("    // STORE_CONSTANTS", constants)
source = source.replace("        // OBSERVER_QUERY", query.replace("UserDefaults.standard", "self.defaults"))
source = source.replace("// OBSERVER_COMPLETION", completion)
with tempfile.TemporaryDirectory(prefix="fitfight-observer-wake-") as directory:
    generated = Path(directory) / "HealthKitObserverWakeTests.swift"
    binary = Path(directory) / "observer-wake-tests"
    generated.write_text(source)
    subprocess.run(["swiftc", "-swift-version", "5", "-parse-as-library", str(generated), "-o", str(binary)], check=True)
    subprocess.run([str(binary)], check=True, timeout=20)
