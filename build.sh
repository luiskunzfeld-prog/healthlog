#!/bin/sh
# Nach jeder Änderung an app.jsx ausführen: erzeugt app.js (vorab übersetzt)
npx --yes esbuild@0.25 app.jsx --format=iife --target=es2019 --minify --charset=utf8 --outfile=app.js
