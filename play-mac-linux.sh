#!/bin/sh
# Play the FL-01 Site Experience offline (macOS / Linux): needs Python 3
cd "$(dirname "$0")"
( sleep 1; (open http://localhost:8080/play/ 2>/dev/null || xdg-open http://localhost:8080/play/) ) &
python3 -m http.server 8080
