# ApplyTrack 1.5.2

No form loses what you typed any more, and a round of bugs found by walking through every form and flow.

## Forms keep what you typed

- **Cancelling the file window closed the whole form.** Choosing "Upload a file" and then pressing Cancel in the file window threw away everything in Add job (and in every other form with a file). The form now stays exactly as it was.
- **Nothing is thrown away without asking.** If you have typed or picked anything, then pressing Esc, clicking outside the window, the × or Cancel asks "Discard what you entered?", with **Keep editing** and **Discard**. An untouched form still closes straight away.
- **Closing ApplyTrack asks too.** Closing the app window while a form holds unsaved changes asks "Close ApplyTrack without saving?" first. With background mode on, the window only hides, so the form is still there when you come back.

## Other bugs fixed

- **Save did nothing.** An empty checklist item, note or other required row stopped Save without any message. The form now says which field is missing, marks it in red and scrolls to it.
- **CV drops refused an email address.** "Where you dropped it" says an email address is fine, but saving one failed. It now takes a web page, an email address or a place, such as a front desk. Only links to other kinds of addresses are refused, for safety.
- **No Undo after the trash or archive.** Moving a job or CV drop to the trash, or archiving an academic record, now shows **Undo** for 8 seconds.
- **A list could close by itself.** After typing a long name, the next drop-down list (such as Country) could close the moment it opened. Lists now close only when the page itself scrolls.
- **Long calendar entries were cut off with no way to read them.** Hover over an entry in the Day, Week or Month view to see the full title.

## How this was checked

`scripts/check-webkit-e2e.sh` drives the real app in WebKitGTK against throwaway data. It covers empty, very long and special-character input, double-clicked Save, a cancelled file window, Esc, clicking outside, ×, Cancel, edit, status changes, trash, Undo, restore, delete forever, archive, filters, the calendar, documents, Insights, Settings and fast page switching, and checks the layout at 1846×1006, 1280×720 and 1000×640.

No storage change.
