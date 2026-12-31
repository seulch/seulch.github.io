# Last Deposit

[Play in a browser](https://seulch.github.io/playground/last-deposit/) · [Matt An’s Playground](https://seulch.github.io/#playground)

Joon is midway through his night shift when his mother calls. The moving truck has arrived, and her ₩180 million housing deposit is missing. He and two childhood friends have until dawn to find it. The nine chapters follow their search through Gangnam, from a receipt in a moving box to a choice on live television.

## Playing

Use a WebGL 2 browser with hardware acceleration. The game automatically selects touch controls on phones and tablets, and keyboard and mouse on desktop. To change that choice, open **Settings → Controls** and select **Auto**, **Touch** or **Keyboard**. Your selection is remembered on this device.

### Touch

- Drag the left stick to walk or strafe. Push it fully forward to sprint. Swipe the scene to turn and look around.
- Tap the highlighted action to enter a car or interact at a location. The shop icon opens local services.
- In the car, drag the stick left or right to steer. Hold **Gas** to accelerate. Hold **Brake / R** to stop and keep holding to reverse. **Exit** appears at low speed.
- Tap aim or crouch to toggle it. Hold attack and drag to adjust aim. Tap the weapon and ammo display to cycle equipment, or the circular arrow to reload.
- Tap the objective for details. Tap the minimap to open the map, drag to pan, pinch to zoom and tap a destination to set GPS. Use the top buttons to change camera or pause.

### Keyboard and mouse

| Input | Action |
| --- | --- |
| W A S D | Walk, turn, accelerate, reverse or steer |
| F | Enter or leave a stopped vehicle |
| E | Enter a building, use an object or complete an objective |
| M | Open the district map, Seoul overview and job board |
| B | Shop, upgrade or use local services at a venue |
| Shift / Space | Sprint / jump on foot, handbrake while driving |
| C | Toggle mouse look |
| Right drag | Aim and turn the camera |
| Hold left Alt | Look around with the mouse or arrow keys while keeping your heading |
| Tab | Recall full objective details, cash, equipment and control hints |
| V | Switch between third person and eye level on foot. In a vehicle, cycle through chase, cockpit and hood views |
| G | Hide or restore the HUD, world markers and route arrows |
| Arrow keys | Look around with the keyboard |
| X | Crouch and hide |
| Left click or J / R / 1–7 | Attack / reload / choose equipment |
| H | Horn |
| P or Escape | Pause or go back |

Hold forward or sprint during entry to get into the car faster. At low speeds F brakes before you step out. At higher speeds, slow down first. The camera follows the door and returns to the chase view when it closes.

To limit camera motion, turn on **Reduced camera motion** in Settings. It starts with your device preference and removes camera bob, impact shake, speed-dependent zoom, motion blur while driving and the swing around the car door.

The orange line follows your objective. Select a destination in the map to set a mint waypoint. Clear it to return to the story route. The numbered stops include 13 accessible interiors. Free roam unlocks the whole district immediately. Night fares, deliveries, the seven-gate Teheran loop, eight collectible photos and property income fund your garage.

Progress uses one local browser save. Starting a new story or free roam replaces the current checkpoint after confirmation. Use **Settings → Export checkpoint** to download a JSON copy and **Import checkpoint** to load it on another device. A saved game resumes outside if you were in a building. A job in progress restarts from the job board. Completed jobs, unlocks, photos, records, owned properties and story choices persist.

## Driving and impacts

Rain reduces grip across the district, so brake earlier on wet roads. Hold **S** or **Brake / R** to slow down and keep holding to select reverse after a short pause. **Space** or the parking brake button locks the rear wheels. Release it and steer into the slide to recover. Wheel rotation, tire smoke and rubber tracks follow each tire separately.

A hard frontal impact damages the vehicle. A glancing hit keeps momentum along the obstruction. Reverse or steer away to get clear. Holding the accelerator against the same wall will leave the car stopped. Turn on **Reduced camera motion** in Settings to disable the impact jolt.

For a glancing hit on a lamp, tree or car, the [solver](street-physics.js) locates the first contact within the movement step. It then applies the impulse and spends the remaining time on the resulting slide. The side piers on the COEX loading hall use the same measurements for drawing and collision. [Crash fragments](crash-fx.js) scatter back from a wall and carry part of the motion of a vehicle they strike. Repairs clear the burst.

Door approaches account for passing traffic before and during boarding. Joon can take the other door or wait, and a change of course restores the appropriate driving or walking state. Vehicle movement checks bumper contact against pedestrians throughout the step. A fall beside a wall follows the available space. Signal poles flex around anchored feet and their arms settle under load. The fixtures retain their signal phase and deformation while sectors unload and reload.

Cars and pedestrians share [street object positions](street-obstacles.js) with the renderer. The [contact calculations](collision.js) use the dimensions of each vehicle, including the longer van. [Movement](street-physics.js) checks both the body and its rotating corners, transfers momentum between cars and uses separate responses for heavy fixtures and lighter items. A parked scooter, sign or bin can tip over. When several objects are struck together, each checks its landing space against walls and other debris. A delivery scooter pinned between the bumper and a wall rocks under load, falls as the vehicle backs away and can slide along the pavement on the next contact. Tires follow the mapped sidewalk triangles and the raised and dropped curb sections, including granite median edges. Each wheel can climb separately. The stone below the windows at Hanbit Villa, the steel garage jambs and the hotel door frames use the same dimensions in the street model and the collision tests. The [front and rear profiles](vehicles/crumple.js) follow the damaged mesh. For example, a lamp post can settle into the middle of a dent while the corners of the bumper remain intact. Side clearance still uses the original vehicle width. Cars can skid and spin but stay upright.

At the print shop, a bumper can push the cardboard into both recycling bins. Loose items slide together while there is room. If the car pins a bin against a solid obstacle, [the plastic folds](bin-damage.js) and the rim creases. A turning bumper can also strike a scooter even if the car is barely moving forward.

After a [delivery scooter](scooter-fall.js) tips, its lower mirror and grip bend inward and the stand folds back. The weight of the frame and engine determines how it rests on the curb. A scooter wedged against a wall can block the bumper. Back away to give it room to fall.

A side impact can send a parked car sliding across several lanes. Its weight, the point of contact and the available tire grip determine how far it moves and how quickly it spins. The hood and trunk fold separately from their supports. The plate twists on its bracket and the lamp mounts can give way.

A near head-on collision spreads the force across the overlapping bumper faces. A hard enough hit can tear the grille, expose the cooling pack and knock individual projectors out of their mounts. The main opening follows the strongest frontal hit. Other damage zones still deform independently.

After a spin, [traffic drivers](traffic.js) check the lanes near their wheels before trying to rejoin. A stranded driver waits with the hazards on. Severe impacts can disable an ordinary traffic car. It coasts to a stop, stays solid and cannot be driven. The car can clear once you leave the area. A mission pickup keeps its reserved parking space.

The [street fleet](vehicles/fleet.js) includes crossovers and liftbacks. Headlamps and brake lights stay visible as cars move away, with [reflections](avenue-cars.js) on wet roads. Their different roof heights affect the chase camera. They share the existing save format.

On broad streets, [distant traffic](distant-traffic.js) follows the mapped carriageways and queues at red lights. As an approaching car enters the nearby simulation, it can take a departing car’s slot. The game checks the space for people, vehicles and obstacles before the handoff. Only nearby cars take part in crashes. On High, the game tracks up to 40 ordinary traffic cars with full physics, with lighter traffic animation extending to about 416 metres.

Traffic follows the painted lanes, including the bus corridor and merges where a road changes width. Drivers watch the queue ahead, give way to cross traffic and follow the same signal phases that light the junctions. Drivers brake when someone steps into their path. A late crossing can still lead to contact. The bumper can knock the player sideways, interrupt movement and cause injury. The driver brakes as the player regains their footing. The game checks for walls and other obstacles during that movement.

Hard hits leave [localized damage](vehicles/damage.js) on both vehicles in a player collision. Contact direction and speed determine which panels crumple, where paint scrapes, and how the occupants move against their belts. Damaged glass can crack, individual lamps can go out, and a crushed radiator can vent steam. Choose **Workshop → Repair** at the garage to restore the car. Checkpoints and exports remember up to four damage areas on the current car and any required mission vehicle. Older saves keep their original vehicle health.

[Steel guardrails](crossing-rails.js) protect selected crosswalk approaches. A glancing hit can scrape the side of the car. A harder strike buckles the nearest panels while the feet stay anchored. The bend remains if you return during the same session. Cars and pedestrians can pass around the ends.

A severe hit can knock out a streetlamp. Steel poles can bend above the base. On wired utility poles the arm can give way while the mast stays in place. Broken lamps and scattered parts remain local to the current play session. The road lighting accounts for the four nearest failed lamps. A torn-off plate stays missing on the saved car until repair, even after the loose pieces have cleared.

Police look for a clear approach lane before a cruiser appears. The check includes the whole car, people and loose objects. When the street is blocked, the unit waits and tries again. Passing vehicles and patrols leave room for a bystander to sidestep, or stop if a wall closes that gap.

Patrol cars brake before an officer steps out through an unobstructed door. Officers and guards check parked cars and fallen objects as they move, and can go around a row of vehicles.

Commuters carry shopping bags, briefcases and backpacks. Their hand positions and arm swings follow what they carry. Nearby pedestrians watch for traffic in both directions, including reversing or skidding cars. They slow down, step away from an approaching bumper and leave more space for open umbrellas. A horn draws glances. A hard crash between two cars can make bystanders turn toward the sound, brace and run. Someone who sees the player aiming a weapon can back away. A short pause between reactions keeps the same crash from repeatedly startling the crowd. If a vehicle strikes someone, the direction of contact and nearby obstacles guide their fall. A released umbrella moves separately.

[Forecourts](forecourts.js) include planters with seating, district maps and small kiosks. They are scenery with solid footprints. The district maps show nearby streets, and the kiosks have no shop menus.

## Graphics

New desktop players start on Balanced. New mobile players start on Performance. Saved graphics choices take priority. High increases the visibility range, mirror resolution and rain density. Performance reduces those costs, uses a cached daylight shadow map and skips multisampling, volumetric lighting, screen-space ambient occlusion and motion blur. These three modes can reduce render resolution if frame times rise. At a steady 30 Hz the game tries a smaller image for 90 frames and restores the previous resolution if that does not improve the frame rate. Native uses High effects at the display pixel ratio, with a budget of 8.3 million pixels and adaptive resolution disabled. The frame counter shows the actual render dimensions. Start with Balanced on laptops.

The cockpit has working instruments, navigation and mirrors. Windshield seals, vents and dashboard reflections stay visible between showers. Rain collects on the glass between wiper sweeps, and damage affects the view through the windshield. The outside hood camera gives you a clear view past cracked glass. All three mirrors share one rear camera at a reduced refresh rate. Nearby vehicles can appear slightly offset in the side mirrors. Press V twice from chase view to see over the hood.

The [distant city](MAP.md) uses the same building footprints as the street underneath, with additional mapped buildings and terrain beyond the playable district. Two stadiums on the east bank, Lotte World Tower and N Seoul Tower have custom silhouettes. Their architecture is approximate.

The district combines a [baked street lighting map](MAP.md) with two local shadow maps on Balanced, High and Native. At night the maps follow nearby streetlamps. In daylight they cover 43 metres around the player and a wider 216-metre area. Characters and cars receive the same shadows as the street. Performance reuses a 132-metre daylight shadow map for buildings and trees, refreshing as the player and sun move. People and cars keep their own contact shadows. The sun follows an approximate late-spring path for Gangnam, with solar noon at 12:32 KST.

Direct sunlight, diffuse skylight and reflected light respond separately to tower shadows on streets and paving. On Balanced and higher, bright visible sources spread through the simulated camera aperture when the browser supports HDR rendering. A single batch of [fallen leaves](street-leaves.js) gathers near the tree wells. Passing cars and footsteps disturb dry leaves more than wet ones. Performance skips the leaf batch and the aperture pass.

On Balanced, High and Native, both low beams on the player’s car cast shadows. Each follows its lens as the car pitches, the nose deforms or a lamp breaks. Traffic and the Performance preset use simpler pools of light. The chase and hood cameras use a short simulated exposure on nearby scenery above 8 m/s. The car and HUD stay sharp. A hard impact or camera cut interrupts the effect.

The [street materials](art/facade-materials.md) include a window and lobby texture for the hotel at COEX. Its reception area is visible through the glass. The hotel is exterior scenery. The plaza has planted seats and trees, and old checkpoints under these additions move to open pavement or nearby parking. The story stops and routes are unchanged.

[Tire wear](carriageway.js) follows the lane geometry on both sides of the road. The renderer updates a 192-metre patch as the camera moves. Water collects along the shoulders and in shallow depressions. The [painted speed numbers, Hangul and yield markings](markings.js) and the guardrails are illustrative. Their exact locations are not surveyed.

On commercial streets, [digital displays and projecting shop signs](shopfront-light.js) share a texture. The displays change on staggered schedules. Up to four nearby screens cast coloured highlights on the cars, pedestrians and pavement. The businesses and the placement of the screens are fictional.

A hard bumper impact can fracture a [shop window](shop-windows.js). Each pane keeps the crack at its own contact point, bounded by the metal frame. The laminated panel stays solid. The most recent 64 strikes can be restored when the block loads again during that session. Checkpoints do not store storefront damage.

On Balanced and above, a nearby shop window can reflect passing vehicles and pedestrians. A single off-axis camera looks through the most prominent sheet of glass from behind the storefront. Other windows and the Performance preset use the six-sided street capture and local ground lighting.

Close to the street, [upper-floor rooms](office-interiors.js) have ceilings, side walls, blinds and recessed lights. A single [sheet of furnished walls](art/suites.webp) supplies the back walls. Consecutive windows can look into one room. The walls use the camera angle and the building’s window spacing to place each surface. These rooms are visible from the street only. If the sheet is unavailable, the game keeps the original flat window textures. Distant windows, balconies and mirror views also use those textures.

On Balanced and above, [office glass](window-cast.js) reflects nearby buildings using their positions, widths, depths, orientations and heights. The renderer traces the outgoing ray against a small set of nearby boxes. It approximates the reflected windows and omits small rooftop details. Performance uses the street capture and sky without the extra intersection tests.

Near the player, a six-sided capture of the street supplies reflections for the paint, glass and windows. A separate mirrored camera provides wet-road reflections. On Balanced and above, a reduced-resolution pass samples nearby surfaces for contact shade and reflected colour. It checks sun, streetlamp and headlamp visibility along the view ray. The final pass combines this light with reflections and glow before mapping highlights to the display. HDR buffers use half floats where supported. The game falls back to eight-bit color on other devices.

[Room lighting and character shading](interiors/README.md) use a separate offline bake. The game ships the resulting images and meshes. The garage and its lift car share an interior reflection capture. Ground-floor glazing samples the actual block outside when the player enters. Furniture and tools load on demand. No lighting tools run in the browser.

All three presets use 3D branches and wind-driven foliage nearby. A second, lighter ring of trees shares the same bark, trunk positions and limb patterns. On Performance the rings cover a smaller area. Moving cars cast paired low beams and brake reflections onto the scanned asphalt, with wet tire spray above walking speed. The pavers use their own normals, roughness and seams. Performance keeps lighter distant foliage, limits tire spray to the player and omits secondary vehicle lights. The occupants, hands and steering are rendered in nearby cars. Distant traffic uses simplified meshes.

The [park paths](MAP.md) follow mapped footways. Trees leave room along each path and avoid open lawns. Grass bends near shoes and tires. Cars on soil slow down sooner when coasting, take longer to brake and lose more grip in rain. Each wheel samples the terrain separately. The same paving, grass and curbs determine the height of a planted shoe and its shadow.

The crowd combines 48 profiles with different coats, accessories and walking rhythms. The crew keep their individual looks. At close range, the eyelids follow the revised curvature of each eye socket. The irises and lashes are shaded on the head mesh. They shift their gaze and adjust their sleeves while waiting. In conversations, the speaker can turn toward the listener, change their phone grip or gesture with a free hand. Quick advances blend into the next pose. At curbs, heel and toe samples guide the planted foot and the hips settle over the change in height. Some vehicles in traffic have a different body or livery. An acquired car keeps its trim and paint through a save, reload or export. Existing version 1 saves remain supported.

On wet sidewalks, walkers tilt and raise [umbrellas](actors/umbrella.js) around one another, signs, walls and traffic. They can step sideways when the pavement is clear. The arm follows the handle and the canopy settles after passing the obstruction.

A [moving cloud layer](sky-state.js) arrives before the rain. Its colour and position carry into office windows, car paint and puddles. Distant upper floors remain visible above the denser mist near the road. Rain streaks respond to the moving camera, passing headlights and the two nearby streetlights. A camera cut resets the motion estimate.

Rain splashes on streets, gutters and pavement at their rendered heights. Shoe prints and ripples follow the planted foot. The trailing axle displaces water on the road, switching axles in reverse. Tracks and mist linger briefly at the point of contact after the car turns or stops.

## Development

Serve the **repository root** with `python3 -m http.server 8000 --bind 127.0.0.1`, then visit [the local game](http://127.0.0.1:8000/playground/last-deposit/). Localhost loads the source modules directly. No backend, API key or external tile service is required. The title loads before the 3D engine. The game prepares the impact shaders and shared debris meshes before driving. Nearby scenery is generated in 114-metre sectors, with distant meshes disposed as the player moves.

GitHub Pages serves the committed `runtime.min.js`. After editing the game, run `npm ci`, `npm run build` and `npm run check:build` from this directory. Commit the refreshed runtime alongside its sources. Test the [published configuration locally](http://127.0.0.1:8000/playground/last-deposit/?release) before pushing. The build leaves the title, map data, saved-game logic and third-party modules shared with the menu. The browser can fall back to the individual modules if the bundle fails to load. Increment the cache versions in `index.html` and the interior light-map URL in `interiors.js` together when shipping changes.

Starting play fetches character rigs, textures, terrain and interior finishes in parallel. The district map pair is chosen after the renderer reports the hardware texture limit. The first loading counter tracks decoded assets. The next three stages cover street setup and preparing the indoor and outdoor renderers.

Run `npm test` in this directory with Node 22.12 or newer. The tests cover acceleration and stopping at several frame rates, passenger and driver approaches, camera recentering, oblique and reverse impacts, wheel contact on curbs, vehicle clearance, damage persistence, guardrail bends and doorway clearance, lane marking placement, lamp failure, pedestrian passing and traffic reactions, street furniture, the district scale, roads, all directed journeys between story stops, collisions, chapter structure, time limits, checkpoint validation, prop decoding, atlas integrity and release URLs. For a browser check, drive from the garage to the apartment, try an interior, use both map views, escape a pursuit, switch cars, and export and restore a checkpoint.

The [traffic tests](tests/distant-traffic.test.js) check handoffs into the nearby fleet at all three detail levels. They drive into approaching cars at 15, 30, 60 and 120 simulation steps per second, in both gears, with centre and offset hits. Each test checks for contact, momentum transfer and separation.

Run `node tools/check-street-impacts.mjs` for the longer curbside test. It approaches each loose street object from 24 directions using a sedan in drive and a van in reverse. It varies the speed and simulation rate, skips blocked starting positions and reports the first overlap of 1 mm or more. It checks the car body and plate, nearby street geometry and the changing footprints of the displaced objects. This samples the simulation, so it cannot establish that every possible crash is clear.

The story, vehicles, businesses and characters are fictional. The street network follows real geography. Buildings use simplified footprints, estimated heights and original modular facades. In blocks with incomplete outlines, [some buildings](MAP.md) use the positions of mapped shops and offices to estimate their footprints. The city has flat terrain, and bridges and tunnels are simplified. The Tancheon footbridge is scenery. The Seoul overview provides context outside the playable district. See [map data and regeneration](MAP.md).

## Credits and licenses

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- [Three.js r180](https://threejs.org/) and the local loaders, utilities and environment module use the [MIT license](vendor/LICENSE-three.txt).
- Six optimized, rigged characters use [Mint base meshes](actors/CREDITS.md) released under CC0. The [vehicle models and liveries](vehicles/CREDITS.md) were built for the game.
- [Furniture, tools and close trees](props/README.md) use CC0 assets from Poly Haven and the [MIT-licensed meshoptimizer decoder](vendor/LICENSE-meshoptimizer.md).
- Day and dawn use Poly Haven’s [Kloofendal 48d Partly Cloudy](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest, and [Belfast Sunset](https://polyhaven.com/a/belfast_sunset_puresky) by Dimitrios Savva, Greg Zaal and Jarod Guest. Both are [CC0](https://polyhaven.com/license) panoramas, stored as 2048 × 1024 WebP.
- The storm layer uses [Overcast Soil (Pure Sky)](https://polyhaven.com/a/overcast_soil_puresky) by Sergej Majboroda, with sky edits by Jarod Guest, under [CC0](https://polyhaven.com/license). The local 2048 × 1024 WebP uses the upper hemisphere of the tone-mapped panorama.
- The park uses the color and normal maps from [Leafy Grass](https://polyhaven.com/a/leafy_grass) by Charlotte Baglioni and the color map from [Grass Path 2](https://polyhaven.com/a/grass_path_2) by Rob Tuytel, released under [CC0](https://polyhaven.com/license). Local versions are encoded as WebP.
- Road and paving textures use Poly Haven’s [Asphalt 02](https://polyhaven.com/a/asphalt_02) and [Concrete Pavement](https://polyhaven.com/a/concrete_pavement) under [CC0](https://polyhaven.com/license). They are converted to WebP. The asphalt data image packs ambient occlusion, roughness and height. The paver image packs tangent-space X and Y normals with roughness in the blue channel.
- The cover, dialogue portraits, night sky, distant trees, [storefront artwork](art/facade-credits.md), [street materials](art/facade-materials.md) and [room textures](interiors/README.md) were generated for this game with OpenAI image tools. The score and ambience were made with OpenAI Sound. The engine, impact, siren and interaction effects use Web Audio synthesis.
- [Anton](art/anton-LICENSE.txt) and [DM Sans](../../fonts/dm-sans-LICENSE.txt) use the SIL Open Font License.
