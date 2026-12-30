#!/bin/bash
# Entfernt Programm, Zeitplan und Zugangsdaten vom Pi. Die Backups bleiben liegen, außer mit dem Zusatz: --auch-backups
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo starten."; exit 1; }
systemctl disable --now bestell-backup.timer bestell-wach.timer 2>/dev/null || true
rm -f /etc/systemd/system/bestell-backup.{service,timer} /etc/systemd/system/bestell-wach.{service,timer}
rm -f /var/lib/systemd/timers/stamp-bestell-backup.timer
systemctl daemon-reload
rm -rf /opt/bestell-backup /etc/bestell-backup
if [ "${1:-}" = "--auch-backups" ]; then
  read -rp "Wirklich ALLE Backups löschen? Zum Bestätigen LÖSCHEN eintippen: " JA
  if [ "$JA" = "LÖSCHEN" ]; then rm -rf /var/lib/bestell-backup; userdel bestell-backup 2>/dev/null || true; echo "Alles entfernt."; exit 0; fi
fi
echo "Entfernt. Die Backups liegen noch in /var/lib/bestell-backup."
