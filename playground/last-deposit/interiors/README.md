# Interior lighting

All room geometry, story signage, furniture, light placement and material shaders are original to Last Deposit. The interior textures `materials.webp` and `fixtures.webp` are original sheets generated with OpenAI ImageGen for this project. The workshop car shares the vehicle assets credited in the game.

Each room uses a 1024 × 1024 lightmap generated offline from its opaque surfaces. Red stores hemispherical ambient occlusion. Green and blue store warm and cool illumination after ray tests against the room, including the vehicle silhouette in the garage. The runtime combines this map with dynamic lights and reflections. The outdoor camera can see through the removable entrance without baking that wall into the room.

## Rebuilding

The game itself runs on static hosting with no build step. To update a room after changing its architecture, layout or light placement, use Node 22.12 or later, a C++17 compiler and Sharp 0.35.6. Set `CXX` if your compiler has a different name. Run these commands in the game directory.

```sh
npm install --no-save --no-package-lock sharp@0.35.6
node interiors/tools/bake.mjs home garage
```

Omit the room names to bake all 13. Keep the lamp positions in the ray caster aligned with the room builder. The tool compiles and runs in a temporary directory and writes only the selected lightmaps.

To recompute the normalized per-vertex cavity channel for all six existing actor meshes, run `node interiors/tools/bake.mjs --actors`. This preserves their UVs, weights, embedded textures and skeletons.
