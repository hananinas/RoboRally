# Author: Malte Janssen - s254294

{ pkgs }:

let
  mermaid = pkgs.writeShellScriptBin "mermaid-svg" ''
    if [ "$#" -lt 1 ]; then
      echo "Usage: mermaid-svg <diagram.mmd> [output.svg]" >&2
      exit 1
    fi

    config="$(dirname "$1")/mermaid-config.json"
    if [ ! -f "$config" ]; then
      echo "mermaid-svg: no mermaid-config.json beside $1" >&2
      exit 1
    fi

    exec ${pkgs.mermaid-cli}/bin/mmdc \
      --input "$1" \
      --output "''${2:-''${1%.mmd}.svg}" \
      --configFile "$config" \
      --no-font-embed
  '';

  plantuml = pkgs.writeShellScriptBin "plantuml-svg" ''
    if [ "$#" -lt 1 ]; then
      echo "Usage: plantuml-svg <diagram.puml>" >&2
      exit 1
    fi

    exec ${pkgs.plantuml-c4}/bin/plantuml -tsvg "$@"
  '';
in
  [ pkgs.mermaid-cli pkgs.plantuml-c4 mermaid plantuml ]
