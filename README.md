# Roblox Tracker (dépôt privé)

- `extension/` : l'extension, telle qu'elle est installée.
- `installateur/` : à envoyer à un ami (Windows + Chrome). Il double-clique sur `INSTALLER.cmd` et colle sa clé d'accès.
- `publier.py` : publie la version actuelle (`python -I publier.py "ce qui a changé"`).

## Créer la clé d'un ami (une par personne)

Sur GitHub : **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**

- Repository access : **Only select repositories** → `Roblox-Tracker`
- Permissions → Repository permissions → **Contents : Read-only**
- Expiration : au choix

Envoie la clé à l'ami en message privé. Pour lui retirer l'accès, supprime sa clé sur la même page.
Ne mets jamais de clé dans ce dépôt ni dans le ZIP de l'installateur.
