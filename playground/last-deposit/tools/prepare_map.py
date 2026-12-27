"""Bake the Seoul overview and the local street graph. See MAP.md for data rights."""
import collections, json, math, random, sys, re
from pathlib import Path

import networkx as nx
import numpy as np
import osmium
import shapely as sh
from shapely import LineString, Point, Polygon, box
from shapely.ops import linemerge
import mapbox_earcut as earcut

dest = Path(__file__).resolve().parents[1]
rng = random.Random(1511)
def xy(lon,lat):
    return (lon-127.045)*88420,(37.504-lat)*110990

bounds = (-2260,-1760,2600,1570)
region = box(*bounds)
city = box(-33500,-27500,22000,17000)
arteries = ['motorway','trunk','primary','secondary']
streets = arteries+['tertiary','residential','unclassified','living_street','service','road']
def parts(g,what='Polygon'):
    if g.is_empty: return
    if g.geom_type == what: yield g
    elif hasattr(g,'geoms'):
        for p in g.geoms: yield from parts(p,what)

def dump(file,data):
    (dest/file).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
def flat(path):
    return [round(a) for pt in path for a in pt]
def project(g):
    return sh.transform(g,lambda a,b:xy(a,b),interleaved=False)
def extract(path):
    factory=osmium.geom.WKBFactory()
    major=[]; local=[]; buildings=[]; boundary=[]; green=[]; wet=[]
    for e in osmium.FileProcessor(path).with_locations().with_areas():
        if e.is_node() or e.is_relation(): continue
        tags=e.tags
        if e.is_way():
            h=tags.get('highway','')
            if not h: continue
            kind=h.removesuffix('_link')
            if kind not in streets or len(e.nodes)<2:continue
            first=e.nodes[0]
            if not first.location.valid():continue
            x,z=xy(first.lon,first.lat)
            if kind not in arteries and (abs(x)>3900 or abs(z)>3300):continue
            pts=[xy(n.lon,n.lat) for n in e.nodes if n.location.valid()]
            if len(pts)<2:continue
            line=LineString(pts)
            if kind in arteries: major.append(line)
            if (not line.intersects(region) or tags.get('access') in ('private','no') or
              tags.get('motor_vehicle')=='no' or tags.get('tunnel') in ('yes','building_passage') or
              tags.get('service') in ('parking_aisle','driveway','emergency_access')):continue
            oneway=tags.get('oneway') in ('-1','yes','1','true') or kind=='motorway' or tags.get('junction')=='roundabout'
            lanes=tags.get('lanes','')
            nominal=[12,13,13,10,9,7.1,7,6.5,6,6][streets.index(kind)]
            width=max(5.8,min(29,int(lanes)*3.22+.9)) if lanes.isdigit() and 0<int(lanes)<12 else nominal
            if not oneway and kind in arteries and not lanes: width=min(24,width*1.6)
            if tags.get('oneway')=='-1':line=sh.reverse(line)
            for road in parts(line.intersection(region),'LineString'):
                local.append((road,round(width,1),kind,tags.get('name',''),int(oneway)))
        elif e.is_area():
            key=None
            if not e.from_way() and e.orig_id()==2297418: key=boundary
            elif tags.get('building') and tags.get('building')!='no':
                ring=next(iter(e.outer_rings()),None)
                if ring is None:continue
                n=next(iter(ring))
                if not n.location.valid() or not region.contains(Point(*xy(n.lon,n.lat))):continue
                key=buildings
            elif tags.get('natural')=='water' or tags.get('waterway')=='riverbank':key=wet
            elif tags.get('leisure') in ('park','garden','nature_reserve') or tags.get('landuse') in ('forest','grass','cemetery','recreation_ground') or tags.get('natural') in ('wood','grassland'):key=green
            if key is None: continue
            try: poly=project(sh.from_wkb(factory.create_multipolygon(e)))
            except (RuntimeError,ValueError):continue
            for g in parts(poly if poly.is_valid else sh.make_valid(poly)):
                if key is buildings:
                    if g.area>45: buildings.append((g,tags.get('building'),tags.get('height',''),tags.get('building:levels','')))
                elif key is boundary or g.area>240:key.append(g)
    print('Source roads, streets, buildings, boundary, parks, water:',*[len(a) for a in (major,local,buildings,boundary,green,wet)],flush=True)
    return major,local,buildings,boundary,green,wet

def overview(major,boundary,green,wet):
    assert boundary, "Extract doesn't contain the Seoul municipal relation"
    city=sh.union_all(boundary).simplify(18)
    print('Seoul',city.bounds,city.area/1e6,flush=True)
    sh.prepare(city)
    def land(geoms,area):
        return [flat(part.exterior.coords) for g in geoms if g.area>area and city.intersects(g)
                for part in parts(g.intersection(city).simplify(30)) if part.area>area]
    lines=[flat(l.coords) for m in major if city.intersects(m) for l in parts(m.intersection(city).simplify(14),'LineString') if l.length>15]
    dump('seoul.json',dict(roads=lines,water=land(wet,13000),parks=land(green,42000),border=[flat(p.exterior.coords) for p in parts(city)]))

def graph(local):
    # Keep shared OSM nodes, intersections and bends. Bridges retain their original connectivity.
    freq=collections.Counter(q for line,*_ in local for q in line.coords)
    G=nx.Graph()
    for line,*attrs in local:
        pts=list(line.coords); start=0
        for k,pt in enumerate(pts[1:],1):
            if k<len(pts)-1 and freq[pt]==1: continue
            sub=LineString(pts[start:k+1]).simplify(.58)
            start=k
            seq=[tuple(round(v,1) for v in q) for q in sub.coords]
            for a,b in zip(seq,seq[1:]):
                if a!=b:G.add_edge(a,b,road=(a,b,*attrs))
    G=G.subgraph(max(nx.connected_components(G),key=len)).copy()
    nodes=list(G.nodes)
    edges=[e['road'] for _,_,e in G.edges(data=True)]
    print('Network',len(nodes),len(edges),round(sum(math.dist(a,b) for a,b,*_ in edges)/1000,1),'km',collections.Counter(r[3] for r in edges),flush=True)
    return nodes,edges
def rivers(path):
    # BBBike clips a short outer way of the Han well beyond Seoul's border.
    # Rejoin the shoreline there, then clip the result to the municipal boundary.
    members=collections.defaultdict(set)
    class Relations(osmium.SimpleHandler):
        def relation(self,r):
            if r.id in (152336,9035438):
                for m in r.members:
                    if m.role=='outer':members[r.id].add(m.ref)
    Relations().apply_file(path)
    ways=set.union(*members.values())
    lines={}
    class Outlines(osmium.SimpleHandler):
        def way(self,w):
            if w.id in ways:lines[w.id]=LineString([xy(n.lon,n.lat) for n in w.nodes])
    Outlines().apply_file(path,locations=True)
    for ids in members.values():
        ring=sh.line_merge(sh.MultiLineString([lines[i] for i in sorted(ids) if i in lines]))
        for path in parts(ring,'LineString'):
            if path.is_closed or max(path.coords[0][0],path.coords[-1][0]) < -25000:
                yield sh.make_valid(Polygon(path.coords))

def triangles(poly):
    result=[]
    for g in parts(poly):
        rings=[np.round(np.array(r.coords)[:-1],2) for r in [g.exterior,*g.interiors]]
        coords=np.concatenate(rings)
        inds=earcut.triangulate_float64(coords,np.cumsum([len(r) for r in rings],dtype='uint32'))
        result.append([coords.reshape(-1).tolist(),inds.tolist()])
    return result

def landcover(geoms):
    return sh.union_all([g.intersection(region) for g in geoms if g.intersects(region)]).simplify(1.4)

def geo(g):
    return [[[round(x,1),round(z,1)] for x,z in p.exterior.coords] for p in parts(g) if p.area>45]

# Story addresses are fictional. Locations along the real corridors are selected for clear approaches.
sites={
 'garage':(127.03215,37.49775), 'home':(127.02741,37.50155), 'shop':(127.02808,37.50064),
 'station':(127.02739,37.49869),'karaoke':(127.0268,37.50392),'cafe':(127.03499,37.49766),
 'bank':(127.03104,37.49918),'tower':(127.03794,37.50137),'parking':(127.04684,37.50624),
 'clinic':(127.03978,37.49777),'park':(127.0492,37.50696),'print':(127.04562,37.50183),
 'club':(127.05146,37.51225),'hotel':(127.05501,37.50812),'coex':(127.0607,37.50928),
 'loading':(127.06212,37.51244),'news':(127.05367,37.50199),'vault':(127.06228,37.50724),
 'river':(127.0659,37.5136)
}
def bake(nodes,edges,buildings,green,wet):
    idx={a:i for i,a in enumerate(nodes)}
    names=sorted(set(e[4] for e in edges))
    links=[[idx[a],idx[b],w,streets.index(h),names.index(n),one] for a,b,w,h,n,one in edges]
    lines=[LineString(e[:2]) for e in edges]
    streetIndex=sh.STRtree(lines)
    parkland=landcover(green)
    streams=landcover(wet)
    def verge(m):
        return sh.union_all([l.buffer(e[2]*.5+m,quad_segs=3) for l,e in zip(lines,edges)]).simplify(.19)
    road=verge(0)
    sidewalks=verge(2.65).difference(road).simplify(.23)
    water=streams.difference(road)
    parks=parkland.difference(road)
    keepout=verge(1.95)
    sh.prepare(keepout);sh.prepare(streams)
    print('Baking pavements and building footprints',flush=True)
    def facing(x,z,yaw,fwd,side=0):
        return x+math.sin(yaw)*fwd+math.cos(yaw)*side,z+math.cos(yaw)*fwd-math.sin(yaw)*side
    def rect(x,z,w,l,yaw):
        return Polygon([facing(x,z,yaw,a*l/2,b*w/2) for a,b in [(-1,-1),(-1,1),(1,1),(1,-1)]])
    def front(x,z,yaw,w,l):
        return facing(x,z,yaw,l/2+1.85)
    def on_street(pt,i):
        line=lines[i]; a,b,width,*_=edges[i]
        d=min(max(4,line.project(pt)),max(2,line.length-4))
        c=line.interpolate(d)
        yaw=math.atan2(b[0]-a[0],b[1]-a[1])
        side=1 if math.cos(yaw)*(pt.x-c.x)-math.sin(yaw)*(pt.y-c.y)>0 else -1
        return c.x,c.y,yaw,side
    specials={}; reserved=[]
    for key in ['station','parking','park','coex','loading','river']:
        pt=Point(*xy(*sites[key]))
        options=[]
        for i in streetIndex.query(pt.buffer(165)):
            line=lines[i];a,b,width,h,n,one=edges[i]
            if line.length<14 or h=='trunk':continue
            x,z,yaw,near=on_street(pt,i)
            for side in [-1,1]:
                if one and side>0: continue
                angle=yaw-side*math.pi/2
                p=facing(x,z,angle,-width/2-1.65)
                back=facing(*p,angle,-12)
                area=rect(*back,32,22,angle)
                score=math.dist(p,pt.coords[0])
                if key=='station':score+=(n!='강남대로')*150+max(0,-1575-p[0])*2
                if key=='park':score+=parkland.distance(Point(*back))*3
                if key=='river':score+=streams.distance(Point(*p))*1.8
                if key=='coex':score+=road.intersection(area).area
                if key=='loading':score+=(h!='service')*35
                if streams.contains(Point(*p)) or road.contains(Point(*p)):continue
                options.append((score,p,angle,int(i),area))
        _,p,angle,i,area=min(options,key=lambda r:r[0])
        specials[key]=[round(p[0],2),round(p[1],2),round(angle,5),i]
        reserved.append(area if key=='coex' else rect(*facing(*p,angle,-4.5),18,10,angle) if key in ['loading','parking'] else Point(*p).buffer(13 if key=='station' else 6))
    free=sh.union_all(reserved);sh.prepare(free)
    lots=[]; shapes=[]; slots=collections.defaultdict(list)
    def cells(g):
        a,b,c,d=g.bounds
        for i in range(math.floor(a/50),math.floor(c/50)+1):
            for j in range(math.floor(b/50),math.floor(d/50)+1):yield i,j
    for g,kind,height,levels in sorted(buildings,key=lambda b:-b[0].area):
        if kind in ('roof','shed','carport','garage') or g.area<50:continue
        q=sh.oriented_envelope(g); corners=list(q.exterior.coords)
        x,z=q.centroid.coords[0]
        edge=min(((sh.distance(Point((a[0]+b[0])/2,(a[1]+b[1])/2),lines[streetIndex.nearest(Point((a[0]+b[0])/2,(a[1]+b[1])/2))]),k) for k,(a,b) in enumerate(zip(corners,corners[1:]))))[1]
        a,b=corners[edge],corners[edge+1]
        yaw=math.atan2((a[0]+b[0])/2-x,(a[1]+b[1])/2-z)
        factor=min(.993,math.sqrt(g.area/q.area)*1.06)
        w=min(115,math.dist(a,b)*factor);l=min(102,q.area/math.dist(a,b)*factor)
        for ratio in [1,.92,.82,.72,.60,.47]:
            if min(w,l)*ratio<4.6:break
            area=rect(x,z,w*ratio,l*ratio,yaw)
            if free.intersects(area) or keepout.intersects(area) or streams.intersects(area):continue
            if any(area.intersects(shapes[k]) for cell in cells(area) for k in slots[cell]):continue
            for cell in cells(area): slots[cell].append(len(lots))
            shapes.append(area)
            res=kind in ('apartments','residential','house') or (kind=='yes' and w*l<300 and rng.random()<.38)
            h=float(re.match(r'[0-9.]+',height)[0]) if re.match(r'^\d+(\.\d+)?( m|m)?$',height) else int(levels)*3.25 if levels.isdigit() else 0
            if h<6:h=(rng.randint(3,7) if w*l<375 else rng.randint(6,13) if w*l<800 else rng.randint(10,25))*3.25
            style=rng.choice([1,1,2,2,3] if res or h<18 else [0,0,1,3])
            lots.append([round(x,2),round(z,2),round(w*ratio,2),round(l*ratio,2),round(yaw,5),round(min(h,222),1),style,int(res)])
            break
    tree=sh.STRtree(shapes)
    # Select a physically unobstructed facade for each interactive interior.
    used=set()
    for key,pos in sites.items():
        if key in specials:continue
        target=Point(*xy(*pos)); candidates=[]
        for k in tree.query(target.buffer(185)):
            if k in used:continue
            x,z,w,l,ang,h,style,res=lots[k]
            if min(w,l)<7:continue
            for n in range(4):
                yaw=ang+n*math.pi/2; width,depth=(w,l) if n%2==0 else (l,w)
                if width<11:continue
                p=front(x,z,yaw,width,depth); door=Point(*p)
                if road.contains(door):continue
                i=streetIndex.nearest(door);line=lines[i]
                if line.length<17:continue
                cx,cz,head,side=on_street(door,i)
                roadWidth,roadKind,name,one=edges[i][2:]
                along=math.cos(yaw)*(cz-p[1])+math.sin(yaw)*(cx-p[0])
                if along<1 or along/math.dist((cx,cz),p)<.91 or along>roadWidth/2+7 or one and side>0: continue
                approach=LineString([p,(cx,cz)]).buffer(1.15)
                if len(tree.query(approach,predicate='intersects'))>0:continue
                score=door.distance(target)+abs(width-20)*.3+max(0,along-roadWidth/2)*2
                if key=='garage':
                    score+=max(0,90-line.length)*1.35+abs(roadWidth-10)*4
                    score+=max(0,25-min(math.dist(a,(cx,cz)) for a in edges[i][:2]))*2
                    score+=abs(math.cos(head))*35
                candidates.append((score,int(k),[x,z,width,depth,round(yaw,5),h,style,res],p,int(i)))
        score,k,lot,p,i=min(candidates,key=lambda a:a[0])
        used.add(k)
        if key in ('home','shop','garage'):lot[5]=rng.choice([11,14.5,18])
        if key in ('tower','hotel','news'):lot[5]={'tower':128,'hotel':96,'news':83}[key];lot[6]=0
        lot[7]=int(key=='home')
        lots[k]=lot
        specials[key]=[round(p[0],2),round(p[1],2),lot[4],i,k]
    print('Fitted',len(lots),'buildings',flush=True)
    for key,(x,z,yaw,i,*_) in specials.items(): print(key,x,z,edges[i][4],edges[i][2],round(math.dist(xy(*sites[key]),(x,z))))
    dump('district.json',dict(bounds=bounds,nodes=nodes,kinds=streets,names=names,links=links,buildings=lots,sites=specials,parks=geo(parks),water=geo(water)))
    dump('terrain.json',dict(sidewalks=triangles(sidewalks),parks=triangles(parks),water=triangles(water)))

if __name__=='__main__':
    major,local,buildings,boundary,green,wet=extract(sys.argv[1])
    wet.extend(rivers(sys.argv[1]))
    overview(major,boundary,green,wet)
    nodes,edges=graph(local)
    bake(nodes,edges,buildings,green,wet)
