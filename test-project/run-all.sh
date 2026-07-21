#!/bin/bash
# run-all.sh — Execute all manual tests sequentially
# Usage: bash run-all.sh

set -e
ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo ""
echo "========================================"
echo "  Envium Manual Test Suite"
echo "  $(date)"
echo "========================================"
echo ""

cd "$ROOT_DIR"

# Check if dependencies are installed
if [ ! -d "node_modules" ]; then
    echo "Installing dependencies..."
    npm install
    echo ""
fi

# Run each test script
SCRIPTS=(
    "01-basics"
    "02-groups"
    "03-events"
    "04-casting"
    "05-auto-group"
    "06-production"
    "07-multi-env"
)

FAILED=0
PASSED=0

for script in "${SCRIPTS[@]}"; do
    echo "----------------------------------------"
    echo "  Running: ${script}.ts"
    echo "----------------------------------------"
    
    if npx tsx "src/${script}.ts"; then
        echo "  ✅ ${script}.ts PASSED"
        PASSED=$((PASSED + 1))
    else
        echo "  ❌ ${script}.ts FAILED (exit code: $?)"
        FAILED=$((FAILED + 1))
    fi
    
    echo ""
done

echo "========================================"
echo "  Results: ${PASSED} passed, ${FAILED} failed"
echo "========================================"

exit $FAILED
