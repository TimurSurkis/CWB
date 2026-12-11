#!/usr/bin/env python3
"""Export the GUGiK WFS boundary and address points for TERYT 2661011."""
import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

TERYT = "2661011"
BOUNDARY = "https://mapy.geoportal.gov.pl/wss/service/PZGIK/PRG/WFS/AdministrativeBoundaries"
ADDRESSES = "https://mapy.geoportal.gov.pl/wss/ext/wfs/KrajowaIntegracjaNumeracjiAdresowej"
NS = {
    "wfs": "http://www.opengis.net/wfs/2.0",
    "gml": "http://www.opengis.net/gml/3.2",
    "ms": "http://mapserver.gis.umn.edu/mapserver",
    "address": ADDRESSES,
}


def fetch(endpoint, layer, field, **options):
    match = (
        '<fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0">'
        f"<fes:PropertyIsEqualTo><fes:ValueReference>{field}</fes:ValueReference>"
        f"<fes:Literal>{TERYT}</fes:Literal></fes:PropertyIsEqualTo></fes:Filter>"
    )
    params = dict(service="WFS", version="2.0.0", request="GetFeature", typeNames=layer, filter=match, **options)
    with urlopen(f"{endpoint}?{urlencode(params)}", timeout=90) as response:
        root = ET.parse(response).getroot()
    if root.tag != f"{{{NS['wfs']}}}FeatureCollection":
        raise ValueError(f"WFS returned {root.tag} for {layer}")
    return root


def pairs(position, srs):
    if srs != "urn:ogc:def:crs:EPSG::2180":
        raise ValueError(f"Unexpected CRS: {srs}")
    numbers = list(map(float, position.split()))
    if len(numbers) % 2:
        raise ValueError("Invalid 2D coordinates")
    # WFS GML declares EPSG:2180 axis order north/east; PostGIS takes x/y (east/north).
    return [[east, north] for north, east in zip(numbers[::2], numbers[1::2])]


def export():
    boundary = fetch(BOUNDARY, "ms:A03_Granice_gmin", "JPT_KOD_JE")
    regions = boundary.findall("wfs:member/ms:A03_Granice_gmin", NS)
    if len(regions) != 1 or regions[0].findtext("ms:JPT_KOD_JE", namespaces=NS) != TERYT:
        raise ValueError("Expected one boundary for Kielce")
    region = regions[0]
    geometry = region.find("ms:msGeometry", NS)
    polygons = []
    for polygon in geometry.findall(".//gml:Polygon", NS):
        srs = polygon.get("srsName") or geometry[0].get("srsName")
        outer = polygon.findtext("gml:exterior/gml:LinearRing/gml:posList", namespaces=NS)
        holes = polygon.findall("gml:interior/gml:LinearRing/gml:posList", NS)
        polygons.append([pairs(outer, srs), *[pairs(hole.text, srs) for hole in holes]])
    if not polygons:
        raise ValueError("No polygon in city boundary")

    addresses = {}
    offset = 0
    expected = None
    downloaded_at = None
    while expected is None or offset < expected:
        page = fetch(ADDRESSES, "adresyUlice:A07_Punkty_adresowe", "ID_GMINY",
                     count=4000, startIndex=offset, sortBy="ID_IIP A")
        if expected is None:
            expected = int(page.attrib["numberMatched"])
            downloaded_at = page.attrib["timeStamp"]
        rows = page.findall("wfs:member/address:A07_Punkty_adresowe", NS)
        if not rows or int(page.attrib["numberMatched"]) != expected:
            raise ValueError("Address source changed during paging; retry the export")
        for row in rows:
            def value(field):
                return row.findtext(f"address:{field}", default="", namespaces=NS).strip()

            if value("ID_GMINY") != TERYT:
                raise ValueError("Address filter returned another municipality")
            street, house, source_id = value("NAZWA_ULICY"), value("NUMER_PORZADKOWY"), value("ID_IIP")
            if not street or not house:
                continue
            point = row.find("address:GEOMETRIA/gml:Point", NS)
            if point is None or not source_id:
                raise ValueError("Address missing geometry or identifier")
            [location] = pairs(point.findtext("gml:pos", namespaces=NS), point.get("srsName"))
            if source_id in addresses:
                raise ValueError(f"Address paging returned a duplicate identifier: {source_id}")
            addresses[source_id] = dict(id=source_id, street=street, house=house,
                                        postal=value("KOD_POCZTOWY") or None, x=location[0], y=location[1])
        offset += len(rows)
        print(f"Read {offset}/{expected} PRG address points", file=sys.stderr)
    if offset != expected or not addresses:
        raise ValueError("Incomplete address export")
    return {
        "teryt": TERYT,
        "datasets": {
            "boundary": {"source": BOUNDARY, "version": region.findtext("ms:WERSJA_OD", namespaces=NS),
                         "retrievedAt": boundary.attrib["timeStamp"]},
            "addresses": {"source": ADDRESSES, "retrievedAt": downloaded_at, "matched": expected},
        },
        "boundary": {"type": "MultiPolygon", "coordinates": polygons},
        "addresses": list(addresses.values()),
    }


if __name__ == "__main__":
    destination = Path(sys.argv[1] if len(sys.argv) > 1 else ".prg-kielce.json")
    data = export()
    destination.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    print(f"Saved Kielce PRG export to {destination}")
