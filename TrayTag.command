#!/bin/bash

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

# Kill any existing instance on port 3000
lsof -ti:3000 | xargs kill -9 2>/dev/null
sleep 0.5

# Install dependencies if needed
cd "$DIR"
if [ ! -d "node_modules" ]; then
  echo "  Installing dependencies (first run only)..."
  npm install --silent
fi

# Start server
node server.js &
SERVER_PID=$!

# Wait until server is responding
echo "  Starting TrayTag..."
for i in {1..20}; do
  sleep 0.5
  if curl -s http://localhost:3000 > /dev/null 2>&1; then
    break
  fi
done

open http://localhost:3000

echo ""
echo "  ✓ TrayTag running at http://localhost:3000"
echo "  Close this window to stop the server."
echo ""

wait $SERVER_PID
