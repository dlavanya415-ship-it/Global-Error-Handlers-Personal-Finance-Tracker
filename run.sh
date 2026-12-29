#!/usr/bin/env bash
set -euo pipefail

# One-command test, build, and run helper for Personal Finance Tracker (Level 27)
# Usage:
#   ./run.sh         -> run tests, package jar, and start Spring Boot app
#   ./run.sh test    -> run JUnit 5 + MockMvc verification suite only
#   ./run.sh build   -> package executable jar without starting server
#   ./run.sh run     -> start packaged jar with external config/application.properties

MODE="${1:-all}"
CONFIG_PATH="file:./config/application.properties"
JAR_PATH="target/personal-finance-tracker.jar"

require_tool() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Error: '$1' is required on PATH. Install JDK 21 and Maven 3.9+." >&2
    exit 1
  fi
}

run_tests() {
  echo "==> Running JUnit 5 + MockMvc tests..."
  mvn -B test
}

build_jar() {
  echo "==> Building Spring Boot jar..."
  mvn -B -DskipTests package
}

start_app() {
  if [[ ! -f "$JAR_PATH" ]]; then
    build_jar
  fi
  echo "==> Starting Personal Finance Tracker on port ${SERVER_PORT:-8080}..."
  exec java -jar "$JAR_PATH" --spring.config.location="$CONFIG_PATH"
}

require_tool java
require_tool mvn

case "$MODE" in
  test)
    run_tests
    ;;
  build)
    build_jar
    ;;
  run)
    start_app
    ;;
  all)
    run_tests
    build_jar
    start_app
    ;;
  *)
    echo "Usage: ./run.sh [all|test|build|run]" >&2
    exit 1
    ;;
esac
