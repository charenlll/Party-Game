# Party Game · Garden Sort

A local character workbench and a Unity WebGL demo. The game workshop contains Garden Sort Level 01 and a ready-to-play Feichuan example.

## Quick start

1. Install Node.js. Double-click `启动工作台.cmd` on Windows, or run `node character-server.cjs` from the repository root.
2. Open <http://127.0.0.1:8767/games.html>, choose a character and start Garden Sort.
3. Select **Play Level 01**. Use **WASD** and **E** on desktop, or the joystick and **Push** in portrait view. Collect three red and three yellow crates at their matching signs.

The server binds to loopback. No account, image generation or Blender installation is needed to play the example.

## Rebuild and create characters

- Open `unity-party` in Unity 2022.3 with WebGL Build Support. Choose **Party → Build Web Preview**. The output goes to `builds/party-sort-preview`.
- Open <http://127.0.0.1:8767/> to create a character. Install Python 3 with Pillow for PNG validation and Blender for the model-rendering step. The workbench provides local task instructions for external generation and rendering tools.
- The game receives released character profiles from `GET /api/characters`. A profile supplies a portrait, directional walking atlas, optional stop frame and victory atlas. Example files live in `examples/characters`; private working files are stored in ignored task directories.
- `WORKBENCH_STYLE_REFERENCE` optionally points to a local style reference for character prompts.

Code is MIT-licensed. See ASSETS.md for visual asset scope. This public build uses replacement garden props and interface styling.
