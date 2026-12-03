#!/bin/zsh
set -e
cd -- "${0:A:h}"
if ! command -v npm >/dev/null 2>&1; then
  print "Node.js och npm behövs för att starta Forma. Se README.md i projektmappen."
  read "?Tryck Enter för att stänga."
  exit 1
fi
if [[ ! -d node_modules ]]; then
  print "Projektets beroenden saknas. Kör npm ci i projektmappen första gången."
  read "?Tryck Enter för att stänga."
  exit 1
fi
exec npm run app
