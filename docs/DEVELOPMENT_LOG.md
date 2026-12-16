# Development log

## Dec 16, 2026
- Tasks board UI committed and manually verified (project, task, status move + reload, comment). Tasks COMPLETED.
- Live doc co-editing verified with two windows (broadcast, unsaved-edit warning, 409 conflict). Docs COMPLETED.
4-step check still pending, so Tasks is not yet COMPLETED.
- `test_files.py` split into 11 focused tests with a shared `env` fixture.
- `test_realtime.py` de-duplicated (whole file had been pasted twice), now 3 tests.
- Removed duplicate `tests/projects.py`.
- Login card centering fixed.