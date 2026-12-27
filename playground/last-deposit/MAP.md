# Gangnam and Seoul map data

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The downloadable adapted databases [district.json](district.json), [frontages.json](frontages.json), [terrain.json](terrain.json), [parkways.json](parkways.json), [skyline.json](skyline.json) and [seoul.json](seoul.json) are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The data is provided without warranty. These files are game assets and are unsuitable for real-world navigation.

The source is the [Seoul extract from BBBike](https://download.bbbike.org/osm/bbbike/Seoul/). The projection is centred at 127.045° E, 37.504° N. Local coordinates use metres, with east along X and south along Z. Around this origin the conversion uses 88,420 metres per degree of longitude and 110,990 per degree of latitude.

The playable rectangle is 4.86 × 3.33 km. Its 7,085 road segments total 358.5 km of centre lines, counting each mapped carriageway separately. The graph retains the largest connected component, street names, one-way flags, turns and bends. It excludes private access, driveways, most underground sections and parking aisles. Lane widths are estimated for play. GPS penalizes wrong-way travel but permits an escape at a cropped boundary. Bridges and underpasses share a flat rendering surface.

The bake fits oriented rectangles to building footprints and reduces their size where needed for road clearance. Heights come from mapping tags or seeded estimates. Open spaces are reserved for interactive landmarks. The 11,074 original lots keep their indices so that the game can identify mission doors. The COEX forecourt also has [a custom hotel exterior and 41 planted seats](concourse.js). The tower occupies part of the mapped hotel site. Its 112-metre height, facades and landscaping are artistic approximations. Story businesses and interior layouts are invented. The full city overview uses the municipal boundary, waterways, vegetation and major roads. Only the highlighted district is playable.

The [second pass](tools/frontages.py) adds 741 structures. It recovers 162 small building footprints by fitting an offset rectangle within the original outline. Another 579 are estimates around mapped indoor businesses or other building points where the source lacks an outline. Their size, orientation and appearance are artistic approximations. Each row of frontages.json contains centre X and Z, width, depth, yaw in radians, height, facade style, a residential flag and a final flag that distinguishes estimates (1) from recovered outlines (0). The same footprints drive the street meshes, map, lighting and collisions. The generator reserves space for sidewalks, water, parks, station entrances and mission approaches.

## Park paths and tree clearance

The [park layout](parkways.json) includes 132 sections of mapped paths totaling 14,591 metres inside the district’s parks. The [generator](tools/parkland.py) clips pedestrian and cycle routes to each park. Widths come from the map where available and otherwise use estimates by route type. The 20 mapped lawn, playground and sports areas are kept clear of generated park trees. Individual trees, ground materials and worn edges are visual approximations.

Both the renderer and collision system read the same layout. The [ground texture](art/parkland.webp) uses 24-metre tiles to store the park boundary, distance to a path edge and shade beneath each remaining tree. Each tile includes samples from its neighbours to avoid seams. To reproduce it, install Node.js and cwebp before running the commands below. Regenerate it if tree placement changes.

## Horizon and riverfront

The [skyline bake](tools/skyline.py) uses the same BBBike extract. It retains 4,636 additional buildings outside the driving area. Each record in skyline.json is a sequence of six numbers giving the centre X and Z, width, depth, height in metres and rotation in degrees. Where no heights were mapped, these are estimates. The distant shells inside the driving area reuse the fitted lots in district.json and frontages.json. None of the additional buildings change the street graph or the save format.

The two [Jamsil venues](https://stadium.seoul.go.kr/reserve/jamsil) use the fitted sites of OSM relations 20348235 and 6114542. Their rectangular ground floors match the collision boundaries. The projecting canopies and lights are artistic interpretations. The tapering [Lotte World Tower](https://www.kpf.com/news/sky-bridge-opens-at-lotte-world-tower-541-meters-above-seoul) and the Namsan broadcast tower use OSM node 12520558001 and way 370286010 as anchors.

The separate [elevation grid](ridges.json) uses Mapzen [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) in Skadi format, accessed 2026-12-27. Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. Global ETOPO1 terrain data from the U.S. National Oceanic and Atmospheric Administration. See [terrain source acknowledgments](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). The 233 × 233 grid has 144-metre spacing. It suppresses rooftop returns and eases down to the level surface of the playable district. Heights are for the distant view only.

## Street surfaces and lighting

The [lighting texture](art/irradiance.webp) is derived from the same OpenStreetMap data © OpenStreetMap contributors. The adapted source databases and their license are linked above. The image samples the district at 1.5-metre intervals, with the northwest corner at local coordinates (−2260, −1760). Its RGB channels store square-root compressed irradiance. Alpha stores visibility of the sky.

The [light placement script](tools/street-probes.mjs) uses the game’s lamps and shopfronts. The [offline baker](tools/irradiance.cpp) checks line of sight against a height map, estimates sky visibility along 20 directions and computes two diffuse bounces. This is an approximation for street level. Upper floors receive a decreasing share of the spill light.

The [surface lookup](art/verges.webp) uses the same 1.5-metre grid and OpenStreetMap data © OpenStreetMap contributors under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Red stores signed distance from a road edge, green stores distance from nearby walls and blue estimates rain shelter using wall distance and building height. The shader uses these values to vary paving, puddles and dampness.

Mobile devices and GPUs limited to textures below 3,240 pixels load the [1,620 × 1,110 light map](art/irradiance-mobile.webp) and [1,944 × 1,332 surface map](art/verges-mobile.webp). The reduced maps come from the same source samples and cover the same district. The playable road and collision data are identical across devices.

Run `node tools/verges.mjs` and `sh tools/bake-light.sh` after changing the network or building geometry. For changes to light placement alone, rerun the lighting script. It needs a C++17 compiler, Node 22.12 or newer and `cwebp` on the command path. The intermediate files are temporary.

## Regenerating

The game already contains the generated data. To refresh them, run the following commands in the game folder with Python 3.13. The downloaded source changes over time. Compare the resulting network, entrances and overview visually before publishing a new extract.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r tools/requirements.txt
curl --fail --location https://download.bbbike.org/osm/bbbike/Seoul/Seoul.osm.pbf -o Seoul.osm.pbf
.venv/bin/python tools/prepare_map.py Seoul.osm.pbf
.venv/bin/python tools/frontages.py Seoul.osm.pbf
.venv/bin/python tools/parkland.py Seoul.osm.pbf
for tile in N37E126 N37E127; do
  curl --fail --location "https://s3.amazonaws.com/elevation-tiles-prod/skadi/N37/$tile.hgt.gz" -o "$tile.hgt.gz"
done
.venv/bin/python tools/skyline.py .
node tools/verges.mjs
sh tools/bake-light.sh
npm test
```

The [generator](tools/prepare_map.py) reconstructs the river outlines from relation members where the regional extract cuts an outer ring beyond the city limits. It clips the result to the Seoul boundary. A change to the mapped streets may also require retuning the site coordinates and time-trial gates.
