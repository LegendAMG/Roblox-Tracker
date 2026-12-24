"""Publie la version actuelle de l'extension : augmente le numéro de version, copie les fichiers, envoie sur GitHub et sur le lien secret.

Usage : python -I publier.py "ce qui a changé"      (ou  python -I publier.py --lien  pour remettre en ligne sans changement)
        python -I publier.py --connexion  (une fois : donne au dossier du lien sa propre connexion Cloudflare)
Chez l'auteur, Chrome se recharge tout seul grâce au nouveau numéro ; chez les amis, le programme de mise à jour le télécharge.
À ne lancer qu'une fois les contrôles passés : ce qui est publié s'installe automatiquement.
"""
import json
import re
import shutil
import subprocess
import sys
import time
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT.parent / "Roblox-Suivi-0.2.1"
DEST = ROOT / "extension"
KEEP = {".js", ".json", ".html", ".css", ".png", ".svg"}
# dossier privé, hors du dépôt : la clé du lien secret n'est jamais envoyée sur GitHub
LINK = ROOT.parent / "Roblox-Tracker-lien"


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], check=True, capture_output=True, text=True, encoding="utf-8").stdout


def files(folder):
    return {p.name: p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in KEEP}


def pack(path, items):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in items:
            z.writestr(name, data)


def deploy():
    result = subprocess.run([shutil.which("wrangler"), "deploy"], cwd=LINK, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if result.returncode:
        hint = "\nLance : python -I publier.py --connexion" if "code: 10000" in result.stdout + result.stderr else ""
        sys.exit("Mise en ligne impossible :\n" + (result.stdout + result.stderr)[-1500:] + hint)
    found = re.search(r"https://[a-z0-9.-]+\.workers\.dev", result.stdout)
    if not found:
        sys.exit("Adresse introuvable après la mise en ligne.")
    return found.group(0)


def online():
    """Met la version publiée derrière le lien secret."""
    if not LINK.is_dir():
        return
    version = json.loads((DEST / "manifest.json").read_text("utf-8"))["version"]
    key = (LINK / "cle.txt").read_text("utf-8").strip()
    address = LINK / "adresse.txt"
    if not address.exists():  # toute première fois : on met en ligne pour connaître l'adresse
        (LINK / "files").mkdir(exist_ok=True)
        (LINK / "files" / "version.json").write_text(json.dumps({"version": version}), "utf-8")
        address.write_text(deploy(), "utf-8")
    link = f"{address.read_text('utf-8').strip()}/{key}/"
    out = LINK / "files"
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir()
    (out / "version.json").write_text(json.dumps({"version": version}), "utf-8")
    pack(out / "extension.zip", [(n, p.read_bytes()) for n, p in sorted(files(DEST).items())])
    installer = [(p.name, p.read_bytes()) for p in sorted((ROOT / "installateur").iterdir()) if p.is_file()]
    pack(out / "RobloxTracker-Installateur.zip", installer + [("lien.txt", link.encode("ascii"))])
    shutil.copyfile(out / "RobloxTracker-Installateur.zip", ROOT.parent / "RobloxTracker-Installateur.zip")
    deploy()
    for _ in range(12):
        try:
            request = urllib.request.Request(link + "version.json", headers={"User-Agent": "RobloxTracker-publier"})
            with urllib.request.urlopen(request, timeout=20) as r:
                if json.load(r)["version"] == version:
                    print("En ligne derrière le lien secret :", version)
                    return
        except OSError:
            pass
        time.sleep(5)
    sys.exit("Le lien ne sert pas encore la nouvelle version.")


def connect():
    """Connexion Cloudflare réservée au dossier du lien : les autres connexions du PC ne la remplacent plus."""
    wrangler = shutil.which("wrangler")
    print("Dans la page qui s'ouvre, choisis le compte Cloudflare qui héberge le lien.")
    subprocess.run([wrangler, "auth", "create", "amis"], cwd=LINK, check=True)
    subprocess.run([wrangler, "auth", "activate", "amis", str(LINK)], cwd=LINK, check=True)
    online()


def main():
    if sys.argv[1:] == ["--connexion"]:
        connect()
        return
    if sys.argv[1:] == ["--lien"]:
        online()
        return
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
    git("commit", "-m", f"{version} : {message}\n\nCo-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>")
    git("push", "-u", "origin", "main")
    print("Publié :", version)
    online()


if __name__ == "__main__":
    main()
