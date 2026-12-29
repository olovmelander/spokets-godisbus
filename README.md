# Elof och det stora godisäventyret

A 2.5D adventure for a seven-year-old, in the forests and bogs of Ångermanland. Pappa's carved wooden ghost comes
alive, steals Elof's giant bag of Saturday sweets and drops a trail of candy behind it. Elof follows it,
through the yard, the spruce forest, past the brook and over the misty bog, up the mountain, to find out *why*.

- **Play:** the [normal game page](https://olovmelander.github.io/spokets-godisbus/) opens the prologue
  and follows the full story through the epilogue and on through Äventyr 2. The bonus chapter
  [Byn](https://olovmelander.github.io/spokets-godisbus/?course=byn) lies between the two adventures and is also available
  from chapter selection. `HANDOVER.md` records the remaining art and device checkpoints.
- [Compare the two graphics passes](https://olovmelander.github.io/spokets-godisbus/comparison/).
  Drag the divider across 25 scenes, zoom in, or compare all five presets in Forest and Bog.
- **Run it:** `npm ci`, then `npm run dev` and open `http://localhost:5173/spokets-godisbus/?debug`.
  - It needs the KTX-Software `ktx` tool for the asset build; `HANDOVER.md` says how to install it.
  - `npm test` runs the simulation tests and the robot; `npm run build && npm run test:browser` plays it in a
    browser.
  - `?bench` measures for half a minute; `dev/menus.html` shows the controls and messages without the game.
  - Paus includes *Följ fingret*, saved *Auto / Låg / Mobil / Mellan / Hög / Ultra* graphics, and the keyboard/controller
    reference. The bag, G or gamepad View opens the album.
  - The title supports separate local players, each with their own progress and settings. Pause →
    *Till startsidan* returns to it; reset/removal ask for confirmation.
  - `?tier=low`, `phone`, `medium` (also `mid`), `high` or `ultra` temporarily overrides saved graphics.
    [Visual audit and preset guide](docs/graphics-presets.md) covers the adventures and Godisracet.
- **The plan:** [`docs/game-plan.md`](docs/game-plan.md), covering:
  - the design, and the art direction after *Unravel*;
  - the technology: Three.js r187 (`WebGLRenderer`), Vite, Blender and GitHub Pages;
  - the delivery stages.

  Its §0 holds Olov's answers, and the two questions that are still open.

Working on the game in a Claude Code session? Read [`CLAUDE.md`](CLAUDE.md) and [`HANDOVER.md`](HANDOVER.md)
first.
