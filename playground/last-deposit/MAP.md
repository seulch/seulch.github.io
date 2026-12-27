# Gangnam and Seoul map data

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The downloadable adapted databases [district.json](district.json), [terrain.json](terrain.json) and [seoul.json](seoul.json) are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The data is provided without warranty. These files are game assets and are unsuitable for real-world navigation.

The source is the [Seoul extract from BBBike](https://download.bbbike.org/osm/bbbike/Seoul/). The projection is centred at 127.045° E, 37.504° N. Local coordinates use metres, with east along X and south along Z. Around this origin the conversion uses 88,420 metres per degree of longitude and 110,990 per degree of latitude.

The playable rectangle is 4.86 × 3.33 km. Its 7,085 road segments total 358.5 km of centre lines, counting each mapped carriageway separately. The graph retains the largest connected component, street names, one-way flags, turns and bends. It excludes private access, driveways, most underground sections and parking aisles. Lane widths are estimated for play. GPS penalizes wrong-way travel but permits an escape at a cropped boundary. Bridges and underpasses share a flat rendering surface.

The bake fits oriented rectangles to building footprints and reduces their size where needed for road clearance. Heights come from mapping tags or seeded estimates. Open spaces are reserved for interactive landmarks. The 11,074 fitted structures use procedural exterior details. Story businesses and interior layouts are invented. The full city overview uses the municipal boundary, waterways, vegetation and major roads. Only the highlighted district is playable.

## Regenerating

The game already contains all three files. To refresh them, run the following commands in the game folder with Python 3.13. The downloaded source changes over time. Compare the resulting network, entrances and overview visually before publishing a new extract.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r tools/requirements.txt
curl --fail --location https://download.bbbike.org/osm/bbbike/Seoul/Seoul.osm.pbf -o Seoul.osm.pbf
.venv/bin/python tools/prepare_map.py Seoul.osm.pbf
npm test
```

The [generator](tools/prepare_map.py) reconstructs the river outlines from relation members where the regional extract cuts an outer ring beyond the city limits. It clips the result to the Seoul boundary. A change to the mapped streets may also require retuning the site coordinates and time-trial gates.
