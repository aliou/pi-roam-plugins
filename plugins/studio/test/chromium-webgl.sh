#!/bin/sh
for flag do
  shift
  case "$flag" in
    --disable-gpu) ;;
    --disable-features=*) set -- "$@" "$flag,IsolateSandboxedIframes" ;;
    *) set -- "$@" "$flag" ;;
  esac
done
exec "${STUDIO_CHROMIUM_BIN:?}" --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader "$@"
