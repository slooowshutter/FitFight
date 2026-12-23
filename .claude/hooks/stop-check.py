"""Claude Code Stop hook: runs the quick part of scripts/check.sh and shows Claude what failed.

The web and iPhone tests take minutes on a busy Mac, so agents run those by hand and CI always does.
"""

import json
from pathlib import Path
import subprocess
import sys

# One block per stop. A failure that came with develop would otherwise keep Claude working on it forever.
if json.load(sys.stdin).get("stop_hook_active"):
    sys.exit(0)

script = Path(__file__).resolve().parents[2] / "scripts/check.sh"
check = subprocess.run([script, "static"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
if check.returncode:
    reason = "scripts/check.sh static failed. Fix what your change broke. If the failure is not yours, say so and stop.\n\n"
    print(json.dumps({"decision": "block", "reason": reason + check.stdout[-4000:]}))
