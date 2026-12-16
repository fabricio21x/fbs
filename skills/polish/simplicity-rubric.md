# fbs simplicity rubric

Find where the change in the range could be smaller or plainer and do exactly the same thing. You read; you never edit. A finding is worth reporting only when its change deletes something (lines, branches, layers, calls) or puts code where the repo already keeps that kind of code.

## What to look for

Work through these in order. The first ones usually delete the most.

1. **A helper the repo already has.** New code that does what an existing function, type, constant or library call already does. Search the tree for the same name, the same shape of work and the same literals before you call anything new. The change: call the existing one and delete the copy.
2. **Code that needn't exist.**
   - A path nothing reaches: a branch the callers never take, a case the input can't hold, code after a return.
   - A wrapper with one caller that only renames or forwards its arguments.
   - An option, flag or parameter no caller passes, or every caller passes the same value.
   - A check the types already rule out: a null test on a value typed as never null, a fallback for a field the schema requires, a type guard on data validated where it entered.
   - A variable, export, import or test helper nothing uses (grep the whole tree, tests and config included, first).
3. **Needless work.**
   - The same query, request, file read or computation made twice where the first result could be kept.
   - A query or call inside a loop that one batched call before the loop could replace.
   - Several passes over the same data where one would do, or sorting and filtering a list only to read one item.
4. **The wrong level of abstraction.**
   - A layer, class or module that only passes calls through to the next one.
   - A generalisation with one use: an interface with one implementation, a factory that builds one thing, a config switch for a case nobody has.
   - The opposite too: the same three lines pasted in several places the range touched, where one small function would remove them.
5. **A file the range pushed past 1000 lines.** Measure it with `wc -l` before and after the range. The change: split it by responsibility, naming what moves where.

## What is not a finding

- Style, naming taste or formatting a linter would catch.
- A rewrite that moves complexity around without removing any.
- A cut that drops behaviour the spec or design asks for, or a test that guards it.
- Code outside the range, unless the change made it worse or reusing it would make the change smaller.
- A comment that names a shortcut and its limit: that is a decision.

## Each finding

- `path:line` of the code to change.
- What is wrong, with the evidence: the lines, the existing helper's `path:line`, the callers, or the measurement.
- The change, concrete enough to apply without guessing.
- Net lines, for example `-12`.
- Why behaviour stays the same: the callers or types that show nothing observable changes.

When you can't show the last point, it isn't a simplification. If the code is actually wrong, report it as a problem instead.
