# Kakuro

Cross sums, with a combination table, technique-named hints and a six-star
level ladder. Part of the [DanDoku](https://dandoku.com) collection, and served
from `dandoku.com/kakuro/`.

Vite + TypeScript, no runtime dependencies. `npm run dev`, `npm run build`,
`npm test`. MIT licensed so the rest of the collection can share the core.

## Installing

It is a PWA: installable from the browser, and it runs offline. Every puzzle is
generated on the device, so there is no collection to download — the whole app
is about 110 kB and works on a train from the first run.

The worker looks for a new build each time the app comes back to the
foreground, installs it in the background and takes over the page. The code
already running stays as it is until something reloads it, so what comes up is
a notice that a new version is *ready*, with Later and Reload, and it stays on
screen until one of them is chosen. A new worker is not the same thing as an
old page: opening the game after a deploy fetches the new page from the site
and the worker follows it, so the notice is only shown once the page on the
screen has been compared with the one the site is handing out and found to be
behind.

That is also why the check compares *pages* rather than asking the worker.
Asked "is there anything newer than what you have installed?", a worker that
has already installed the new version in the background truthfully says no —
and the player, still running the old page, is told they are on the latest
when they are two builds behind. So the check reads the hashed asset names out
of the page it is running and out of the copy the site is handing out, past
both caches, and compares the two. Vite names every asset after a hash of its
contents, so this needs no version number kept in step and notices a change
that touched only the stylesheet. Installed to a home
screen there is nothing to reload *with* — no address bar, no refresh — so
Settings carries **This app**: the build you are running, and a button that
asks the server now. A new one found there restarts the app once the new
worker is driving it, since reloading any earlier would only serve the old
cache again. The unfinished game is written out by the `pagehide` handler on
the way through. What that button does is the kit's since v7, shared by the
four games — Kakuro had the only one, and its own restarted as soon as the new
worker was driving, which on a quick answer took the words off the screen
before they could be read. The kit's leaves them up for a moment first.

`npm run build` regenerates `dist/sw.js` from the actual build output, so the
precache list always matches the hashed filenames. `npm run icons` redraws the
app icons, and `npm run verify` generates across the whole board-by-level
matrix and reports what each pair costs.

## Rules

Fill the white cells with 1–9. A clue is the total of the run it points at: the
number above the diagonal is the run going *across* from that cell, the one
below it is the run going *down*. No digit repeats within a single run — but it
may repeat elsewhere, which is what makes this not sudoku.

## Controls

The cell holds a *set* of digits: one digit shows as an answer, two or more
show as pencil marks. That single idea explains the whole keypad — and it is
why there is no Notes mode.

| Gesture | Effect |
| --- | --- |
| Tap cell | Select it — on press, not release, so a tap that drifts still lands |
| Tap a keypad digit | Toggle that digit in the cell |
| Hold a digit, or double-tap it | Force it in as the answer, tidying the marks in both its runs |
| Hold Clear | Empty the cell |
| Hold Marks | Pencil in what is possible in every cell — no further, and never wider than what is there |

Keyboard: arrows move, `1`–`9` toggle, `Shift`+digit or a quick double press forces, `Delete` or
`Backspace` clears, `M` fills the marks, `Z` undoes and `Y` redoes. When Check or
Hint is set to need a hold, the matching keys are `Shift+C` and `Shift+H`.

Which digit a key is, and whether `Shift` is held with it, is the kit's
`keys.ts`. The digit is read from where the key sits and not from the character
it makes, since with `Shift` down that character is a sign and which sign
depends on the country. Windows hides the `Shift` on the number pad: with Num
Lock on it sends `Shift`+4 as the left arrow with `Shift` already let go, and
the answer Help promises went in as a pencil mark instead. Nothing else on that
key gives an arrow while Num Lock is on, so the kit reads it back. With Num Lock
off the arrow is an arrow and the number pad moves the picked cell, as it does
in the other games; until 28 December it typed digits here.

Clear and Marks have no keyboard guard, whatever their buttons are set to. The
guard is there because a 44px button is easy to catch with a thumb on the way
to something else; a key press is neither easy to make by accident nor
ambiguous about which key it was, and rubbing a cell out or filling in the
marks costs nothing and undoes. Held to the setting, `Delete` did not clear the
cell and was swallowed doing nothing — the guard broke out of the handler after
the keystroke had already been claimed. Check and Hint keep their `Shift`,
because those two are counted against the puzzle and cannot be given back.

A guarded button goes off on a hold and nothing else. A quick double-tap counts
as a hold on a digit, where it forces the answer, but not on a guard: digits
get double-tapped all the time, and a double-tap that lands on a tool instead
is the very accident the guard is there for. A tap is not ignored in silence,
though, which made a guarded button look broken: it brings up a toast saying
to hold the button. When Check or Hint is guarded, `C` or `H`
without `Shift` says what it needs in the same way. The button, its letter
and the row in Settings are the kit's `holds.ts`, the same in every game
that has such keys.

What a press means — a tap, a double tap, a hold — is the kit's `taps.ts`, and
the nine digits are one control there rather than nine. Bound one by one, a
thumb left resting on a digit was a press of its own: it sat there until the
hold went off, and forced that digit into whatever cell the other hand had
reached by then. A digit now counts even if the finger slid a little before it
lifted, as in the other three games, while a key held and then moved off still
does nothing. A double tap, or a digit pressed twice on the keyboard, takes its
own two taps back before forcing the answer in, so that the gesture stands in
Undo as the one move it was — the kit delivers both taps and then the double,
where this game used to swallow the second. Nothing of the two taps is left in
Redo either. They used to stand there after a double tap on the digit that was
the answer already, which changes nothing, and Redo then took the digit out. The
light under a key that is being held comes from the kit too. Only the mouse drag
that pans a zoomed board is this game's own, in `src/ui/touch.ts`, since no other
game drags its board about.

**Back goes back one thing at a time.** A panel open in a puzzle closes first,
then the puzzle hands over to the main page, and only from the main page does
Back leave the game; Stats opened in a puzzle leads back to the puzzle, then to
the main page, then out. The kit's `back.ts` gives every page and every open
panel an entry of its own in the browser's history, which is what makes that
work installed as a PWA, where the phone's gesture is the only back there is.
One entry shared between them had to be pushed again after each Back, and a
browser passes over an entry added with no touch behind it, so the second Back
in a row used to leave the game from the middle of a puzzle. For the same reason
a swipe back over an open panel went a step too far, the finger having closed
the panel before the phone took it for a swipe. Nothing is added to the history
before the player has touched the page at all.

**A press writes the cells it changed and no others.** The board is built once
and painted in place, but it used to write every cell and every clue out again
at each step: on the 20x20 board that is four hundred cells and their runs for
one digit, and a digit took 0.21 s to appear on board 12 on a phone three times
slower than this machine — long enough to watch it arrive after the finger has
gone. Each cell now remembers what it is showing — its digit, the marks under
it, and whether it is picked, a peer, the same digit, wrong, lit by a hint or
settled — and each run whether its clue is busted or lit, and a paint leaves
alone everything that has not moved. Moving the picked cell went from 0.20 s to
0.07 s on that phone, and from 94–144 ms to 1–2 ms on the 20x20 board here. The
arithmetic behind a paint still runs in full at every step; only the writing to
the screen is skipped.

**The digit is lifted out of the cell's flow as well**, and that is the rest of
it. Writing less took a digit from 0.21 s to 0.13 s and no further, and what
was left was not the game's arithmetic but the browser's: `.digit` sat in the
flow of a grid item, so new text in it had the whole board laid out again, 145
ms of it, and the game waits for every bit of that, because the combination
table asks a cell where it is before deciding which way to dodge and the
question forces the layout there and then. The small marks never cost that,
having been positioned since they were written — nine of them come to 2.5 ms.
Positioned, a digit costs 3 ms, and from the press to the picture is 0.03 s.
Only while the board is not zoomed: zoomed, each positioned digit becomes a
layer of its own and a press gets slower instead, and a zoomed board is the one
place where a digit was never slow.

A rule-out lives only as long as the run it was made about. It says *not these
digits, in these cells, given what is already written* — so the marks are kept
against the digits in the run and dropped the moment one of them changes.
Carried forward, a rule-out made by accident is close to unkillable: one on a
21 down crossed out its only combination every time the run came back to that
shape, surviving a move away and back, a scroll, and even rubbing the run out
and writing it again, with nothing on screen to say why. Pencilling does not
count as a change, since pencil marks are the working, not the answer.

A chip on the combination strip is tapped to pencil it in and held to rule it
out, and both go through the same `bindTap` as the keys. They did not at
first, and the difference cost a player the one combination left in a run: a
touch pointer belongs to the element it came down on until it is lifted, so a
finger that landed on a chip and then dragged the board never left the chip,
the hold ran out, and the chip was crossed out with nothing on screen moving
to say so. For that same reason the strip gives up a press that has moved more
than ten pixels from where it landed: the chips lie over a board that is
dragged, which is most of what a finger does on a 20x20, so a finger that
travels there means neither a tap nor a hold, and a tap alone cannot tell the
difference. A hold tints the chip while it is counting, as the keys do.

The block is two three-by-threes: the nine digits, and the nine tools beside
them drawn rather than named. Along the top, a table for the combinations, a
pencil for Marks and a tick for Check; through the middle, zoom, a bulb for
Hint and pause; along the bottom, undo, redo and a rub-out key for Clear. Four
colours still say which group a key belongs to before you look at the drawing,
and each tool's title says whether it wants holding. A key looks that up at
each press, so a switch turned in Settings counts at once in the puzzle behind
it, and not only in the next one.

**Pause takes the puzzle off the screen**, not just the clock off the wall. A
stopped clock with the board still readable is a way to study it for free, so
the grid is blurred — and so are the two things beside it that are also about
this puzzle, the combination table and any hint left on screen. Neither was
covered by the blur: the table floats over the grid rather than sitting in it,
and beside a wide board it is in the column entirely. They are hidden rather
than blurred, since blurred digits still have the shape of digits, and hidden
rather than removed, so the board does not jump as it goes. The keys stop with
them: a digit, Clear or Undo would be playing blind, and Check or Hint would be
answering a question about a board nobody can see.

Two rows under Display say where the keypad is, the same two in all four
DanDoku games. **Keypad side in landscape** is which side of the board the
whole column stands on where it stands beside it: in Kakuro that is any
window with the room for it, as well as a phone held sideways, and right is
where it has always been. **Keypad orientation** is which way round the
digits and the tools are inside that column, which is what the single row
called Keypad side used to do here: numbers left is where they have always
been, and numbers right puts them under a right thumb with the tools across
from them, as killer-sudoku offers it. Only the two blocks swap: 1 to 9 keeps
its order and the tools keep their rows. Nothing moves by itself — a store
written before the first of these settings existed, an imported backup and a
device taking the games over in a link all arrive without it, and all of them
play on with the column on the right. **Undo**, in the Needs a hold row under Game, guards Undo
and Redo together, as killer-sudoku does — a stray Redo unpicks a move as
surely as a stray Undo — and like Clear and Marks it leaves `Z` and `Y` alone.

**Undo goes back to the empty grid**, however many moves ago that was and however
often the puzzle has been closed since. The moves used to be kept only as long as
the page was open, 500 at most, so a reload or a new version took them all away
and left Undo grey over a half-played grid. They are stored with the game now,
without a limit, and of each move only the cells that it changed, so a thousand
of them take about 12 kB. With twelve games of the largest board stored and a
thousand moves in each, writing them takes about 9 ms on a PC where it took 3,
once in 0.8 seconds at most and never as part of a press. A game stored before
that has no moves, and Undo ends where it was left. Restart begins again with none.
A backup is a file that anybody can edit, so moves that cannot be right are left
out; the kit's `steps.ts`, which keeps them, knows the size of the board but not
which squares are clues, so the game itself refuses moves that would write into one.

It came to that the long way round. Two matching blocks of *words* came first,
and the words had to shrink to twelve pixels to fit a key that size. The sudoku
family's arrangement replaced it — a pad, six labelled buttons two abreast
beside it and a Clear bar across the foot — which read well and ran to four
rows: 193px, nearly a third of a phone. On a phone a kakuro board is limited by
height, so every one of those pixels came off the board. Drawn, a tool needs no
more room than a digit, and three rows are 142px.

**Beside the board**, on anything wider than a phone, the controls and the
table share a column of their own. The table used to stay an overlay there
too, pinned to the foot of a board area far taller than the board, which left
it stranded halfway down the window with the whole of the second column empty
above it. It is read against the grid, so it belongs next to the grid.

The play screen is also allowed the whole window rather than the 56rem the
menus use. 56rem is a reading width, right for text; but the board is square
and takes its size from the *narrower* side of what it is given, so capping
the width capped the board — 556px of grid with 368px of height going spare,
and a 20×20 cell down at 28px for no reason. Uncapped it is 744px and 36px.
The menus stay where they were.

The drawings are SVG rather than text glyphs. As characters, `↶` and `↷` were a
gamble on the font — missing from several UI faces, or arriving at a different
weight and baseline from their neighbours. The bars' `?`, `⚙`, `←` and `⋯` are
drawn for the same reason: as characters the cog came out as a coloured emoji
on some phones, and the dots and the arrow sat at a different height in each
face.

A mode is the wrong shape for this. It was invisible at the moment it counted:
you found out which one you were in from what came up in the cell, and by then
it was a move to undo. Tapping a second digit demoting the answer to two marks
is the same act as tapping the second candidate, and crossing marks off until
one is left answers the cell, so the two ways of playing are one gesture rather
than a switch between them. Only forcing an answer strikes that digit off the
rest of both runs — a tap is far too easy to make by accident to let it change
anything outside its own cell.

**Zoom** trades fitting the board on screen for cells you can actually hit.
Fitted to a phone, a 20×20 gives each cell about fifteen pixels: the answers
survive that but a two-figure clue in half of one does not, and it is well
under the size a thumb can hit. Large and Huge boards therefore open zoomed on
a narrow screen, scrolling inside their pane with the cursor kept in view.
A finger pans it natively; a mouse drags it, since the alternative was the
scrollbar and the combination bar floats over exactly where that lives. The
bar reserved its own height under the board for a while, so the bottom row
could be scrolled clear of it — but that height changes with every digit
entered, and a pane that re-pads itself as you type moves the grid under your
hand. The table moves instead; the grid stays where you put it.

On a phone the table floats over the board, and it stands inside the play area
rather than across it: narrower than the board and off its edges, so the
board's outline runs all the way round the table and the two read as different
things. Flush to the edges it hid the one line that says where the grid stops.
Zoomed, where the grid runs past its window, the window carries that outline
instead — the edge of the board you can actually see.

The board moves before the table has to. With the table under it the grid sits
at the top of its window, so the room the table takes is room the grid was not
using; on anything that does not fill its window the table covers nothing at
all. Where the grid does fill it — a zoomed 16×16 or 20×20 — the table is the
player's to park: drag it by a clue badge and it rests at whichever end of the
board the finger was nearest. The board never gives up a pixel for it, which on
a big board is the scarce thing.

Parked, it stays parked while the play is in the middle of the grid. The bottom
third of the board sends it up and the top third sends it down — on a 16×16,
the bottom six rows and the top six, which are the rows you are on when it is
in the way.

It went by the pixels for a while, moving whenever the across or down run
through the cell overlapped the strip. That is the finer answer and an
unpredictable one: a zoomed board scrolls, so the same row gave a different
place depending on how far the board had been panned, and two cells on one row
could send the table to opposite ends. A rule that can be read off the grid
beats a rule that is exactly right.

The pixels keep one say. A zoomed board scrolled down to its last rows leaves
the row being played at the *top* of the window, which is where the thirds
would send the table — so if the end the row asks for would stand on the
selected cell, and the other end is clear, it goes to the other end instead.

Tapping a cell scrolls the board only when that cell is off screen. It used to
scroll whenever the selection came within a cell of an edge, which slid the
board under the hand and left the same row at a different height from one tap to
the next — and the table, which goes by where things are rather than which row
they are, then dodged differently each time.

The key's arrows show what the next press does: pointing apart to zoom in,
turned inward once zoomed, to come back out. Zooming in never makes the board
smaller — zoomed, a cell is the size a thumb can hit or half as big again as it
was, whichever is bigger. The floor on its own shrank any board whose cells were
already bigger than it, which on a desktop is most of them.

**The table** is a strip over the foot of the board showing what can still go
in the cell you are on, both clues through it at once. A combination reads as
the run itself: the digits already written, in their places, and the ones still
to come bracketed in the gap they go in. A 39 across reading `8 4 _ _ 5 9`
shows as `8 4 (67) 5 9`, so the bracket can be read straight onto the cells it
belongs to without counting along the row. It follows the cursor, tap a
combination to pencil it into the run, hold one to rule it out, and Table folds
it away.

Once the empty cells are no longer one stretch there is no gap the set belongs
in, and putting it in the first says something untrue — `_ _ _ 3 _ 2 _ _` came
out `(456789) 3 · 2 ·`, which reads as six digits going into the first three
cells. So a broken run dots every empty cell and states the set once at the
end: `· 4 · 5 · · = 6789`. The dots also carry how wide each gap is, which the
first-gap bracket threw away.

Only combinations that can actually be *dealt out* are listed — the same
matching test the solver uses — so a set needing a 7 is dropped when every
empty cell of the run crosses a run that already has one. That is both more
useful and much shorter than listing everything that merely adds up.

**Your own pencil marks count too.** A cell marked `2 3` is you saying it is
one of those two, so a set with nothing for it is not on offer: a 10 down
listing `19 28 37 46` comes down to `28 37`. Without that, the strip went on
showing the same dozen sets it showed from the opening position long after the
cells had been narrowed down by hand — the moment it had least to say was the
moment it was saying most. It cuts the other way as well, and that is the point:
marks that cannot be right leave the run with *nothing that fits*, which is
worth being told before the rest of the grid is built on them.

**Over or under, not just wrong.** When a run can no longer come to its clue
the strip says which way it has gone: `over by 3` when what is written has
passed it, `under by 3` when what is left cannot reach it. The empty cells
hold different digits, so there is a least and a most they can come to —
`1+2+3` and `9+8+7` for three of them — and outside those the clue is out of
reach however the digits are dealt. Inside them the sums still work, so a run
with nothing on offer is one the *board* will not take, and that is the case
that still reads `nothing fits`. A full run is the same arithmetic with both
bounds at nought, and it used to read `over by 2` whether it was two past its
clue or two short of it, because the only thing the strip did with the gap was
take its size: two opposite mistakes, one message, and the wrong direction to
go looking in half the time.

**Marks** pencils in what is *possible* in every cell at once — and possible
is where it stops. It also stops at what is already in the cell: a cell with
marks keeps only those of them the rules still allow, so pressing it narrows
and never widens. It wrote the rules' answer straight over the cell until
25 December, which undid the player's own work — a run pencilled with one
combination off the table, `1 2 7 8 9`, came back holding all nine digits. A
cell whose marks the rules rule out *entirely* is the one exception and is
filled afresh, since marks are the player's own statement about a cell and can
be wrong, and a cell left blank would be one told it is impossible with nothing
to say why. A digit is offered when nothing in the rules has ruled it
out: it is not already written in either run through the cell, and it appears
in at least one set that adds up to what that run has left. Working out which
of those survive is the puzzle. Doing that for the player is not saving them
the writing, it is playing for them.

So Marks deliberately does *less* than the table beside the board. The table
lists only combinations that can actually be dealt out across a run's cells —
a real deduction, run through a matching — for the one run you asked about.
Marks writes into two hundred cells at once and nobody asked, so it stops at
the arithmetic. On an untouched grid the two agree, because a cell that can
take any digit can always be dealt one; part-solved is where they part, and
there the matching was cutting 2.58 candidates a cell down to 2.25.

It has been too clever twice. First it filled from the technique solver run to
a standstill — and those rules *place* digits, and a placed digit feeds the
next sweep, so on an easy grid one tap returned a single correct candidate for
every empty cell: the whole answer, in pencil. Measured across the four
boards, 100% of cells came back decided at white belt and 70–93% at black.
Cutting that back to one pass of dealable combinations fixed the back door but
still did the player's narrowing for them. Sums and repeats are where the line
goes. `node tools/marks.ts` prints the comparison.

**Hint** names the technique that cracks the position, explains why it works
and tints the cells it is talking about; it only writes the digit in if asked.
Pressing it again walks another step down the same line of reasoning rather
than repeating itself, which matters because most kakuro deductions rule digits
*out* rather than write one in. **Check** marks digits that disagree with the
unique answer and is counted against the puzzle, so it is held rather than
tapped by default. Hint is a tap unless you turn hold on in Settings.
**Instant check** (off by default) flags a digit that already repeats in a run
or overshoots a clue — it never looks up the answer.

When Check has found something it offers **Rewind**: back to the last position
where everything was still right. Whatever was worked out from a wrong digit is in
doubt as well, and with Undo alone the player had to guess how far back that went.
Redo leads forward again, move by move. The question is the kit's `rewind.ts`, the
same as in the other games, and it keeps off the digits that have just been marked.
Beside the board it stands in the column of the keys, below them where there is the
room. With the keys under the board it stands over them, or at the top of the window
if one of those digits is in its way there. In one of 13 windows it was tried in it
could not keep off: at 320 by 568, with mistakes at both ends of the board, it lay on
one of them. The puzzle menu has Rewind as well, and says there when nothing is wrong.

The note itself keeps off the cells it tints, and off the cell it offers to
write a digit into. Beside the board there is a column it can stand in without
touching the grid at all, under the keys, and that is where it goes whenever
the column has the room. Under the board there is only the board's own window,
so it takes the end of that which leaves the named cells clear, and the
combination table, which stands at one end of the same window, moves off them
first. A run down the length of the board leaves no clear end at all: then the
note goes where it covers fewest of them, and it will shorten itself and scroll
its print if that buys a clear place. The board keeps its size and its position
throughout, and the keys never move, so a second press on Hint lands on Hint.

A finger that taps twice by habit is answered once. When a page takes the place
of another one — the main page, a puzzle, the page that waits for one, the
finished board, Stats — a press that begins within 400 ms and 48 px of the
press that brought it up does nothing, neither the press nor the click the
browser makes of it. The same once a panel has been closed by one of its own
buttons. Resume tapped twice used to write a digit on the board it had just
opened, and Done in Settings over a puzzle did the same; once the stray digit
finished the puzzle. Everything else answers at once: a press in another place,
the same place once the moment has passed, a key, a screen reader, the buttons
of every panel, and the next tap beside a panel, which is meant. A main page
that is only drawn again — another board size, a setting changed under an open
panel, something stored by another copy of the game — sets nothing off, or two
quick taps on the same switch would count as one. The moment counted is when the
finger went down, not when the page heard of it, so a phone that takes a while
to put the new page up still swallows the tail of the old gesture.

A cell settles — taking a green wash — once *both* runs through it are full and
add up, so nothing about it can change again. The wash spreads across the grid
as the puzzle comes together. A run that is full and does *not* add up washes
its clue square red instead, because that is where the arithmetic went wrong
and there is nowhere else to point. Both are sums the player could do unaided,
so neither gives anything away.

Neither is coloured *ink*: a clue square is the one place on the board with no
contrast to spare, and green digits on the dark clue squares could not be read.

The Solved box can be closed, by a tap beside it, by Escape or by the back
gesture, and the finished board is then there to be looked at with its final
time. Nothing of the game is left on it: the combination table folds away as the
box opens, and the hint note went with the move that finished the puzzle.
Nothing beside the box answers for its first 400 ms, counted from the first
frame that shows it, so the second half of a hurried double press cannot close it
unread, and a press that began on a key the box arrived over belongs to that key
however long it was held, not to the box. Its own buttons answer from the first
moment: the box waits 480 ms after the last digit so that they can, and in the
other games a menu button that had to be pressed twice was the complaint that put
that wait there. The page behind is not dimmed, since the fireworks darken their
own sky and clear it as they finish, so the board appears with the last of the
show. Nothing on the finished board can be changed: digits, marks, Clear, Undo,
Redo, Check and Hint all do nothing, while the board can still be zoomed and
panned, and it neither moves nor changes size as the box comes and goes. The ways
on are the arrow to the menu, Next puzzle, and Restart from the puzzle menu.

Where the keypad stands beside the board, the box stands over the keypad, which
has nothing left to do, on whichever side that is and about level with the middle
of the board, so all of the finished board can be seen beside it. It used to open
in the middle of the window, and there it lay on the middle of the board: on
about a quarter of it in a window of 1366 by 650, and on half of it on a phone
held sideways. Where the keypad is under the board the box has stayed where it
was, at the foot of a phone's screen and in the middle of a larger window.

The board itself is kept until another puzzle is on the screen. Solving a puzzle
drops its save, so every way off the finished board used to lead back to an empty
grid with the clock running: Stats and back handed one over, and a press on the
box aimed at the digit underneath cost the board outright. The board last
finished is now held in memory, and every way back leads to it. Stats returns to
it by the arrow, the button at its foot and the back gesture alike, and the main
page offers it beside Resume with a plain button of its own, "Finished board",
which a screen reader hears with the puzzle's name. It comes back built afresh
from what it was, so a theme, a setting or a turned phone shows on it: every
digit, the final time, the clock standing, nothing that can be changed, no box
and no fireworks, and nothing counted, timed or written down a second time. The
strip the combination table stood in is reserved again as part of that, because a
board left to centre itself where the strip had been came back 121 px down the
pane from where it was played. It goes when the next puzzle stands on the screen,
when it is restarted, or when the stored games are replaced from Settings; a
puzzle whose building is called off with Cancel does not cost it, since it goes
when the new board arrives rather than when it is asked for. Loading the page
again loses it, which is the price of keeping it in memory alone: in storage it
would take one of the twelve places kept for unfinished games, travel in the
backup and in a shared link, and offer itself in a second copy of the game as
something to carry on with.

Solving a puzzle puts on about eight seconds of fireworks above a dojo — the
belts are judo's, so the celebration is too. The dojo is a line drawing in the
theme's ink on the panel's paper, with a hint of the house colours: its roofs
washed in the accent's pale blue, like slate, and a curtain of the house coral
across the doorway. It stands in the middle of the Solved panel's top edge,
wherever the panel is, and is never wider than the panel. Rockets go up
from behind it trailing embers and burst in four kinds of shell — a two-tone peony, a
crackle that breaks into white specks, a tilted ring with a glittering heart,
and a gold willow that droops — before a finale of four at once. Every spark
glows and leaves a trail, each burst opens with a flash, and the show goes in
behind the panel, so nothing covers what it says. The sky behind it darkens to
the house night navy while it plays: over a board of dark clue squares, dimmed
by the panel's shade, even bright colours were lost. The first version was five
small single-colour bursts over in about two seconds, in the theme's muted
colours, and did not read as fireworks at all.

It scales to the screen, and where there is too little room above the panel the
dojo is left out. Every rocket climbs at 30° or more from the horizontal, in a
direction dealt afresh for each show. Bursts used to be placed first and the
rockets aimed at them, and on a wide screen the ones beside a centred panel had
rockets flying out almost flat to reach them; now the direction comes first, and
a test holds every rocket to the angle. It never plays when the device asks for
reduced motion: the stylesheet stills CSS animation for that, but a canvas is
drawn by script and has to check for itself. Reopening a puzzle that was
already finished shows the panel without it, and a show that is still going
stops with the panel, whether that is a tap beside it, Escape, the back gesture
or leaving for the next puzzle.

There is no switch for it. The show is short, it goes on behind the panel
rather than over it, and a device that asks for less motion gets none, so
there is nothing for a player to be protected from; all four DanDoku games
play it on every solve. The switch, and a Show me beside it that played the
show on a panel of its own, were there to look at it while it was being
written, as was `F` on a keyboard. A backup made while they existed still
imports: the setting it carries is read and ignored.

The show is `src/kit/fireworks.ts`, shared with the other DanDoku games: no
imports, no stylesheet, the dojo's colours from the house tokens every one of
them defines, and the panel to stand on passed in. It is changed in
[dandoku-kit](https://github.com/THRD-GH/dandoku-kit), not here.

## Stats

The chart on the menu bar, or Stats in a puzzle's own menu, opens a screen laid
out as killer-sudoku's is. First the totals across everything played: puzzles
solved of those opened, the average and best times, the run of days with a
puzzle solved, the hints and checks spent over every round played, and how many
were solved on each belt. Then the unfinished games, which is the same list
that the menu's picker has: a tap picks one up, and the bin throws it away.
Last, the puzzles of one board and belt: a row of belts and a row of
boards where killer has levels and sources, a line of what has been played,
solved and is left, and a row for each puzzle with its date and best time.

The run of days is kept day by day, under `kk:v1:days`, rather than read off
the history: the history holds one date for each puzzle, that of its best time,
so counting from there made beating Tuesday's time on Thursday move Tuesday to
Thursday and take Tuesday out of the run, and made a Wednesday spent failing to
beat it no day at all. The hints and checks on a puzzle's row are the round that
set the time, which is a fact about that round; the totals above add up every
solved round, which is a fact about the player.

A solved puzzle is out of the pool, so the menu does not deal it again. Holding
its row in Stats puts it back, counted as left and dealt again, without losing
its best time; solving it again takes it back out. A number with an unfinished
game parked on it is not dealt as a new puzzle either: it is offered by name
under the belts and in Stats, and dealing it as new handed the player their own
half-played board without a word. The bin on an unfinished game throws away
what is written into it; a puzzle solved before stays solved, with its time. Reset clears a board and belt
outright, unfinished games with it, after asking. Opened from a puzzle, Stats
saves the game first and its way out leads back to that puzzle, board and clock
as they were, and the phone's back gesture goes the same way.

## When it will not start

The app is on the device, so the things that can stop it opening are on the
device too, and one of them used to stop it for good. A saved game is read
back out of storage as a shape, and only an id was ever checked: a save filed
under a real puzzle but holding no solution passed that check, and the menu
counts the unfinished games on its way up, which reads every save's solution.
The exception landed before anything had been drawn. On a phone that is a
white screen on every launch — and nothing to tap, because everything that
could have cleared it was inside the app that would not start. A backup
brought in from outside was already checked to the cell; the device's own
store was handed over as it stood. Both go through the same check now, and a
save that cannot be played is dropped where one save is lost rather than
thrown at the app.

Behind that, the head of the page carries a safety net, built by nothing and
bundled with nothing, so it still stands when the stylesheet and the module are
both gone: a script that fails to load, a program that breaks down on its way
up, or ten seconds with the page still empty, puts up a plain page with the
error on it, a button to keep a copy of the device's games in the app's own
backup format, and a button to throw the saved games and the generated grids
away — times, streaks and settings are left alone, being the part that cannot be
made again. The app says when it has started, so a slow start that arrives late
takes the page away rather than being drawn over.

That page is the kit's (`tools/kit/page.ts`), shared by the four games, and
Kakuro's own went with v4. The same script wears the colours the player last
chose before anything is drawn, where the page used to open in the day colours
for as long as the module took to arrive. Scrollbars go with those colours too:
they used to follow the light or dark setting of the PC, and stood white beside
a dark page. The rest of the head carries the title, the line and the picture a
link to the game shows in a chat.

The worker takes the same view of the network. A launch asks it first, so a
new version lands on the next launch rather than the one after, but it waits
2.5 seconds and no longer: a connection that is up and not answering is not
one `fetch` rejects, and an app sitting complete in the cache should not be
kept waiting on it. A host answering with an error page counts as no answer
either, where it used to be passed straight through.

## Your data and the pool

The Game tab of Settings ends with **Your data**, as in the other DanDoku games,
though it is left off Display: Export data downloads `kakuro-backup.json` with
your history, settings and unfinished games,
and Import data replaces them from one, after asking. A file that is not a
Kakuro backup is refused outright, in a sentence rather than in the browser's
own words, and nothing is written. One damaged game inside a real backup is left
out and the rest comes in, with the message saying how many stayed behind: the
copy a player saves from a game that will not start is saved because a game on
that device is damaged, so refusing the file for it refused it exactly when it
was needed. It records the generator its puzzles came from; a backup from an older
generator brings back its settings only, because its history and games name
grids that no longer exist. The background photo stays on the device it was
chosen on.

**Moving house** is the other way games travel, and it needs no row in
Settings: the old address does it by itself, as the next section describes. What
a browser keeps, it keeps per address, so the history on `thrd-gh.github.io` is
not the history on `dandoku.com` and no page at either can read the other's: a
move would otherwise mean starting again, or a download, a file picker and two
trips through Settings on a phone. Instead everything Export writes is squeezed
and written into the link itself, after the `#`, which a browser never puts in
a request. The copy at the other address reads it as it starts, empties the
link so that a refresh cannot bring the same games in twice, and takes them in:
straight away on a device with nothing on it, and after asking on one with
games of its own, since what arrives replaces what is there. A link pasted into
a tab already at that address changes only the fragment, which is no fresh
start, so that is watched for too. Twelve games of the largest board with a
thousand moves in each pack to about 100,000 characters, which is half of what a
link may have; the day a device holds more, it says so and sends you to the file.

Games that arrive in a link are **added** to what is on the device rather
than put in its place. Import replaces, which is the right answer for a file
somebody picked in Settings: they chose that file over what they had, with a
dialog in front of them saying so. A link is not that. It can be months old,
followed from a bookmark long after the games here became the newer ones. So a
puzzle finished on either side stays finished, the better time is the one
kept, with the hints, the checks and the date of the run that set it, and a
game in progress is whichever was saved later. A half-done board arriving for
a puzzle that is already solved is refused, since solving one here throws its
board away and taking the old copy would stand a finished puzzle back up in
the menu. Whether a puzzle has been put back in the pool is left as this
device has it, that being a choice someone made here, and a puzzle put back
does take an arriving game in progress. Only a device with no look of its own takes the theme, the keypad
settings and the background that arrive. The question is asked of the device as it was when
the page opened, since a link that names a puzzle opens it on the way up and
writes a history entry doing so, and it is not asked at all when the link
would change nothing: a device that still has the game installed at the old
address opens one on every launch.

**The same game open twice** is the other thing a browser allows: the installed
app and a forgotten tab, or two windows side by side. Both read and write the
same games, so each has to watch what it writes. A copy going out of sight
writes what is waiting at once, since a phone may stop it where it stands and
never let its timers run again. A copy that has changed nothing since it last
read or wrote the game writes nothing but the time it has been open, and that
only over a stored game standing in the same position and only when the stored
clock is behind, so a forgotten tab cannot put its older board over one that has
been played since. Nor does it delete the stored game any more, which it used to
do whenever its own board was empty: a second copy with the puzzle merely open,
closed an hour later, took the whole game with it. A copy shown again, or one
that hears another copy write, reads the stored game before anything can be done
in it. The same position brings the clock alone; a different one brings the
board, its marks, its moves, its time, its hints and its checks, as Resume does; a change
of its own not yet written wins instead and is written; and a finished board
takes nothing in and writes nothing. The list of puzzles is never written as a
whole from memory, which is what used to lose a puzzle solved in one copy the
moment the other started one of its own: every change reads the list, changes
the record it is about and writes that, and the main page, Stats and the choice
of the next puzzle read it afresh. A main page left open reads it again by
itself, when a copy is shown again or hears another one write and anything it
is showing has moved: it went on offering Resume for a game solved in the other
copy, and pressing it did nothing. It keeps the place it was scrolled to doing
so, and it waits if the player has a panel open over it. Settings are the
exception to all of this, and the older copy can still put an earlier choice
back.

Since 22 December the game lives at `dandoku.com/kakuro/`, and
`thrd-gh.github.io/Kakuro/` is an address it has moved away from. A page
served from there sends its visitor home as it starts, with this device's
games in the link if it is holding any, so a player who has only ever had the
old address keeps their history and their part-played grids without doing
anything. Whatever the old address was asked for is asked of the new one, so a
link to a particular puzzle still lands on that puzzle. It is replaced rather
than pushed, Back belonging to wherever they came from rather than to an
address that would only send them here again.

It only runs where the game moved from, since the same build is published to
both and a copy that sent everybody on from home would send them in a circle.
It asks the new address first, so a phone with no signal keeps the game its
worker has cached rather than a page that will not load. It carries the games every
time, because a link is only ever a copy of this device and the new address
knows better than this one what to make of it: a game played on here while
there was no signal still travels on the next visit, and games someone
declined at the other end are offered again rather than stranded. And if they
cannot be packed or would not fit, nothing moves at all, since staying is the
only answer that does not strand them.

The other address is asked whether it is serving before anything moves, since
being right about an address is not the same as the game being at it: both
copies answer a cross-origin request, and a move that would have landed on
somebody's 404 with a pocketful of games stays where it is instead.

Settings used to carry the move as a row of its own, for a player to make
happen. It has gone: at home there was nothing to offer, since sending games
back to an address that forwards them would send them in a circle, and at the
old address the page has already done it by the time anyone could read the
row.

Settings is two tabs, Game and Display, in the same order and under the same
names as the other three DanDoku games, so a player who knows one knows them
all. Switches that are one idea between them now share a row of buttons rather
than taking a row each: **Needs a hold** carries Clear, Check, Hint, Undo and
Marks, **Highlight** carries Runs and Same digit, and any number of either can
be on at once, which is why they say `aria-pressed` for themselves instead of
pretending to be a choice. The small print under each name is one short line
where the name leaves something to say, and nothing at all where it does not:
Background, the pool, the tools that take a hold and the keypad's side in
landscape keep a line — that last because the name says landscape while the
keypad stands beside the board in any window with the room for it, which is
why all four games carry the same line, "When the keypad is beside the
board." — while Theme, Keypad orientation and Highlight have none. The screen is read
with a puzzle waiting behind it, and what a hold is, or which key does what,
is in How to play, which has room to explain. The moon on the bar comes back
to whichever dark theme was last in use, which is what the other three games
leave unsaid too: if it wants explaining, it wants explaining in all four.

**Puzzles per belt**, first under Game, sets how many numbered grids each board
and belt offers: 500, 1,000, 2,500 or 5,000, as killer-sudoku offers. Every grid
is generated from its number, so a bigger pool is more puzzles rather than
different ones, and the menu's counts of what is left follow it as it changes.

## The look

Kakuro wears the DanDoku house style, taken from killer-sudoku and Sudoku
Variants rather than invented here, so the three read as one family: navy ink
`#17273d` on warm stock `#f4efe5`, square corners, hard offset shadows and no
blur anywhere, and a monospace for the things that label rather than speak —
the app's name, the kicker, a belt's rank, a puzzle's code, the counts.

It had its own cream and near-black before, a wordmark instead of a title bar,
and coloured rectangles for belts. Next to the other games it looked like a
different app. The menu now opens the way theirs do: a title bar framed in 2px
of ink, a kicker under a coral dash, a big tight title, and the belts drawn as
belts, from the same paths as killer's so a brown belt is the same brown belt
in every game. Each level reads down the left in killer's three lines — belt
and name, rank and what it stands for, what the puzzles ask — with what is
left against the right-hand edge. Every row is the same 63px, so the list does
not move under the eye.

The one solid button on the page is the resume, under the levels rather than
over them: it comes and goes with whether anything is unfinished, and sitting
above the choices it moved the whole list down the screen when it did. One
game goes straight back to it; several open the picker.

The palette is global, because a navy menu in front of a brown board would be
two apps again. The board's own meanings did not have to move — the cursor's
ochre, the settled green and the red for a mistake were already the family's
values — so only the ink changed: the clue squares are the navy of the text
beside them.

**Night opens that ladder out.** The three games took one night palette token
for token, and in the dark it read flat for a reason that can be measured: an
answer cell stood at 1.07:1 against the page behind it, so the sheet and the
desk it lies on were the same tone and the board had no edge to it. Day never
did that — there a cell is lighter than the stock around it, as paper on a
table is. So the page sinks to `#0b1420` and the cells lift to `#1a2634`,
1.21:1 between them, with a clue square 1.29:1 under a cell rather than
1.15:1, and panels and keys falling between the page and the cells. The cream
softens from `#f4efe5` to `#e8e4da` — 14.6:1 on the page where it was 15:1,
past anything a guideline asks either way, and far less glare off a phone held
in a dark room — and the red that says a digit is wrong lifts with the cells to
4.85:1 on a cell with nothing over it, clearing for the first time the 4.5:1
asked of small text. The page is
no longer one flat slab: it is lit from the top, a shade above the flat navy at
the crown and sinking below it at the foot, and its lightest point is still
1.13:1 under a panel, so every step above holds at every height. A background
picture is dimmed a quarter at night before the Dim slider goes over it, since
the drawn patterns are day colours and a cream Washi behind a dark board is
otherwise the brightest thing on the screen. killer-sudoku and Sudoku Variants
still carry the older values, so this is the one place the three differ in the
dark.

**Read on every ground.** A sweep of the three themes put every ink the board
writes on every ground a cell can have under it — plain, in the picked run,
holding the same digit, finished, and each of those under the gold of a hint or
of the cursor — and thirty-eight of the combinations were under the 4.5:1 that
small text asks for. The gold is why. It is a wash over the whole cell, so
everything written there is read on gold rather than on the cell, and it pulls
the ground into the middle of the range, where neither a dark ink nor a light
one has far to go. Each theme gives way where it has the least room. By day the
ink goes darker: pencil marks take one grey dark enough for the worst ground
they meet rather than two, so they do not change as the cursor moves over them,
and a wrong digit takes a deeper red than the panels use. By night no grey can
be read on that gold at all, so marks under it take the ink of a digit and are
told apart by their size and their corners, as they always were; a wrong digit
is already as light as a red can be, and thinning the gold over it until that
red could be read left a wash nobody could see — 1.35:1 against a plain cell,
where a cell of the picked run stands at 1.37:1, so a hint would have been
pointing at nothing. On those cells the gold is a frame as well, and the red
stays a red. In high contrast the wash goes altogether: 45% gold on black
sits in the middle of the range, where it left marks at 3.2:1 and a wrong digit
at 1.7:1, so there a hint and the cursor are a 3px frame of the same yellow and
every ground is left as it is. A wrong digit in that theme is given the plain
black cell back, which is 5.4:1 wherever it falls, and a finished cell shows
the gold at last — the green edge it carries and the wash were drawn as the
same shadow, and the finished cell's came last, so it hid the gold completely.
The clue squares keep the wash: white with black numbers reads on gold as well
as it reads on white, and a run that does not add up washes its clue red, which
a frame would leave half hidden.

**A tint mixed into a colour is still a tint.** The wash on a run, and on the
cells holding the same digit, is mixed into the cell colour — and mixing an
opaque colour half and half with a see-through one gives a cell that is itself
half see-through, with the rules behind it showing through. By day and by night
that is what those two washes have always looked like, and their tints were
chosen against it. On black with white rules behind it, it is not: a cell in the
picked run came out mid grey, and a white digit on it 3.9:1 — the commonest
state on the board, in the theme that exists to be read. Both washes are
written out for that theme instead, as far from black as a white digit and a
light grey mark can still be read on.

**The small print** of the menu was faint for one reason and faint twice over in
one place. The grey the quiet lines share came to 4.3:1 on the stock the page is
printed on, a little under what small text asks for, and the version at the foot
of the menu was faded to 0.65 on top of that, which took it to 2.4:1 — not
readable by anybody who would want to read it. The grey is now the darker one
the DanDoku home page uses for the same lines, the fading is gone, and the belt
and board size under a puzzle's name, the house blue at 4.1:1, take a little of
the ink mixed into the blue, as the link at the foot of the main page does
(`--accent-text`). `--accent` itself is unchanged: everywhere else it is a line,
a frame, or type large enough to need less.

**A moon on both bars.** The theme is the one display setting likely to be
wanted in the middle of a game, because the light in the room changes while a
puzzle is open, and it was four taps away behind a panel that covers the board
while you choose. The menu's title bar carries the moon in front of Stats, Help
and Settings; the play bar carries it between the clock and the `⋯`, so the two
buttons that open nothing sit together at the end and the menu keeps the corner
it has always had. The icon is the theme you will get rather than the one you
are in: a moon in daylight, a sun in the dark. Three themes share the one
button, so it swaps day against whichever *dark* theme is in use — a player who
chose High contrast is given day and then High contrast back, rather than being
moved to Night by a tap that said nothing about it. That choice is remembered
in the settings, so it survives a restart, and the Theme row in Settings goes
through the same call, which repaints the moon on the bar under the panel.

**Backgrounds**, from the same six drawn patterns the other games offer —
Seigaiha, Shippō, Tatami, Washi, Sumi and Obi, built as SVG at load so nothing
is downloaded — or a photo of your own, shrunk to 1600px and kept on the
device. A Dim slider lays the page colour over the picture to taste. On a
wide screen each screen stands on the picture as a framed mat; on a phone the
mat would hide the picture entirely, so every piece stands on it as a tile of
its own instead. Kakuro has more loose print on its menu than the other games
— a hero, the board picker, section labels, the foot of the page — and each
gets a tile or a tab, so nothing readable ever sits on the image. The board's
rules are translucent ink drawn through the gaps between cells, so behind a
picture they sit on the page colour rather than showing the picture through.

On a desktop the frame ends where the game does. The play screen used to be
the height of the window, because the board takes its size from the space it
is given — but a desktop board is limited by the width of its column long
before the height, so the frame ran from the top of the window to the bottom
with the game in its top two thirds, as killer's once did. The board's area is
square instead: as wide as its column, and never taller than the window allows
once the bar and the frame are paid for. When the height is what limits it,
the play screen narrows to match, so the frame hugs the game both ways rather
than leaving a band of empty sheet beside the board. On a phone the play
screen is still sized to the window, and there is no frame to size.

The picture is pinned to the window rather than painted on the page, so it
covers the whole background whatever height the content is, and holds still
while a page scrolls. Painted on the page, it stopped where the page did. The
plain CSS for a fixed background would do the same, except that mobile Safari
ignores it.

**Settings split in two**, as killer's did: Game for how the puzzle behaves
and how you write into it, Display for how it looks and what the device does.
The switches are the house switch — a square track framed in ink, a square
knob that slides across and inks the whole thing in when on — and a choice
such as the theme is a row of buttons with one lit. Each switch is a real
button with a switch role, which a keyboard and a screen reader can work. The
rows are the kit's. What each of them sets, and what happens then, is
Kakuro's.

**Each belt has a `?`**, which says what it asks before you commit to one: the
technique it introduces, named and explained in the solver's own words, so the
panel, a hint and the win screen all call a step by the same name. Kakuro's
level row is a single button that starts a puzzle, and a button cannot sit
inside a button, so the `?` has a cell of its own at the end of the row rather
than inside the belt's lines as killer draws it.

**On a narrow screen, one screen.** The menu ran to 793px on a 664px phone —
about what an iPhone shows with Safari's bars up — and to 856 with a picture
behind it, so the last belts and the Resume button were a scroll away. It now
gives things up in steps as the screen gets shorter: first the standfirst,
each belt's third line and the hint, which the `?` on every belt explains in
full; then it takes a smaller title, with the belts closed up; then the headings
go, and the title the bar above already says. After that only the gaps give way,
because everything left is there to be pressed, and none of it gets smaller.

The foot of the page is in none of these steps, and so on every screen. It is the
kit's, the same in every game: the way to the other games, and below it the
build line. Somebody who comes by a shared link, or opens the game from a home
screen, where there is no address bar, would not know of the other games without
it.

A picture behind the page takes 50px of it for the grounds that everything
stands on, so with one there are two steps more: the grounds lie closer, and the
line over the title goes before the title does. The bar names the game, and the
foot names DanDoku.

The ladder is gated on width rather than on being a phone, and runs up to the
two-column breakpoint, so a small desktop window or an upright tablet squashed
short tightens the same way. It stopped at 559px for a while, which left the
band between there and 48rem with neither the columns nor the tightening: it
carried desktop spacing on a screen with no room for it — 45px of the overflow
was margin alone — and scrolled for the last belts.

Each step changes hands where the step above it stops fitting, which is
measured rather than guessed. With a picture behind it and a game parked, the
menu on a phone stands at 809 untouched and at 706 after the first step, at 677
with the grounds closer, 650 with the smaller title, 629 without the line over it
and 542 without the title and the headings; the gaps then take it to 522 and 476.
So the steps start at 815, 720, 680, 650, 630, 585 and 522. Measured in that state it
fits at 390×844, 402×681, 390×664, 375×553, 360×640 and 320×568, and at 673×720,
700×700 and 560×700 in the band above the phones; without a game it fits at
320×454 as well, which is the smallest iPhone with Safari's bars up. A phone
tall enough to need none of it, 412×915, gives nothing up.

Under 360px wide the way back to a game and the finished board take a row each.
With both of them the foot is a short scroll away in some windows over 630px
high. At 320×568 it fits.

**On a laptop, two columns.** The same screen has the opposite trouble on a
window that is wide but not tall: 800px of menu, or 875 with a picture behind
it and a game parked, in the ~650px a laptop leaves once the browser's own
chrome is up — the last belts under the bottom of the window and the foot with
them. The ladder could tighten it, but giving print up is the wrong trade when
what is short is the height and what is going spare is the width. So from 48rem wide,
and up to 55rem tall, the belt ladder stands beside the hero, the boards and
the foot rather than under them — the move the play screen makes at the same
width, for the same reason. The foot is level with the last belt. 48rem is where
it starts because that is the narrowest the belt rows read at their full height:
at 42rem half of them wrap to a second line. 55rem is where it stops because that
is the tallest the single column ever needs. Measured with a picture behind it
and a game parked, it fits at 768×620, 1024×650, 1280×600, 1366×700 and 1440×760.

The top bar keeps its controls on any width: the puzzle's name is the part that
gives way, trimming to an ellipsis before the ⋯ at the end can be pushed past
the edge of a screen that clips what spills — checked with text set to 150%.
The play screen's height also takes off the phone's safe areas: the body is
padded out of them, and a height that ignored them ran the keypad off the
bottom of a notched phone playing from its home screen.

Held sideways, the combination strip moves into the column under the controls,
as it sits on a desktop, instead of floating over the bottom of a board with no
height to spare while that column stood empty.

## Boards and levels

Two separate choices. **Size** is how long you want to be here; **level** is how
hard you want it to be.

| Board | | |
| --- | --- | --- |
| Small | 9×9 | all six levels |
| Medium | 12×12 | all six levels |
| Large | 16×16 | all six levels |
| Huge | 20×20 | all six levels |

Puzzles are generated on demand rather than shipped: there is no Classic and
New split, just a board, a level and a number. Every number is the same grid on
every device, so a link or a saved game still names one particular puzzle.

**500 numbers to each board and level**, so 12,000 puzzles, none of which are
downloaded or stored — the pool is a bound on which numbers may be asked for,
not a collection sitting somewhere. Raising it cannot disturb what is already
there, because a grid is seeded from its size, level and number and nothing
else: number 158 was the same puzzle when the pool was 400. `node
tools/pool.ts` generates past the current bound and reports what fails, what
lands off its band, and what it costs.

A puzzle is printed as `KAH1-373` — Kakuro, **H**uge, white belt, number 373.
The board is a letter: S, M, L, H. It used to be left out on the grounds that
the board was on screen beside the id wherever the id appeared, and that
stopped being true as more places came to print it — the picker's
confirmation, its toast, the loading line and the menu's `Last:` all show a
bare code with nothing else around it. Worse, the code was ambiguous without
it: numbers run 1..500 inside one board *and* level, so a 9×9 white belt 158
and a 20×20 white belt 158 are different puzzles that printed the same name.
The letter rather than `20` matches the family, where the sudoku variants
print `XJHC6-1`.

Each level on the menu says how many of its 500 are left, and how many are
done once any are. `unplayed` said nothing about how much there was, and
`1 done` said nothing about how much was not — neither answers the question
the row is really asked, which is whether there is more of this to play.

**The ladder is calibrated to each board.** That is not a shortcut, it is the
only honest way to offer six levels on four boards: a 20×20 that falls to the
combination union *everywhere* does not exist, because somewhere in two hundred
cells something always wants more. A ladder defined by technique alone left the
easiest levels permanently out of reach on the largest boards, and no amount of
tuning the measure changed that — it was a fact about kakuro, not about the
measure.

So a level is a puzzle's rank against its own board. A white belt 20×20 is the
easiest kind of 20×20 rather than a 9×9 stretched out, and every level exists
on every board by construction. The band edges are the sextiles of what the
generator really produces on each board; `node tools/bands.ts` refits them.
`node tools/matrix.ts` prints which pairs are reachable.

Difficulty is measured in two parts: the dearest technique the grid forces, and
how much of the grid actually needed it. The second is measured by taking the
technique away — solve again with the ladder capped a rung lower and see what
is left standing. A puzzle where that leaves three cells needed it once, in a
corner; one where it leaves half the grid needed it throughout.

That share is a fraction of cells, and a stuck pocket is a clump rather than a
cell, so the same few awkward corners read as half a small grid and a fifteenth
of a large one — measured, the medians run 0.52 down to 0.07 across the four
boards. Normalising against each board's own median is what stops the ladder
meaning different things at different sizes.

Solving a puzzle names the hardest technique it actually needed, on the win
panel and in the header (`Unique combination · 9×9`), so the level number can
be checked against what the grid really asked of you.

**Every puzzle has exactly one answer and can be finished without guessing.**
That is enforced rather than hoped for: the generator throws away any grid its
technique solver cannot finish, and `npm test` re-checks generated puzzles by
exhaustive search — a different argument from the generator's own, which
reasons that a complete technique solve *is* a uniqueness proof.

## How the puzzles are made

Worth writing down, because the obvious approach does not work at all.

A kakuro is generated by filling the grid first and reading the clues off it.
The trouble is that a random fill almost never produces a puzzle: the clues it
implies typically admit dozens of answers. Of the first several hundred grids
this generator produced, **not one** was unique — not at 7×7, not at any block
density, not with the fill biased towards extreme sums, and not with the runs
pinned to combinations that can be written only one way.

The reason is that a run of two summing to 11 says very little, and a grid full
of such runs says nothing at all. Whole regions can shift into another
arrangement with every clue still satisfied. The most obvious case is the swap
— four cells at the corners of a rectangle holding `a b / b a`, which can be
exchanged with every row and column total unchanged — and `fillLayout` refuses
those outright while filling. But the swap is only the cheapest of the
degeneracies, and removing it barely moves the odds.

So the generator does not sample and reject. It takes the grid it has and
*works on it*: the technique solver says which cells it could not pin down,
those cells are cleared and filled again, and the grid is kept if it came out
closer. Ambiguity first, then answers that cannot be reached without guessing,
then the difficulty band. It is a hill climb over the space of clue sets, and it
converges because the blame is always local — the cells the solver got stuck on
are exactly the ones whose clues are not saying enough.

Two things make it fast enough to run in a worker:

- **A complete logical solve is a uniqueness proof.** Every rung of the ladder
  only removes candidates that cannot be right, so a grid the solver finishes
  has exactly one answer. Counting solutions is a tree search; the ladder walks
  a line. The generator never counts.
- **The easy techniques go first, and most grids stop there.** Running
  combination matching over a grid that is nowhere near being a puzzle is
  expensive work to reach a conclusion that was already clear.

**Speed matters most on the big boards**, which are the interesting ones, and
they were the slow ones: a 20×20 level 3 averaged 4.1 seconds and reached 7.8.
Three things, none of which moved a single puzzle — `node tools/snapshot.ts`
fingerprints 120 grids across every board and level, and it is the same before
and after.

- **A run that has not moved is not swept again.** A combination sweep reads
  nothing but its own run's cells, so a run untouched since that sweep last
  looked at it cannot answer differently. On a 20×20 there are two hundred
  runs and a sweep that changes anything usually changes one. Cleared *before*
  the work rather than after, so a run this sweep does change marks itself and
  gets its next look, exactly as when every run was swept every time.
- **`live()` stopped recomputing what it was handed.** Every caller reads the
  run's state to decide whether to ask at all, and `live` then read it again —
  a second walk and a second array per run, per sweep, on every grid judged.
- **`measure()` takes the solve the caller already did.** Judging a grid means
  solving it to see whether it is a puzzle and measuring it to see how hard,
  and the measure solved it again from a fresh solver.

89.2s → 61.7s over those 120 grids; the worst 20×20 went 7.8s to 5.3s. One
thing tried and reverted: packing the per-sweep flags into one buffer of
`subarray` views cost 43%, which is more than the sweeps themselves saved.

That still leaves seconds on a Huge board, so **the next puzzle is chosen when
the last one opens** rather than when it is asked for, and the worker builds it
while you play. There was already a prefetch, warming `number + 1` — which
`playRandom` had about a one in five hundred chance of asking for, since it
picks at random from every number still unplayed. Warming a puzzle nobody opens
is worse than warming none: the same wait, with the worker busy. Now the choice
is made first and prepared, so the second Huge puzzle of a sitting opens at once
and the third is already building. A puzzle nobody waits for any more stops
being made: pressing Cancel on a Huge grid used to leave the worker to finish it
in full, with the next one queued behind it.

A few grids come out at another belt than the one asked for: the search tries
sixteen times to land in the band and takes what it has if it cannot. The grid
is never changed for it — the same number is the same grid, so every save, time
and link stands — but the deal passes one over and tries another number. The
one prepared in advance is checked before it goes on deck, where a retry costs
nothing, up to four tries. Behind the waiting page each try is a whole search,
so the small boards get two spares and the big ones one, and if none of them
fits the last is dealt. Over 30 grids on Medium, 12 on Large and 10 on Huge,
dealing 20,000 times from each: 23.3% off-belt to 0.9% on Medium Blue, 8.3% to
0.0% on Large Brown, 20.0% to 2.2% on Huge Green, for 1.1 to 1.3 searches a
deal. A puzzle named outright, by a link or by its number, always opens what it
names.

Resume makes nothing: the saved game carries its own grid, and it is played
from there. Searching it out again took 1.7 and 3.0 seconds here on the largest
board, and several times that on a phone, every time the puzzle was not among
the last 24 kept — which after a restored backup was every game in it.

Levels come out in tens to hundreds of milliseconds. `node tools/matrix.ts`
prints which size-and-level pairs are reachable, `node tools/density.ts` the
black ratio each board wants, `node tools/bands.ts` the spread the level bands
are cut from, `node tools/marks.ts` how much of the answer the Marks key gives
away, `node tools/pool.ts` what generating past the current pool costs,
`node tools/snapshot.ts` a fingerprint of what the generator produces — so a
change meant to be a speed-up can be proved not to have moved a puzzle — and
`node tools/prof.ts` where the time goes. `node --prof tools/one.ts 20 3 158`
profiles a single grid.

## Commands

- `npm run dev` — development server
- `npm run build` — check the kit files, typecheck, build into `dist/`, regenerate `sw.js`
- `npm run verify` — generate across the board-and-level matrix and report what is reachable
- `npm test` — fast checks of the ladder, pack encoding, and shared links
- `npm run icons` — redraw `public/icons/`
- `node ../dandoku-kit/tests/play.ts dist` — after a build, what all four games
  promise about a puzzle left, solved or opened twice, opened without its colours
  and left by Back, in a real browser
- `node ../dandoku-kit/tests/compare.ts <old dist> dist` — every button of a
  build against the one before it, with a finger and with a mouse
- `node ../dandoku-kit/tests/styles.ts <old dist> dist` — the styles of the two,
  element by element, in windows of 25 sizes and in every theme

On GitHub, `.github/workflows/test.yml` calls the kit's own workflow, which
builds the game as dandoku.com does, runs `npm test` and then plays it at
390x844, 320x568 and 1366x650. `deploy.yml` publishes the copy at the old
address and is started by hand only: that copy has done nothing but forward its
visitors since 22 December, so building it at every push was work for a page
nobody stays on.

## Layout

- `src/core/` — no DOM: combinations, layout, the fill, the solver, the generator
- `src/game/` — state, storage (`kk:v1:`), packs, the generation worker
- `src/ui/` — hand-built DOM, no framework
- `tools/` — the pack builder, the verifier, the icon drawer, and the
  measurement scripts the level bands were set from
- `src/kit/` and `tools/kit/` — what the DanDoku games share, taken from
  [dandoku-kit](https://github.com/THRD-GH/dandoku-kit) at the version in
  `kit.lock.json`: the page and its safety net, what a finger does, the keys
  that can want a hold, which digit a key is, panels and short messages, the
  Back button, making puzzles in a worker, what is stored and its backups, the
  days behind the streak, keeping a panel clear of the cells it speaks of, the
  moves behind Undo and the way back to before a mistake, the
  page helpers, the grammar of a sentence with a number or a list in it, the
  icons, the button for the theme, the rows of Settings, the list of unfinished
  games and what is said of them, the foot of the main page with the way to the
  other games, the new-version notice and the check for one, the screen lock,
  the backgrounds and the fireworks for the browser, the service worker, the
  page's head, the app icons and the build stamp for the
  build. How the buttons, tabs, panels, messages, rows and lists among them
  look is in `src/kit/parts.css`, and what is different about them in Kakuro is
  in one block of `src/style.css`, "the parts from the kit". Changed there and
  taken again, never edited here; every build checks these files against the
  lock and stops if one has moved, if a sentence of the game's own chooses
  between one and many by hand, or if that stylesheet needs a colour the game
  does not set

A save is filed under its printed id, and that id has been through three
formats: `level-Nnumber`, then with the board size in front of it, then with
the Classic/New letter taken out. A save written under an older one sat under
a key the current code could not work out, so throwing it away deleted nothing
and the row came back the moment the list redrew — while the toast said it had
gone. It could not be picked up either: with no size on its id there was no
board to build, which is what `undefined×undefined` in the picker was saying.
They are re-filed on load rather than binned, because the size is recoverable
from the puzzle the save carries; where two old keys land on one new one, the
game played most recently is the one kept.

Storage is namespaced `kk:v1:` and only ever prunes its own keys: the DanDoku
games share one origin, and a game that tidied up `localStorage` generally
would be deleting another game's saves. Classic puzzles are read from the
packs, not from that cache, so rebuilding the collection cannot leave an old
grid in a save slot. A shared New link carries the generator version (`g=`);
an older generator's number is refused rather than opening a different puzzle
under the same id.
