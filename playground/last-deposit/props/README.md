# Street and room assets

These models and textures come from [Poly Haven](https://polyhaven.com/). The [CC0 license](https://polyhaven.com/license) permits use, modification and redistribution, including commercial games. All runtime files are local.

- [Bench Vice 01](https://polyhaven.com/a/bench_vice_01) by Yann Kervran, Antanas Kep
- [Cardboard Box 01](https://polyhaven.com/a/cardboard_box_01) by Rahul Chaudhary
- [Dining Chair 02](https://polyhaven.com/a/dining_chair_02) by James Ray Cock
- [Garden Hose Wall Mounted 01](https://polyhaven.com/a/garden_hose_wall_mounted_01) by Kuutti Siitonen
- [Hand Truck](https://polyhaven.com/a/hand_truck) by Mutanzom3D
- [Jacaranda Tree](https://polyhaven.com/a/jacaranda_tree) by Rob Tuytel, Rico Cilliers
- [Korean Fire Extinguisher 01](https://polyhaven.com/a/korean_fire_extinguisher_01) by UM JOORIN
- [Korean Public Payphone 01](https://polyhaven.com/a/korean_public_payphone_01) by UM JOORIN
- [Ladder Sectioned 01](https://polyhaven.com/a/ladder_sectioned_01) by MP
- [Metal Jerrycan Green](https://polyhaven.com/a/metal_jerrycan_green) by Ulan Cabanilla
- [Metal Tool Chest](https://polyhaven.com/a/metal_tool_chest) by Yann Kervran, John Hutcheson
- [Metal Toolbox](https://polyhaven.com/a/metal_toolbox) by Mateusz Sadek
- [Mid Century Lounge Chair](https://polyhaven.com/a/mid_century_lounge_chair) by Kuutti Siitonen
- [Modern Arm Chair 01](https://polyhaven.com/a/modern_arm_chair_01) by Vibrant Nordic
- [Modern Coffee Table 01](https://polyhaven.com/a/modern_coffee_table_01) by Amin
- [Modern Wooden Cabinet](https://polyhaven.com/a/modern_wooden_cabinet) by Patrik Pangerl
- [Old Drill Press](https://polyhaven.com/a/old_drill_press) by Harsh Vardhan Singh
- [Old Tyre](https://polyhaven.com/a/old_tyre) by MP
- [Plastic Crate 01](https://polyhaven.com/a/plastic_crate_01) by PierreB3D
- [Portable Welding Cart](https://polyhaven.com/a/portable_welding_cart) by Georgii Gorbunov
- [Potted Plant 02](https://polyhaven.com/a/potted_plant_02) by Rico Cilliers
- [Potted Plant 04](https://polyhaven.com/a/potted_plant_04) by James Ray Cock
- [Rusted Wheel Rim 01](https://polyhaven.com/a/rusted_wheel_rim_01) by John Hutcheson
- [Standing Chalkboard 01](https://polyhaven.com/a/standing_chalkboard_01) by ParzivalCG
- [Throw Pillows 01](https://polyhaven.com/a/throw_pillows_01) by Serhii Khromov
- [Tool Cart](https://polyhaven.com/a/tool_cart) by Savva Zakharov
- [Trashbag](https://polyhaven.com/a/trashbag) by Benny Weimer
- [Utility Box 01](https://polyhaven.com/a/utility_box_01) by James Ray Cock
- [Vintage Suitcase](https://polyhaven.com/a/vintage_suitcase) by Maximilian Schuster
- [Wooden Stool 01](https://polyhaven.com/a/wooden_stool_01) by Kuutti Siitonen
- [Worn Metal Rack](https://polyhaven.com/a/worn_metal_rack) by Luca B

## Preparation

The game uses static, simplified versions of the source glTF scenes. Materials are resized and packed as WebP. Vertex data is quantized and compressed with meshoptimizer. The local [decoder](../vendor/meshopt_decoder.mjs) uses the [MIT license](../vendor/LICENSE-meshoptimizer.md). The bench vise is fixed in its rest pose. The public telephone uses recomputed vertex normals.

The jacaranda trunk and limbs use a simplified mesh. The nearby canopy uses 2,580 sampled locations, packed into three bytes per spray, and the leaf and alpha images from the same model. The next ring of trees reuses the same vertices and materials with [1,728 triangles for the wood](../art/canopy/branches.bin) and 430 leaf sprays. Distant foliage uses the original tree atlas.

The [baker](../interiors/tools/furnishings.mjs) decodes the same optimized geometry used in the browser. Keep [the placements](../placements.js) synchronized with the room layouts and rebake after moving furniture.

## Updating the models

To regenerate a model, download its **1K glTF** and the referenced buffers and textures. Keep the relative paths intact in a directory named for the Poly Haven asset ID. From the game directory, run the following commands with your local path to the scene.

```sh
npm install --no-save --no-package-lock sharp@0.35.6 @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 meshoptimizer@1.3.0
node tools/pack-props.mjs /path/to/tool_cart/mesh.gltf
# Rebuild the second ring whenever jacaranda_tree.glb changes.
node tools/tree-indices.mjs
node interiors/tools/bake.mjs garage
npm test
```

The converter accepts local source paths for credited models only. It writes the corresponding GLBs into this folder. It does not replace the leaf distribution or atlas if the source tree changes.
