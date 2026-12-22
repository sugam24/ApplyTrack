# ApplyTrack 1.10.0

Builds on 1.9.0 (letters and the weekly summary). Local time for the people you write to, and a bug hunt through every page and form. The storage format stays 15.

## Local time: when to email and when not

- Professors, universities, programs, scholarships and jobs show **the time where they are**, how far that is from your own time, and whether it is a **good time to email** (9 AM to 5 PM on a workday there).
- Outside office hours it shows the **next good time on your own clock**. **Remind me then**, on a professor and in **Write email**, puts it in your calendar.
- The dot is green in office hours, yellow early or late on a workday, and grey at night or on a day off.
- The time zone comes from the **city and country** of the university, or the location of the job. The United States, Canada, Australia and Russia have several zones, so add the city with its state, like "Austin, TX". When ApplyTrack cannot tell, it says what to add.
- **Time zone** on a university or a professor is for the few cases where the automatic zone is not right, such as a professor on leave elsewhere.
- Summer time is included. Public holidays are not known. Everything is worked out on your computer.

## Fixed

Data and saving
- Deleting a university that a program still used could keep ApplyTrack from opening the next time. It is now refused, with the program's name, and a folder already in that state opens normally.
- A second click while something was being saved could be lost. Changes now wait their turn.
- Two versions of a CV or letter saved in the same instant could swap places.
- A record holding something this version does not know no longer stops all records from opening.

Forms
- **Add a CV** had no visible button for choosing the file.
- Dates were sometimes guessed from half-typed text ("20 Dec"). A wrong date or time now stays as typed, is explained, and the form does not save until it is right.
- Changing the template in **Write email** no longer throws away a message you edited, and switching between file and text no longer clears what you had.
- "Save and add another" always starts with an empty form.
- A new university was added twice when the program itself still needed a change.

Messages and windows
- Error messages and Undo could be hidden behind an open window. They are now always on top.
- The document viewer could open behind a form, and some images did not show.
- Moving several jobs to the trash gives one Undo for all of them.

Lists, dates and files
- History and "last update" used the UTC day; they now use your own day.
- Calendar files with long non-English titles were folded in the middle of a letter.
- Saving a calendar or text file without ".ics" or ".txt" adds the ending instead of failing.
- The weekly summary named calendar items without a record twice.
- Company watch reads European Greenhouse and Lever boards and SmartRecruiters lists longer than 100 roles.
- First names are right for "Doe, Jane", "John Smith Jr." and "Ludwig van der Berg".

## Going back to 1.9.0

1.9.0 cannot open records where a **Time zone** was chosen by hand. The daily copies in `Backups/` from before that open in both.
