CONNECTION ANALYSER - Chrome extension
======================================

INSTALL (one time)
1. Unzip. Move the "connection-analyser" folder somewhere permanent (e.g. Documents).
2. Chrome: go to chrome://extensions and turn ON "Developer mode" (top right).
3. Click "Load unpacked" and pick the "connection-analyser" folder (the one with manifest.json).
4. Pin it: puzzle-piece icon in the toolbar -> pin "Connection Analyser".

USE
1. Click the icon. The analyser opens in its own tab.
2. Click "Open Connections.csv" (from LinkedIn: Settings & Privacy > Data privacy >
   Get a copy of your data > Connections). It is remembered on this computer,
   so next time it opens straight away. "Forget saved file" removes it.
3. Filter / search, then click the blue "Message" button next to a person.
4. In the side panel, edit the message if you like and click
   "Open LinkedIn & type message".
5. LinkedIn opens their profile, opens the message box and types your message in.
   Read it and click Send yourself. The extension never presses Send.

NEW IN 2.1 - AUTOMATIC SYNC
- Opening the analyser with no data starts the sync by itself and shows its
  progress: Connect -> Archive requested -> LinkedIn prepares it -> Load.
- It works in a background tab that closes itself, using your LinkedIn login.
  While LinkedIn prepares the archive it re-checks every 5 minutes, even with
  the analyser closed, and fills the dashboard when it's ready.
- Only if LinkedIn asks you to sign in / confirm does it show "Open LinkedIn".
- Click the status pill in the top bar to see the sync page at any time.

NEW IN 1.4 - GET FROM LINKEDIN
- Click "Get from LinkedIn" in the analyser. It opens LinkedIn's "Download my data"
  page and, using your existing login:
    * if an archive is already pending, waits for it;
    * if nothing is requested, clicks "Request archive" (type your password if asked);
    * checks every 5 minutes; when ready, downloads it, takes out Connections.csv
      and loads it into the analyser automatically.
  Keep that LinkedIn tab open while waiting (it can take up to ~24 hours).
- You can also drop LinkedIn's ZIP straight onto the analyser - no unzipping.
- Note: since December 2026 LinkedIn's export has only names, profile links and
  connected dates for connections (no companies, titles or emails).

NEW IN 1.3 - dark theme by default, Message button at the end of each row.

NEW IN 1.1
- Outreach tracking: Not contacted / Messaged / Replied / Skip per person,
  with date. "Open LinkedIn & type message" marks them Messaged automatically.
  Filter the table by status; the count shows how many messaged / replied.
- Templates: Catch up, Job search, Congratulations, Referral ask. Pick one in
  the panel, edit it, or add your own under "Edit or add templates".
- Private notes per person, shown under their name in the table.
- Everything is saved on this computer only.

NOTES
- Be signed in to LinkedIn in this Chrome profile.
- A corner note shows how many messages you have prepared today and warns
  after 25: LinkedIn may limit accounts sending many similar messages.
- If LinkedIn changes its page and the box can't be filled, the message is
  copied instead: click Message and paste with Ctrl+V.
- Your file never leaves your computer.
