#!/usr/bin/env bash
set -euo pipefail

echo "[1/4] Checking repository structure..."
for f in .gitignore .env.example README.md docs/architecture.md docs/mongodb-schema.md docs/ubuntu-setup.md; do
  if [[ ! -f "$f" ]]; then
    echo "ERROR: Missing expected file: $f"
    exit 1
  fi
done

echo "[2/4] Ensuring no .env or secret files exist in git index..."
if git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$' >/dev/null 2>&1; then
  echo "ERROR: Sensitive .env file is tracked in git!"
  exit 1
fi

echo "[3/4] Validating .env.example keys..."
for key in MONGODB_URI MONGODB_DB_NAME JWT_SECRET_KEY JUDGE_PROVIDER NEXT_PUBLIC_API_BASE_URL; do
  if ! grep -q "^${key}=" .env.example; then
    echo "ERROR: Missing ${key} in .env.example"
    exit 1
  fi
done

echo "[4/4] Verifying MongoDB connectivity (credentials hidden)..."
mongosh --quiet --eval "const r = db.adminCommand({ ping: 1 }); if (!r.ok) { quit(1); } print('MongoDB ping ok=' + r.ok);"

echo "Phase 1 verification PASSED."
