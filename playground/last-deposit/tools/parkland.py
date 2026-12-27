"""Bake pedestrian trails, open lawns and crown cover into a sparse park atlas.

Requires the same Seoul extract and environment as prepare_map.py, plus
Node and cwebp. Run after district.json and frontages.json have been baked.
"""
import collections
import json
import math
import subprocess
import sys

import numpy as np
import osmium
import shapely as sh

from prepare_map import xy, region, dest, parts, project, dump

# 24 m squares, 34 interior samples and a one-texel guard on every side.
# Reserve a blank first tile for non-park areas.
tile, inner, columns = 24, 34, 56
origin = (-2304, -1792)
stride = inner+2
scale = tile/inner


def extract(path, parks):
    factory = osmium.geom.WKBFactory()
    trails, open_land = [], []
    margin = region.buffer(300)
    sh.prepare(margin)
    widths = dict(footway=2.45, path=1.68, steps=2.1, cycleway=3.15, pedestrian=3.7)
    for e in osmium.FileProcessor(path).with_locations().with_areas():
        if e.is_way() and e.tags.get('highway') in widths and len(e.nodes) > 1:
            if e.tags.get('tunnel') == 'yes' or e.tags.get('access') in ('private', 'no'):
                continue
            n = e.nodes[0]
            if not n.location.valid() or not margin.contains(sh.Point(*xy(n.lon, n.lat))):
                continue
            pts = [xy(p.lon, p.lat) for p in e.nodes if p.location.valid()]
            if len(pts) < 2:
                continue
            line = sh.LineString(pts)
            if not parks.intersects(line):
                continue
            width = e.tags.get('width', '').strip().removesuffix('m')
            try:
                w = min(5., max(1.1, float(width)))
            except ValueError:
                w = widths[e.tags['highway']]
            for stroke in parts(line.intersection(parks), 'LineString'):
                if stroke.length > .8:
                    coords = [round(v, 2) for p in stroke.simplify(.16).coords for v in p]
                    trails.append([round(w, 2), *coords])
        elif e.is_area() and (e.tags.get('landuse') == 'grass' or
                              e.tags.get('leisure') in ('pitch', 'playground')):
            ring = next(iter(e.outer_rings()), None)
            if ring is None:
                continue
            n = next(iter(ring))
            if not n.location.valid() or not margin.contains(sh.Point(*xy(n.lon, n.lat))):
                continue
            try:
                g = project(sh.from_wkb(factory.create_multipolygon(e))).buffer(0)
            except (RuntimeError, ValueError):
                continue
            if g.area < 30 or not parks.intersects(g):
                continue
            for shape in parts(g.intersection(parks)):
                if shape.area > 30:
                    open_land.append([[round(x, 1), round(z, 1)]
                                      for x, z in shape.simplify(.5).exterior.coords])
    return trails, open_land


def bake(path):
    data = json.loads((dest/'district.json').read_text())
    parks = sh.union_all([sh.Polygon(p).buffer(0) for p in data['parks']])
    sh.prepare(parks)
    trails, lawns = extract(path, parks)
    segments = []
    for w, *points in trails:
        for i in range(0, len(points)-2, 2):
            segments.append((*points[i:i+4], w*.5))
    tiles = {}
    for i, x in enumerate(range(origin[0], 2688, tile)):
        for j, z in enumerate(range(origin[1], 1664, tile)):
            if parks.intersects(sh.box(x, z, x+tile, z+tile)):
                tiles[i,j] = len(tiles)+1
    assert len(tiles) < columns*columns, 'Park atlas full'
    dump('parkways.json', dict(trails=trails, lawns=lawns, origin=origin, columns=columns,
                               inner=inner, tile=tile, cells=[j*256+i for i, j in tiles]))
    # The plan now rejects trees in walking corridors and on mapped lawns.
    # Use its surviving trunk coordinates for the visible soil and shade.
    trees = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', """
      import * as map from './map.js';
      import {streetPlan} from './street-obstacles.js';
      const trees=streetPlan(map).obstacles.filter(q=>q.kind==='tree');
      console.log(JSON.stringify(trees.map(({x,z,h})=>[x,z,h])));
    """], text=True, cwd=dest))

    def buckets(items):
        out = collections.defaultdict(list)
        for row in items:
            x, z = row[:2]
            u, v = row[2:4] if len(row) == 5 else (x, z)
            for i in range(math.floor((min(x,u)-origin[0]-9)/tile), math.floor((max(x,u)-origin[0]+9)/tile)+1):
                for j in range(math.floor((min(z,v)-origin[1]-9)/tile), math.floor((max(z,v)-origin[1]+9)/tile)+1):
                    if (i,j) in tiles:
                        out[i,j].append(row)
        return out

    cover, paths = buckets(trees), buckets(segments)
    size = columns*stride
    rgb = np.zeros((size, size, 3), np.uint8)
    xy0 = (np.arange(stride)-.5)*scale
    for (i, j), k in tiles.items():
        x = xy0[None, :]+i*tile+origin[0]
        z = xy0[:, None]+j*tile+origin[1]
        grass = sh.contains_xy(parks, x, z)
        path_distance = np.full(grass.shape, 2.3)
        shade = np.zeros(grass.shape)
        for a,b,c,d,r in paths[i,j]:
            u,v = c-a,d-b
            t = np.clip(((x-a)*u+(z-b)*v)/max(.0001,u*u+v*v), 0, 1)
            path_distance = np.minimum(path_distance, np.hypot(x-a-t*u, z-b-t*v)-r)
        for a,b,h in cover[i,j]:
            d2 = (x-a)**2+(z-b)**2
            shade = np.maximum(shade, .69*np.exp(-d2/(.126*h*h))+.33*np.exp(-d2/.66))
        u, v = (k%columns)*stride, (k//columns)*stride
        block = rgb[v:v+stride, u:u+stride]
        block[:,:,0] = grass*255
        block[:,:,1] = np.clip(128+path_distance*56, 0, 255)
        block[:,:,2] = np.clip(np.round(shade*31)*8, 0, 248)
    target = dest/'art/parkland.webp'
    ppm = f'P6\n{size} {size}\n255\n'.encode()+rgb.tobytes()
    subprocess.run(['cwebp','-quiet','-lossless','-m','5','-o',str(target),'--','-'], input=ppm, check=True)
    length = sum(math.hypot(c-a,d-b) for a,b,c,d,_ in segments)
    print(len(trails), 'trails,', round(length), 'metres,', len(lawns), 'lawns,', len(tiles), 'tiles')


if __name__ == '__main__':
    bake(sys.argv[1])
