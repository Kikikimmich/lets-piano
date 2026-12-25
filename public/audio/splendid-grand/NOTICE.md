# Splendid Grand Piano samples

These files contain isolated Steinway grand piano keys with four recorded velocity layers (PP, MP, MF, FF). They contain no musical composition or performance.

Original samples: **AKAI**, released to the **public domain** in the early 2000s, as documented by the upstream project:

- https://github.com/sfzinstruments/SplendidGrandPiano
- https://github.com/sfzinstruments/SplendidGrandPiano/blob/master/README.md

Ogg encoding source: https://github.com/smpldsnds/sfzinstruments-splendid-grand-piano

P&NO includes a compact subset, maps nearby keys by pitch shifting, and retains the four recorded velocity layers. The quietest fifth mapping uses the PP recordings with a low-pass filter, following smplr's preset. Root and velocity mapping are derived from smplr's MIT-licensed `pianoToPreset` implementation (https://github.com/danigb/smplr); see the installed smplr package for its MIT license.

Run `npm run setup:piano` to restore the same files from the upstream hosting. No external audio requests are required when playing this bundled instrument.
