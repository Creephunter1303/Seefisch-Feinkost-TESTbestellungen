#!/bin/bash
# Richtet das Backup auf dem Raspberry Pi ein. Legt nur Eigenes an, die Temperaturerfassung (ruuvi) bleibt unberührt.
# Aufruf im Ordner pi_backup:  sudo bash einrichten.sh
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo starten."; exit 1; }
[ ! -e /opt/bestell-backup ] || { echo "Schon eingerichtet. Erst entfernen.sh ausführen."; exit 1; }
python3 -c 'import venv, ensurepip' || { echo "Es fehlt das Paket python3-venv. Nichts geändert."; exit 1; }

read -rp "Öffentlicher Schlüssel (age1…): " EMPF
[[ "$EMPF" =~ ^age1[0-9a-z]{58}$ ]] || { echo "Das ist kein öffentlicher age-Schlüssel. Nichts geändert."; exit 1; }
read -rsp "Datenbank-Verbindung (wird nicht angezeigt): " DB; echo
[[ "$DB" =~ ^postgresql://bestellungen_backup[^[:space:]\'\"]+$ ]] || { echo "Es muss der Zugang bestellungen_backup sein. Nichts geändert."; exit 1; }

id bestell-backup >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin bestell-backup
install -d -m 755 /opt/bestell-backup
install -m 644 backup.py requirements.txt /opt/bestell-backup/
python3 -m venv /opt/bestell-backup/venv
nice -n 19 /opt/bestell-backup/venv/bin/pip install --quiet --only-binary :all: -r requirements.txt
install -d -m 700 /etc/bestell-backup
(umask 077; printf "BACKUP_EMPFAENGER='%s'\nBACKUP_DB='%s'\n" "$EMPF" "$DB" > /etc/bestell-backup/konfig)
install -m 644 bestell-backup.service bestell-backup.timer bestell-wach.service bestell-wach.timer /etc/systemd/system/
systemctl daemon-reload
echo "Erstes Backup …"
systemctl start bestell-backup.service || { journalctl -u bestell-backup.service -n 5 --no-pager; echo "Das erste Backup ging nicht. Zeitplan ist noch aus."; exit 1; }
systemctl enable --now bestell-backup.timer bestell-wach.timer
journalctl -u bestell-backup.service -n 3 --no-pager -o cat
echo "Fertig. Nächste Läufe:"; systemctl list-timers 'bestell-*' --no-pager
