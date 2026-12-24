Sankyo Chat data folder
=======================

All messages live in this folder. Staff need Modify access here (and only here).

  workspace.json        workspace settings, signed by the admin
  users\                profiles and password-protected security keys
  presence\             who is online (one small file per person)
  channels\             one folder per channel / conversation, one sub-folder per day
  files\                attachments (direct-message files are encrypted)
  inbox\                feedback for the super admin (encrypted)
  admin\                admin actions (renames, removals, resets), each signed by the admin
  office\               the old Office floor (before 1.21): live walking positions
  village\              Sankyo Village: one signed file per person (house, coins, guestbook notes)
  hunt\                 Treasure hunt finds, one folder per day (kept 62 days)
  draw\                 Draw & Guess rounds: drawing, guesses, results (kept 62 days)

Do not edit or rename files by hand. A copy of this folder is a full backup
(direct messages stay encrypted in the copy).

Hourly backups:   super admin, in the app: Admin settings -> Backups
Folder emptied?   open the app: it offers to copy a backup back into this folder
