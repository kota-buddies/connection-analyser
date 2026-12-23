CONNECTION ANALYZER - Chrome extension
======================================

INSTALL (one time)
1. Unzip. Move the "connection-analyser" folder somewhere permanent (e.g. Documents).
2. Chrome: go to chrome://extensions and turn ON "Developer mode" (top right).
3. Click "Load unpacked" and pick the "connection-analyser" folder (the one with manifest.json).
4. Pin it: puzzle-piece icon in the toolbar -> pin "Connection Analyzer".

USE
1. Click the icon. The analyzer opens in its own tab.
2. If you have a Connections.csv from an older LinkedIn export, click "Open a CSV or
   ZIP" on the Data & sync page and pick it first. It has companies, titles and emails that are kept.
   Then click "Read from LinkedIn" / "Update from LinkedIn". See NEW IN 3.11.
3. Filter / search, then click the blue "Message" button next to a person.
4. In the side panel, edit the message if you like and click
   "Open LinkedIn & type message".
5. LinkedIn opens their profile, opens the message box and types your message in.
   Read it and click Send yourself. The extension never presses Send.

NEW IN 3.11 - READS YOUR CONNECTIONS PAGE
- In December 2026 LinkedIn stopped putting Connections.csv in its data export, so
  the extension now reads your own Connections page instead. It starts only when you
  press the button, in a minimized window that closes itself when done.
- Stop and Continue: leave the LinkedIn window open and it carries on from the same
  place. If it was closed, it first passes the people already saved, quickly, and then
  carries on; nothing is saved twice.
- Use other tabs and apps as you like, but do not close the minimized LinkedIn window.
  If LinkedIn stops loading people it pauses and says so.
- With a list already loaded: newest first, and it stops after 8 people in a row that
  you already have.
- With nothing loaded it reads everyone, at roughly 10 minutes per 1,000 people.
- Removing the extension deletes its saved list. Use the reload arrow to update it.
- People already in your list keep their company, title and email. New people get
  company and title from their headline. The page does not show email addresses.
- People who are no longer connections are not removed from the list.
- It needs LinkedIn in English to read the connected dates.
- LinkedIn does not allow automated reading of its pages and can limit or close
  accounts for it. Going slowly lowers that risk but does not remove it.

- Titles: "SDE-2" and "Software Development Engineer II" both show as "Software
  Engineer", with the level shown as seniority (Senior). The current job is picked out
  of the headline; former jobs, slogans and certificates are skipped. The original
  stays in the saved file and in search.
- Role and seniority groups have short names (Founder, HR, Product, Sales, Finance...).
  Both lists can be edited in Settings.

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
