# Character credits

The base meshes and embedded textures come from Mint's [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) library.

- Han Joon — [Chinese Man in Casual Clothes](https://mint.gg/free-3d-models/chinese-man-in-casual-clothes)
- Park Mina — [Korean Woman in Casual Clothes](https://mint.gg/free-3d-models/korean-woman-in-casual-clothes)
- Lee Tae — [Asian Man](https://mint.gg/free-3d-models/realistic-young-asian-man)
- Patrol — [Female Police Officer](https://mint.gg/free-3d-models/female-police-officer)
- Pedestrians — [Elderly Asian Man](https://mint.gg/free-3d-models/elderly-asian-man) and [Korean Man in Casual Clothes](https://mint.gg/free-3d-models/korean-man-in-casual-clothes)

The meshes were rescaled, separated at the limbs, rigged, weighted, and optimized for Last Deposit. The motion, clothing shaders, insignia, and handheld props were made for the game.

The shared cloth and denim material in `twill.webp` is an original texture sheet generated with OpenAI ImageGen. Each character includes 112-ray per-vertex ambient occlusion computed from its rest pose. The offline baker and instructions are in [Interior lighting](../interiors/README.md).

The face, profile and hair atlases in `faces.webp`, `profiles.webp` and `hair.webp` were created with OpenAI ImageGen using orthographic renders of these same six CC0 meshes. The leather jacket, jeans and trainers in `bomber.webp` use the same process on the Joon rig. Each material is projected in the original bind pose. The nearby hand meshes, changing grip and individual hair clumps are generated in `details.js`.

The walking, running, crouching, jumping and aiming are original procedural animation. `locomotion.js` uses the actual dimensions of each skeleton for its foot contacts and two-bone leg solver. No third-party motion clips are bundled.
