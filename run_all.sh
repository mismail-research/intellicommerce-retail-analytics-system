#!/bin/bash

# ======================================================
# IntelliCommerce Control Panel - Mac Launcher
# ======================================================

# Get the directory where this script lives
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "======================================================"
echo " Starting IntelliCommerce Retail Analytics Platform..."
echo "======================================================"

# Function to open a new Terminal window and run a command
open_window() {
  local tab_title="$1"
  local tab_cmd="$2"
  osascript -e "
    tell application \"Terminal\"
      activate
      do script \"echo -ne '\\\\033]0;$tab_title\\\\007'; $tab_cmd\"
    end tell
  "
}

echo "[1/3] Starting Python ML Microservice (Port 5000)..."
open_window "ML Microservice :5000" \
  "cd '$SCRIPT_DIR/ml' && source venv/bin/activate && python app.py"

sleep 0.5

echo "[2/3] Starting Node.js Backend API (Port 4000)..."
open_window "Backend API :4000" \
  "cd '$SCRIPT_DIR/backend' && npm run dev"

sleep 0.5

echo "[3/3] Starting React Frontend Dev Server (Port 5173)..."
open_window "Frontend UI :5173" \
  "cd '$SCRIPT_DIR/frontend' && npm run dev"

echo "======================================================"
echo " All servers launched in separate Terminal windows!"
echo " - ML Service:   http://localhost:5000"
echo " - Backend API:  http://localhost:4000"
echo " - Frontend UI:  http://localhost:5173"
echo "======================================================"
