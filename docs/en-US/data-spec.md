---
title: Data format specification
description: Data format 2.0 read by umn-campus-map: version rules, the files of a data set, shared conventions, required fields of display and routing data, consistency rules, migrating from 1.x, and checking with JSON Schema and validateRouteData.
sources:
  - src/lib/schemas/
  - src/lib/routing/format.ts
  - src/lib/routing/types.ts
  - src/lib/routing/validate.ts
  - src/lib/routing/parse.ts
  - src/lib/gopher-way-index.ts
---

# Data format specification

This page is the contract for the data umn-campus-map reads, currently version **2.0.0**. Data made to this page, for any place and with any tool, can be read by `CampusMap` and the route planner. What each field means and how a UI treats it is in the [data field index](data-fields); where the bundled data comes from is in the [data model](data-model).

The names in the format are neutral: the indoor network is called the network, and the data itself gives the name shown for it (`manifest.network.name`); the bundled UMN data says Gopher Way. The library's API names (such as `gopherWaySources`, `planGopherWayRoute` and the edge mode `'gopher-way'`) stay as they are, and the library converts on reading; see [migrating from 1.x](#migrate).

Words on this page: **must** is a precondition for reading and a validation error when broken; **should** is a strong recommendation, and features suffer without it; **may** is optional.

## Version {#version}

- The format version is a semantic version `major.minor.patch`, given in the routing data's `manifest.version`. The library writes version `DATA_FORMAT_VERSION` (import it from `umn-campus-map/routing`).
- The library reads 1.x and 2.x: 1.x uses the old names (see [migrating from 1.x](#migrate)) and is read without converting. Other major versions are a `format-version` error from `validateRouteData`. A 2.x minor version newer than the library's gives only a warning, and fields the library does not know are ignored.
- Display data has no version field of its own; it follows the `manifest.version` of the same data set.

| Change | Version |
|---|---|
| Remove or rename a field, change a field's meaning or unit, make an optional field required, add a value to an enum, tighten a consistency rule | Major |
| Add an optional field or optional file, relax a rule | Minor |
| Reword the text only, fix a schema that disagrees with this page | Patch |

A new enum value (for example an edge `mode`) is a major change, because an older library does not know how to plan over the new kind of edge.

## Files of a data set {#layout}

A data set has two parts: display data (the map layers) and routing data (route planning). To show the map only, the display data is enough.

| File | Part | Required | Schema |
|---|---|---|---|
| `buildings.geojson` | Display | Required | `display-areas.schema.json` |
| `hallways.geojson` | Display | Required (may have no features) | `display-areas.schema.json` |
| `routes.geojson` | Display | Required | `display-lines.schema.json` |
| `different-level.geojson` | Display | Required (may have no features) | `display-lines.schema.json` |
| `manifest.json` | Routing | Required | `manifest.schema.json` |
| `nodes.geojson` | Routing | Required | `nodes.schema.json` |
| `edges.geojson` | Routing | Required | `edges.schema.json` |
| `access-points.geojson` | Routing | Required (may have no features) | `access-points.schema.json` |
| `vertical-connectors.geojson` | Routing | Required (may have no features) | `vertical-connectors.schema.json` |
| `segment-attributes.json` | Routing | Required | `segment-attributes.schema.json` |
| `route-status.json` | Routing | Required | `route-status.schema.json` |
| `outdoor-network.json` | Routing | Optional (without it, no outdoor legs) | `outdoor-network.schema.json` |
| `buildings.json` | Routing | Optional (without it, no building search for route ends) | `buildings.schema.json` |

- Routing file names are not fixed: `manifest.files` names the file of each part, relative to the folder of `manifest.json`.
- The four display files are passed as separate URLs in `GopherWaySources`, so their names may differ too.

## Shared conventions {#conventions}

- **Encoding**: UTF-8 JSON. GeoJSON follows RFC 7946.
- **Coordinates**: WGS 84 longitude and latitude in degrees. GeoJSON positions are `[longitude, latitude]`; nodes, entrances and vertical connectors keep their position in the Point geometry, with no separate `lat` / `lng`.
- **Units**: lengths in metres (`lengthMeters`, `…Meters`), times in seconds (`…Seconds`), speeds in metres per second. The one exception is the length column of `outdoor-network.json`, in whole centimetres.
- **Times**: ISO 8601 date-times with a time zone, such as `2026-12-03T10:27:10.119Z`.
- **Ids**: non-empty strings, unique within their file; an id that is referred to must exist. The shape of ids (such as `node:…`, `edge:…`) is a convention only; the library does not parse ids, **except segment ids**: a segment id must be `<layer>:<featureId>`, with layer `routes` or `differentLevel`, which ties routing data to display data.
- **Building ids**: the `buildingId` of display data and the `buildingId` in routing data are written the same way, and one building has the same id in every file.
- **Floor codes**: building-local codes, such as `04` or `B1`. They compare only within one building; the same code in two buildings is not the same height. Without a floor, display data uses `unspecified` and entrances use `unknown`.
- **Tri-state fields**: `true`, `false` or `'unknown'`. When a source does not say, the value must be `'unknown'`, never `true`; and `'unknown'` does not mean `false`.
- **Confidence**: `official` is stated by a source; `inferred` follows a written rule (such as a shared vertex or a distance threshold); `unknown` is a placeholder that needs manual review before use.
- **Provenance**: every routing record must have a `source`. With a `sourceLayer` other than `derived`, it must have a `sourceObjectId`.
- **Extra fields**: fields not on this page may be added and are ignored by the library, such as the fields of the source data. To stay clear of future fields, your own fields should start with `x_`.

## Display data {#display}

All four files are GeoJSON `FeatureCollection`s:

| File | Geometry | Purpose |
|---|---|---|
| `buildings.geojson` | Polygon / MultiPolygon | Building outlines, one feature per floor (or part) of a building |
| `hallways.geojson` | Polygon / MultiPolygon | Indoor hallway areas |
| `routes.geojson` | LineString / MultiLineString | Lines of the indoor network |
| `different-level.geojson` | LineString / MultiLineString | Network lines drawn on another floor (dashed on the map) |

The `properties` of each feature:

| Property | Required | Meaning |
|---|---|---|
| `buildingId` | Required | Building id, the same on every feature of a building |
| `floor` | Required | Floor code, unique within the building |
| `featureId` | Required in the line files | Integer or non-empty string, unique within the file. The segment id is `routes:<featureId>` or `differentLevel:<featureId>` |
| `buildingName` | Should | Building name, shown on the map and in details; without it the building id is shown |
| `floorName` | May | Floor name, such as `Ground Floor`; without it the name comes from the code: digits only read `Floor 4`, anything else `Level B1` |
| `floorOrder` | May | Number that orders the floors, lowest first; without it floors sort by code (digits by value, others alphabetically and before the digits) |

- A building's floor list is merged from all its features; `floorName` and `floorOrder` come from the first feature of that floor that gives them.
- With display data alone, line features without `featureId` still show, but a selected segment id falls back to `<layer>:#<index>` and cannot be matched to routing data, so it should still be given.
- The fields of the source data may stay.

```json
{
	"type": "Feature",
	"geometry": {
		"type": "LineString",
		"coordinates": [
			[-93.2351, 44.9762],
			[-93.2347, 44.9765]
		]
	},
	"properties": { "featureId": 12, "buildingId": "hall-a", "floor": "B1", "buildingName": "Example Hall" }
}
```

## Routing data {#routing}

The required fields of each file are below; the [data field index](data-fields) explains them. Every routing record (except in `route-status.json`) also follows the [provenance](#conventions) convention.

| File | Required fields of each record |
|---|---|
| `manifest.json` | `version` `network` `generatedAt` `sourceName` `coverage` `files` `thresholdsMeters` `estimates` `sources` `counts` `needsManualReview`; `network.name` is a non-empty string; `files` must name `nodes` `edges` `accessPoints` `verticalConnectors` `segmentAttributes` `routeStatus` |
| `nodes.geojson` | Point geometry; `id` `type` `source` |
| `edges.geojson` | LineString / MultiLineString geometry; `id` `from` `to` `lengthMeters` `bidirectional` `direction` `mode` `connectionConfidence` `crossFloor` `accessible` `requiresCard` `environment` `status` `temporarilyClosed` `source` |
| `access-points.geojson` | Point geometry; `id` `buildingId` (may be `null`) `floor` `type` `source` |
| `vertical-connectors.geojson` | Point geometry; `id` `type` `buildingId` (may be `null`) `floors` `nodeIds` `entryNodeIds` `networkAttached` `accessible` `status` `source` |
| `segment-attributes.json` | Array; `segmentId` `mode` `accessible` `accessibilityEvidence` `requiresCard` `accessRestriction` `direction` `environment` `structure` `lengthMeters` `temporarilyClosed` `status` `edgeIds` `source` |
| `route-status.json` | Array; `targetType` `targetId` `status` `source` `updatedAt` |
| `buildings.json` | Array; `id` `name` `site` (may be `null`) `onNetwork` `labelPoint` (`[longitude, latitude]` or `null`) `entranceNodeIds` `source` |
| `outdoor-network.json` | `format` (always `umn-campus-map/outdoor-network@1`) `columns` `highways` `speeds` `nodeDefaults` `edgeDefaults` `edges` |

- `manifest.network.name` is the name of the network, used in route instructions and messages (such as "Follow the Gopher Way through …").
- `manifest.snapshotCheck` may be left out: it records whether the display data matches its source, and only the bundled data's build script writes it.
- Network edges have `mode` `network`; nodes and buildings on the network have `onNetwork: true`; an entrance's `connectsToNetwork` and `networkLevel` say whether it joins the network and on which floor.

`outdoor-network.json` is compact: each row of `edges` holds `wayId`, `piece`, the start OSM node, the end OSM node, an index into `highways`, the length in centimetres and an encoded polyline (precision 6, latitude first). `parseRouteData` expands it into ordinary nodes and edges, with node ids `osm:<node>` and edge ids `edge:osm:<way>/<piece>`.

## Consistency rules {#rules}

These rules span records and files, which JSON Schema cannot check; `validateRouteData` checks them. Breaking one is an error unless marked as a warning.

- **Ids and references**: node ids and edge ids are unique; an edge's `from` and `to` are existing nodes; nodes named by vertical connectors, entrances, nodes and buildings exist.
- **Segments**: an edge's `segmentId` has a record in `segment-attributes.json`, every segment has at least one edge, and every edge in `edgeIds` exists. With display data (`knownSegmentIds`), both sides must hold the same segments.
- **Floors**: `crossFloor` equals whether the two end nodes are on different floors. Network edges (`network`, `hallway`) must have both ends in the edge's own building and floor. A floor change goes only through an elevator, stairs or floor-transition node, with a `transition` record whose `viaNodeId` is an end of the edge. A placeholder transition (`type: 'unknown'`) must not be `official`.
- **Accessibility**: stairs are never accessible; segments and vertical connectors marked accessible (`true`) need evidence; a segment next to a non-accessible connection must be `false`.
- **Status**: every segment has one status record in `route-status.json`, matching the segment attributes and its edges; `open` must name its source (`statusSource` on edges); entrances and vertical connectors without a status record must not be `open`.
- **Provenance and times**: see [shared conventions](#conventions).
- **Coordinates**: every coordinate lies in the data's box (the `bounds` option of `validateRouteData`, by default the UMN Twin Cities campuses); an edge has at least two points; lengths are finite and not negative.
- **No duplicates**: two edges must not join the same pair of nodes in the same way; an edge must not start and end at one node.
- **Outdoor**: outdoor edges (`outdoor`) join only outdoor nodes and have no building or floor; outdoor steps are not accessible; buildings join the outdoor network only through entrance nodes and `outdoor-connection` edges; a schematic entrance link is at most 40 m long, an assumed entrance's at most 200 m (options `maxSchematicLinkMeters` and `maxSyntheticLinkMeters`).
- **Buildings**: `entranceNodeIds` are entrance nodes of that building; a building with neither network nodes nor entrances must not be in `buildings.json`.
- **Warnings**: isolated nodes, placeholder nodes needing manual review, edges with `connectionConfidence: 'unknown'`, a minor version newer than the library's, and a `snapshotCheck` that records display data differing from its source.

## Migrating from 1.x {#migrate}

2.0 changes names only, not meaning or structure. The library still reads 1.x data as it is. To upgrade data to 2.0:

1. Rename in the routing data as in the table below, or convert with `convertRouteDataFiles(raw, 'write')` (`raw` being the 1.x files, which use the library's in-memory names).
2. Set `manifest.version` to `2.0.0` and add `manifest.network`, such as `{ "name": "Gopher Way" }`.
3. Add `buildingId` and `floor` to every display feature, and `featureId` to line features. The 1.x `SITE_BUILDING_FLOOR`, `BLDG_NAME_LABEL` and `OBJECTID` may stay; without the new properties the library still reads them.

| Where | 1.x (the library's in-memory names) | 2.0 |
|---|---|---|
| `mode` of edges and segment attributes | `gopher-way` | `network` |
| Nodes and `buildings.json` | `gopherWay` | `onNetwork` |
| Entrance `type` | `gopher-way-entrance`, `gopher-way-exit` | `network-entrance`, `network-exit` |
| Entrances | `connectsToGopherWay`, `gopherWayLevel` | `connectsToNetwork`, `networkLevel` |
| `manifest.counts` | `gopherWayBuildings`, `gopherWayBuildingsWithEntrance`, `gopher-way` in `edgesByMode` | `networkBuildings`, `networkBuildingsWithEntrance`, `network` |
| Display data | `SITE_BUILDING_FLOOR` (`01-165-04`) | `buildingId` (`01-165`) and `floor` (`04`) |
| Display data | `BLDG_NAME_LABEL` | `buildingName` |
| Display lines | `OBJECTID` | `featureId` |

- `parseRouteData` turns 2.x names back into the library's in-memory names, so APIs such as `RouteNode.gopherWay` and the `'gopher-way'` value of `PlannedLegMode` do not change.
- The text on the map follows the `networkName` prop of `CampusMap` (default `'Gopher Way'`); see the [map component](campus-map#look).

## How to check {#validate}

In two steps: JSON Schema checks the structure of each file, then `validateRouteData` checks the consistency rules.

1. **JSON Schema** (draft 2020-12) ships with the package at `umn-campus-map/schemas/<name>.schema.json`; shared definitions are in `defs.schema.json`, and every `$id` starts with `…/schemas/2/`. The schemas describe 2.x data only. Any validator that supports 2020-12 works, for example Ajv (`ajv/dist/2020.js`). Positions may carry a third value (altitude), so Ajv's strict mode needs `strictTuples` turned off.
2. **Consistency rules**: read the files as JSON, pass them to `parseRouteData`, then to `validateRouteData`. Data that is not UMN's needs its own `bounds`; with display data too, pass `knownSegmentIds` to check that both sides hold the same segments.

```ts
import {
	DATA_FORMAT_VERSION,
	networkNameOf,
	parseRouteData,
	validateRouteData,
	type RawRouteData
} from 'umn-campus-map/routing';

// The files of your data set, each read as JSON (see manifest.files).
declare const raw: RawRouteData;
// Ids of the line features in your display data: routes:<featureId>, differentLevel:<featureId>.
declare const segmentIds: string[];

const data = parseRouteData(raw);
const report = validateRouteData(data, {
	bounds: { south: 40.09, west: -88.25, north: 40.12, east: -88.2 },
	knownSegmentIds: segmentIds,
	maxSchematicLinkMeters: 60
});

console.log(DATA_FORMAT_VERSION, networkNameOf(data), report.ok, report.errors.slice(0, 5));
```

- The bundled data is checked with these schemas and with `validateRouteData` in every test run (`tests/schemas.test.mjs`, `tests/format.test.mjs`, `npm run data:routing:validate`).
- The schemas check structure only: that fields exist and have the right types and values. Whether the data plans sensible routes still takes `validateRouteData` and trying it out.
