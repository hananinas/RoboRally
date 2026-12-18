# Author: Malte Janssen - s254294

{ pkgs }:

let
  docs = pkgs.writeShellScriptBin "openapi-docs" ''
    if [ "$#" -lt 1 ]; then
      echo "Usage: openapi-docs <openapi.yaml> [output-file]" >&2
      exit 1
    fi

    exec ${pkgs.redocly}/bin/redocly build-docs \
      "$1" \
      --disableGoogleFont \
      --output "''${2:-./build/openapi.html}"
  '';
in
  [ pkgs.redocly docs ]
