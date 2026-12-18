WebHack {{VERSION}}
==================

A 3D dungeon crawler that runs in your web browser. This download has everything it needs; there
is nothing else to install.

Starting the game
-----------------

Windows: double-click WebHack.exe. If Windows SmartScreen says it protected your PC, click
  "More info", then "Run anyway". If Windows Firewall asks, allow access on private networks so
  friends on your network can join (you can still play alone if you don't).

macOS: double-click WebHack. If macOS says it can't check the app for malicious software (builds
  made without the developer's Apple certificate), open System Settings > Privacy & Security,
  scroll down, click "Open Anyway" next to WebHack, and confirm.

Linux: run ./WebHack from a terminal, or double-click it in your file manager.

A window opens with the game's addresses, and the game opens in your default browser. If it
doesn't, open http://localhost:3000/ yourself (the window shows the exact address). Keep that
window open while you play; close it, or press Ctrl+C in it, to stop the game.

Keep the app folder next to the WebHack program: it holds the game's 3D models and code.

Saved games live in your browser, so they're kept between runs.

Playing together
----------------

Whoever runs WebHack hosts a shared dungeon. On the host's computer, open the "Shared dungeon"
address the window shows (http://localhost:3000/?online). Friends on the same network open one of
the http://<address>:3000/?online addresses the window lists.

Each shared dungeon has a leaderboard (on the character sheet, C). The host keeps it in the data
folder next to the WebHack program, so it lasts between runs. Delete data/leaderboard.json to
start it over.

Options
-------

  --port 4000     use another port (by default 3000, or the next free one)
  --no-browser    don't open the browser

Source code and license: https://github.com/jnaujok/WebHack (Apache-2.0)
