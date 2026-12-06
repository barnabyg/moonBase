# Electron packaging dependencies

On Node 24.13, app-builder-lib can dynamically import ASAR 4 and both tar consumers use APIs retained in tar 8. Remove the scoped overrides when upstream accepts patched versions.

The private rimraf package satisfies temp 0.9.4 through npm deduplication. It handles only literal paths and the two cleanup signatures temp uses. Never use it as a general rimraf replacement. Remove it and its regression test when the Squirrel dependency drops this legacy dependency. Check npm ls rimraf after dependency updates.
