"""Restore small OSM building sites and fit shops in unmapped blocks.

Run after prepare_map.py. This second pass never renumbers fitted lots or
changes the routes, mission anchors or doors already in district.json.
"""
import json
import math
import random
import sys
from collections import defaultdict

import numpy as np
import osmium
import shapely as sh
from shapely import Point, Polygon, LineString, STRtree

from prepare_map import dest, dump, parts, project, region, xy


def indoor(tags):
    return (tags.get('shop') not in (None, 'no', 'vacant', 'kiosk') or
            tags.get('amenity') in ('restaurant', 'cafe', 'bar', 'fast_food', 'bank',
                                    'dentist', 'doctors', 'clinic', 'pharmacy', 'post_office') or
            tags.get('tourism') in ('hotel', 'motel', 'hostel') or
            tags.get('building') not in (None, 'no') or tags.get('office')) and tags.get('underground') != 'yes'


def preserve(tags):
    return (tags.get('leisure') or tags.get('natural') or
            tags.get('landuse') in ('forest', 'grass', 'cemetery', 'recreation_ground', 'construction') or
            tags.get('amenity') in ('parking', 'school', 'college', 'university', 'fuel', 'bus_station') or
            tags.get('place') == 'square' or tags.get('highway') == 'pedestrian')


def source(path):
    # Only retain coordinates and site types. No business or personal names.
    factory = osmium.geom.WKBFactory()
    areas, points = [], []
    margin = region.buffer(400)
    sh.prepare(margin)
    sh.prepare(region)
    for e in osmium.FileProcessor(path).with_locations().with_areas():
        if e.is_node():
            if e.tags and e.location.valid() and indoor(e.tags):
                p = Point(*xy(e.location.lon, e.location.lat))
                if region.contains(p):
                    points.append(p)
        elif e.is_area() and (e.tags.get('building') or preserve(e.tags)):
            ring = next(iter(e.outer_rings()), None)
            if ring is None:
                continue
            n = next(iter(ring))
            if not n.location.valid() or not margin.contains(Point(*xy(n.lon, n.lat))):
                continue
            try:
                poly = project(sh.from_wkb(factory.create_multipolygon(e)))
            except (RuntimeError, ValueError):
                continue
            for g in parts(poly if poly.is_valid else sh.make_valid(poly)):
                if g.intersects(region):
                    areas.append((g, dict(e.tags)))
    return areas, points


def rect(x, z, w, l, yaw, *_):
    c, s = math.cos(yaw), math.sin(yaw)
    return Polygon([(x+s*a*l/2+c*b*w/2, z+c*a*l/2-s*b*w/2)
                    for a, b in [(-1,-1), (-1,1), (1,1), (1,-1)]])


def fit(areas, points):
    data = json.loads((dest/'district.json').read_text())
    roads = [LineString([data['nodes'][i], data['nodes'][j]]) for i, j, *_ in data['links']]
    street = STRtree(roads)
    reserved = [r.buffer(e[2]/2+2.96, quad_segs=8) for r, e in zip(roads, data['links'])]
    reserved += [Polygon(g).buffer(1) for g in data['parks']+data['water']]
    for key, (x, z, *_) in data['sites'].items():
        radius = {'coex': 205, 'loading': 175, 'river': 264}.get(key, 27)
        reserved.append(Point(x, z).buffer(radius))
    existing = [rect(*b) for b in data['buildings']]
    base = STRtree(existing)
    reserved += [g.buffer(1.65, join_style='mitre') for g in existing]
    buildings = []
    for g, t in areas:
        if t.get('building') not in (None, 'no'):
            buildings.append((g, t))
        elif preserve(t):
            reserved.append(g.buffer(.8))
    blocks = STRtree(reserved)
    outline = STRtree([g for g, _ in buildings])
    playable = region.buffer(-4)
    rng = random.Random(9238)
    lots, cells = [], defaultdict(list)

    def tiles(q):
        x, z, right, back = q.bounds
        for i in range(math.floor(x/36), math.floor(right/36)+1):
            for j in range(math.floor(z/36), math.floor(back/36)+1):
                yield i, j

    def free(q):
        return (playable.contains(q) and not len(blocks.query(q, predicate='intersects'))
                and all(not q.intersects(o) for k in tiles(q) for o in cells[k]))

    def add(x, z, w, l, yaw, inferred, tags):
        lot = [round(x, 2), round(z, 2), round(w, 2), round(l, 2), round(yaw, 5)]
        q = rect(*lot)
        if not free(q):
            return False
        res = tags.get('building') in ('residential', 'house', 'apartments')
        levels = tags.get('building:levels', '')
        floors = int(levels) if levels.isdigit() else rng.randint(3, 6) if w*l < 190 else rng.randint(5, 10)
        h = round(max(4, min(150, floors*3.28)), 1)
        style = rng.choice([1, 1, 2, 3] if res or h < 21 else [0, 1, 3])
        lots.append([*lot, h, style, int(res), int(inferred)])
        margin = q.buffer(2.1, join_style='mitre')
        for k in tiles(margin):
            cells[k].append(margin)
        return True

    # A large bounding box may have crossed a road or a neighbouring
    # building. Fit a smaller, offset body inside the actual source shape.
    for g, tags in sorted(buildings, key=lambda b: -b[0].area):
        if tags['building'] in ('roof', 'shed', 'carport', 'garage', 'garages', 'construction') or g.area < 72:
            continue
        if any(existing[i].intersection(g).area > .14*g.area for i in base.query(g)):
            continue
        # GEOS may inspect zero-length edges on a repaired parcel. Only
        # accept a valid finite envelope before computing an orientation.
        with np.errstate(invalid='ignore', divide='ignore'):
            box = sh.oriented_envelope(g)
        if not isinstance(box, Polygon) or not box.is_valid or not math.isfinite(box.area) or box.area <= 0:
            continue
        corners = list(box.exterior.coords)
        edges = list(zip(corners, corners[1:]))
        def distance(pair):
            p = LineString(pair).centroid
            return roads[street.nearest(p)].distance(p)
        a, b = min(edges, key=distance)
        x, z = box.centroid.coords[0]
        yaw = math.atan2((a[0]+b[0])/2-x, (a[1]+b[1])/2-z)
        c, s = math.cos(yaw), math.sin(yaw)
        w = math.dist(a, b)
        w, l = min(32, w), min(29, box.area/w)
        for ratio in [.94, .8, .68, .56, .46, .36]:
            if min(w, l)*ratio < 5.6 or w*l*ratio**2 < 57:
                break
            def attempt(i, j):
                u, v = i*(1-ratio)*w*.48, j*(1-ratio)*l*.48
                p, q = x+c*u+s*v, z-s*u+c*v
                shape = rect(p, q, w*ratio, l*ratio, yaw)
                return (g.covers(shape) and add(p, q, w*ratio, l*ratio, yaw, False, tags))
            if any(attempt(i, j) for i, j in [(0,0), (0,-1), (1,0), (-1,0), (0,1),
                                             (1,-1), (-1,-1), (1,1), (-1,1)]):
                break

    print(len(lots), 'recovered building outlines', flush=True)
    # An indoor business point is evidence of an occupied block, not a
    # surveyed perimeter. Do not place inferred sites over mapped buildings.
    for p in sorted(set(points), key=lambda p: (p.x, p.y)):
        if not free(p) or len(outline.query(p, predicate='dwithin', distance=2)):
            continue
        i = street.nearest(p)
        line, width = roads[i], data['links'][i][2]
        if line.distance(p) > 60:
            continue
        a, b = line.coords
        angle = math.atan2(b[0]-a[0], b[1]-a[1])
        side = math.cos(angle)*(p.x-a[0])-math.sin(angle)*(p.y-a[1])
        yaw = angle-math.copysign(math.pi/2, side)
        c, s = math.cos(yaw), math.sin(yaw)
        def shop(w, l, off):
            setback = max(0, width/2+3.25+l/2-abs(side))
            x, z = p.x-s*setback+c*off, p.y-c*setback-s*off
            shape = rect(x, z, w, l, yaw)
            return (shape.covers(p) and not len(outline.query(shape, predicate='intersects'))
                    and add(x, z, w, l, yaw, True, {}))
        for w, l in [(21,18), (17,14), (12,13), (11,9), (8,8)]:
            if any(shop(w, l, r*w) for r in [0, .32, -.32]):
                break
    print(len(lots), 'additional sites', flush=True)
    return lots


if __name__ == '__main__':
    dump('frontages.json', fit(*source(sys.argv[1])))
