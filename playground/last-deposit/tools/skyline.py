"""Bake out-of-district OSM buildings and a lower-resolution Seoul height field.
See MAP.md for data sources, attribution and the local metric projection.
"""
import gzip
import json
import math
import re
import sys
from pathlib import Path

import numpy as np
import osmium
import shapely as sh

out = Path(__file__).resolve().parents[1]
step, radius = 144, 116
bounds = -2260, -1760, 2600, 1570


def relief(folder):
    tiles = []
    for lon in (126, 127):
        with gzip.open(folder / f'N37E{lon}.hgt.gz', 'rb') as f:
            tiles.append(np.frombuffer(f.read(), dtype='>i2').reshape(3601, 3601))
    dem = np.column_stack([tiles[0][:, :-1], tiles[1]])
    axis = np.arange(-radius, radius + 1) * step
    x, z = np.meshgrid(axis, axis)
    ix = np.rint((1.045 + x / 88420) * 3600).astype(int)
    iz = np.rint((.496 + z / 110990) * 3600).astype(int)
    # SRTM contains canopy and rooftop returns. Reject isolated towers while
    # preserving narrow ridges. Keep the playable physics surface unchanged.
    h = np.percentile([dem[iz + j, ix + i] for i in range(-3, 4) for j in range(-2, 3)], 32, axis=0)
    x1, z1, x2, z2 = bounds
    edge = np.hypot(np.maximum(0, np.maximum(x1-x, x-x2)), np.maximum(0, np.maximum(z1-z, z-z2)))
    weight = np.clip((edge - step * 1.5) / 900, 0, 1)
    hills = np.maximum(h - 25, 0) * weight * weight * (3 - 2 * weight)
    return np.rint(hills).astype(int)


def number(tag):
    n = re.match(r'\s*(\d+(?:\.\d+)?)', tag or '')
    return float(n[1]) if n else 0


def towers(source):
    factory = osmium.geom.WKBFactory()
    x1, z1, x2, z2 = bounds
    buildings = []
    for e in osmium.FileProcessor(str(source)).with_locations().with_areas():
        if not e.is_area():
            continue
        t = e.tags
        kind = t.get('building')
        if kind in (None, 'no', 'construction', 'roof', 'shed', 'garage', 'parking'):
            continue
        ring = next(iter(e.outer_rings()), None)
        if ring is None:
            continue
        p = next(iter(ring))
        if not p.location.valid():
            continue
        x, z = (p.lon-127.045)*88420, (37.504-p.lat)*110990
        if abs(x)>10400 or abs(z)>10400 or x1+80<x<x2-80 and z1+80<z<z2-80:
            continue
        distance = math.hypot(max(x1-x, x-x2, 0), max(z1-z, z-z2, 0))
        if distance > 8200:
            continue
        height = number(t.get('height')) or number(t.get('building:levels')) * 3.25
        threshold = min(115, 12 + distance * .014)
        apartment = kind in ('apartments', 'residential', 'dormitory')
        if height and height < threshold or not height and threshold > (86 if apartment else 57):
            continue
        try:
            geo = sh.from_wkb(factory.create_multipolygon(e))
        except (ValueError, RuntimeError):
            continue
        for poly in geo.geoms:
            if poly.area * 88420 * 110990 < max(100, distance*.097):
                continue
            xy = np.array(poly.exterior.coords) - [127.045, 37.504]
            box = sh.Polygon(xy * [88420, -110990]).minimum_rotated_rectangle
            if box.geom_type != 'Polygon':
                continue
            a,b,c = np.array(box.exterior.coords)[:3]
            x,z = (a+c)/2
            w, l = math.dist(a,b), math.dist(b,c)
            if min(w,l)<6 or max(w,l)>155 or x1-5<x<x2+5 and z1-5<z<z2+5:
                continue
            if abs(x-5100)<60 and abs(z+949)<60:
                continue
            # Seeded fallback only for unmapped heights. Do not inflate
            # low-rise industrial roofs into apartment towers.
            u = (e.orig_id() * 2654435761 % 4294967296) / 4294967296
            h = height or (min(86, w*l*.087)*( .68+.32*u) if apartment
                           else min(57,math.sqrt(w*l)*(.49+.69*u)))
            if h >= threshold:
                x, z, w, l = map(round, (x, z, w, l))
                yaw = round(math.degrees(math.atan2(a[1]-b[1], b[0]-a[0])))
                # Test the corners after quantization. A visible-only building
                # must never stick into the drivable side of the map edge.
                c, s = abs(math.cos(math.radians(yaw))), abs(math.sin(math.radians(yaw)))
                dx, dz = (w*c+l*s)/2 + 2, (w*s+l*c)/2 + 2
                if x1-dx < x < x2+dx and z1-dz < z < z2+dz:
                    continue
                buildings.extend([x,z,w,l,round(h),yaw])
    return buildings


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    terrain = relief(folder)
    city = towers(folder / 'Seoul.osm.pbf')
    for name, data in [('ridges', dict(step=step, size=len(terrain), heights=terrain.ravel().tolist())),
                       ('skyline', city)]:
        path = out / (name + '.json')
        path.write_text(json.dumps(data, separators=(',', ':')) + '\n')
        print(path.name, path.stat().st_size)
    print(len(city)//6, 'outlying buildings, highest', max(city[4::6]))
