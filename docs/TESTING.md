# Testing

## Backend tests
Run from the `backend` folder:

- All tests: `pytest`
- One file: `pytest tests\test_files.py -v`
- One test: `pytest tests\test_files.py::test_empty_file_is_rejected -v`
- By name: `pytest -k outsider -v`

## What is covered
- `test_files.py`: 11 tests sharing one `env` fixture. Covers the 5 MB boundary, empty files, non-member upload and download, workspace outsider (404), identical bytes, cross-channel access, text-message ids, deleted messages.
- `test_realtime.py`: 3 tests using fake sockets, no database needed.
- `test_projects.py`: pagination and outsider isolation.

## Notes
- Tests go through the HTTP API only, so they survive a change in file storage.
- Tests are slow because they talk to the remote Neon database.

