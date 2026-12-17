"""Publie la version actuelle de l'extension : augmente le numéro de version, copie les fichiers, envoie sur GitHub.

Usage : python -I publier.py "ce qui a changé"
Chez l'auteur, Chrome se recharge tout seul grâce au nouveau numéro ; chez les amis, le programme de mise à jour le télécharge.
À ne lancer qu'une fois les contrôles passés : ce qui est publié s'installe automatiquement.
"""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT.parent / "Roblox-Suivi-0.2.1"
DEST = ROOT / "extension"
KEEP = {".js", ".json", ".html", ".css", ".png", ".svg"}


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], check=True, capture_output=True, text=True, encoding="utf-8").stdout


def files(folder):
    return {p.name: p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in KEEP}


def main():
    message = sys.argv[1] if len(sys.argv) > 1 else "Mise à jour"
    new = files(SOURCE)
    old = files(DEST) if DEST.exists() else {}
    same = set(new) == set(old) and all(new[n].read_bytes() == old[n].read_bytes() for n in new)
    if same:
        print("Rien de nouveau à publier.")
        return
    manifest = SOURCE / "manifest.json"
    text = manifest.read_bytes().decode("utf-8")
    version = json.loads(text)["version"]
    if old:  # première publication : on garde la version actuelle
        a, b, c = (int(x) for x in version.split("."))
        version = f"{a}.{b}.{c + 1}"
        manifest.write_bytes(re.sub(r'("version"\s*:\s*")[^"]+(")', rf"\g<1>{version}\g<2>", text, count=1).encode("utf-8"))
    DEST.mkdir(exist_ok=True)
    for name in set(old) - set(new):
        (DEST / name).unlink()
    for name, path in files(SOURCE).items():
        shutil.copyfile(path, DEST / name)
    git("add", "-A")
    git("commit", "-m", f"{version} : {message}\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>")
    git("push", "-u", "origin", "main")
    print("Publié :", version)


if __name__ == "__main__":
    main()
