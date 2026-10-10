Fixed the Bash 3.2 empty-array failure and added the no-deploy-root delete regression. All guard invocations in the fixture test now use `/bin/bash`.

Changed files:

- [scripts/footprint-guard.sh](/Users/adhitya/Projects/ayc/scripts/footprint-guard.sh)
- [scripts/test/footprint-guard.sh](/Users/adhitya/Projects/ayc/scripts/test/footprint-guard.sh)

Verification:

- `/bin/bash -n scripts/footprint-guard.sh scripts/test/footprint-guard.sh` — passed.
- `/bin/bash scripts/test/footprint-guard.sh` — exit 0; `PASS delete mode removes idle output under /bin/bash when no deploy root exists`. All other fixture assertions passed.