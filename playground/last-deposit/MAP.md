# Gangnam and Seoul map data

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The downloadable adapted databases [district.json](district.json), [terrain.json](terrain.json) and [seoul.json](seoul.json) are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The data is provided without warranty. These files are game assets and are unsuitable for real-world navigation.

The source is the [Seoul extract from BBBike](https://download.bbbike.org/osm/bbbike/Seoul/). The projection is centred at 127.045° E, 37.504° N. Local coordinates use metres, with east along X and south along Z. Around this origin the conversion uses 88,420 metres per degree of longitude and 110,990 per degree of latitude.

The playable rectangle is 4.86 × 3.33 km. Its 7,085 road segments total 358.5 km of centre lines, counting each mapped carriageway separately. The graph retains the largest connected component, street names, one-way flags, turns and bends. It excludes private access, driveways, most underground sections and parking aisles. Lane widths are estimated for play. GPS penalizes wrong-way travel but permits an escape at a cropped boundary. Bridges and underpasses share a flat rendering surface.

The bake fits oriented rectangles to building footprints and reduces their size where needed for road clearance. Heights come from mapping tags or seeded estimates. Open spaces are reserved for interactive landmarks. The 11,074 fitted structures use procedural exterior details. The COEX forecourt also has [a custom hotel exterior and 41 planted seats](concourse.js). The tower occupies part of the mapped hotel site. Its 112-metre height, facades and landscaping are artistic approximations. Story businesses and interior layouts are invented. The full city overview uses the municipal boundary, waterways, vegetation and major roads. Only the highlighted district is playable.

## Street surfaces and lighting

The [lighting texture](art/irradiance.webp) is derived from the same OpenStreetMap data © OpenStreetMap contributors. The adapted source databases and their license are linked above. The image samples the district at 1.5-metre intervals, with the northwest corner at local coordinates (−2260, −1760). Its RGB channels store square-root compressed irradiance. Alpha stores visibility of the sky.

The [light placement script](tools/street-probes.mjs) uses the game’s lamps and shopfronts. The [offline baker](tools/irradiance.cpp) checks line of sight against a height map, estimates sky visibility along 20 directions and computes two diffuse bounces. This is an approximation for street level. Upper floors receive a decreasing share of the spill light.

The [surface lookup](art/verges.webp) uses the same 1.5-metre grid and OpenStreetMap data © OpenStreetMap contributors under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Red stores signed distance from a road edge, green stores distance from nearby walls and blue estimates rain shelter using wall distance and building height. The shader uses these values to vary paving, puddles and dampness.

Mobile devices and GPUs limited to textures below 3,240 pixels load the [1,620 × 1,110 light map](art/irradiance-mobile.webp) and [1,944 × 1,332 surface map](art/verges-mobile.webp). The reduced maps come from the same source samples and cover the same district. The playable road and collision data are identical across devices.

Run `node tools/verges.mjs` and `sh tools/bake-light.sh` after changing the network or building geometry. For changes to light placement alone, rerun the lighting script. It needs a C++17 compiler, Node 22.12 or newer and `cwebp` on the command path. The intermediate files are temporary.

## Regenerating

The game already contains all three files. To refresh them, run the following commands in the game folder with Python 3.13. The downloaded source changes over time. Compare the resulting network, entrances and overview visually before publishing a new extract.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r tools/requirements.txt
curl --fail --location https://download.bbbike.org/osm/bbbike/Seoul/Seoul.osm.pbf -o Seoul.osm.pbf
.venv/bin/python tools/prepare_map.py Seoul.osm.pbf
node tools/verges.mjs
sh tools/bake-light.sh
npm test
```

The [generator](tools/prepare_map.py) reconstructs the river outlines from relation members where the regional extract cuts an outer ring beyond the city limits. It clips the result to the Seoul boundary. A change to the mapped streets may also require retuning the site coordinates and time-trial gates.
