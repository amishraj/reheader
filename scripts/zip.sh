#!/bin/sh
# Build a distributable extension zip into dist/.
set -e
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./manifest.json').version")
mkdir -p dist
rm -f "dist/reheader-v$VERSION.zip"
zip -r "dist/reheader-v$VERSION.zip" manifest.json src popup icons LICENSE \
  -x '*.DS_Store'
echo "dist/reheader-v$VERSION.zip"
