# Contributing to Avatar

Thanks for helping build Avatar.

## Development setup

```powershell
# Backend
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe -m mypy src
.\.venv\Scripts\python.exe -m pytest

# Web
cd ..\web
npm install
npm run build
npm test
```

## Guidelines

- Keep changes consistent with the existing structure and style.
- Add or update tests for behaviour changes.
- Never commit secrets, `.env` files, personal photos, voice samples or generated media.
- Public-facing AI features must stay honest: show capability status, label AI-generated media
  where required, and require explicit user approval before consequential actions.
- Use conventional commit messages (`feat:`, `fix:`, `docs:`, `test:`, `ci:`, `refactor:`).
