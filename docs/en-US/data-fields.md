---
title: Data field index
description: What the common route data fields mean, their values, where they appear and how the UI should treat them.
sources:
  - src/lib/routing/types.ts
  - src/lib/routing/hybrid-types.ts
  - DATA_SOURCES.md
---

# Data field index

Field names are exactly as in the source. The "In" column: N = `RouteNode` (nodes.geojson), E = `RouteEdge` (edges.geojson), A = `AccessPointProperties` (access-points.geojson), V = `VerticalConnectorProperties` (vertical-connectors.geojson), S = `SegmentAttributes` (segment-attributes.json), T = `RouteStatus` (route-status.json), B = `RoutingBuilding` (buildings.json), R = planning results (`PlannedRoute` / `PlannedRouteLeg` / `BuildingSearchResult`).

These are the names after `parseRouteData`. A few names differ in the files of data format 2.x, such as `onNetwork` for `gopherWay` and edge mode `network` for `gopher-way`; the table is in [migrating from 1.x](data-spec#migrate).

## Identity and position {#identity}

| Field | In | Type / values | Meaning | In the UI |
|---|---|---|---|---|
| `id` | N E A V B | `string` | A stable ID. Nodes: `node:<buildingId>:<floor>:<lat>,<lng>`, `elevator:<OBJECTID>`, `floorNameChange:<OBJECTID>`, `transition:<lat>,<lng>`, `osm:<id>`, `entrance:official:<OBJECTID>`, `entrance:osm:<id>`, `entrance:building:<buildingId>`; edges: `edge:routes:<OBJECTID>/<part>-<piece>`, `edge:<kind>:…`, `edge:osm:<way>/<piece>` | Internal references only; do not show |
| `type` | N A V | Nodes: `entrance` `exit` `junction` `endpoint` `stairs` `elevator` `floor-transition` `wayfinding` `outdoor`; access points: `building-entrance` `building-exit` `gopher-way-entrance` `gopher-way-exit` `route-connection`; vertical connectors: `elevator` `stairs` `floor-name-change` | Record type | Picks the icon |
| `buildingId` | N E A V S T R | `<site>-<building>` (such as `01-165`) or `name:<label>` (such as `name:Graduate Hotel`); may be `null` for access points | The building | Look up the name with `graph.buildings` or `getBuildingInfo()` |
| `floor` | N E A S R | A floor code such as `04`, `0B`, `SB`, `0A`; always `'unknown'` for access points | The building's local floor code (from `SITE_BUILDING_FLOOR`) | Show the code or `floorLabel()`; **never** compare it with the same code in another building |
| `lat` / `lng` | N A V R | WGS84 degrees | Position | Display only; prefer IDs for endpoints |
| `labelPoint` | B | `[lng, lat]` or `null` | Centre of the building's bounding box | **For labels and search ranking only, never a route endpoint** |
| `entranceNodeIds` | B | `string[]` | The building's entrance nodes | Origins and destinations for buildings off the Gopher Way |

## Connections and geometry {#connection}

| Field | In | Type / values | Meaning | In the UI |
|---|---|---|---|---|
| `mode` | E S | Edges: `gopher-way` `hallway` `stairs` `elevator` `outdoor` `outdoor-connection` `entrance-connection` `building-connection` `floor-transition` | Edge kind (graph level) | Results use `PlannedRouteLeg.mode` (display level; see [Route results](route-results#leg-modes)) |
| `lengthMeters` | E S | `number` | Geometric length in metres | Shown in totals |
| `estimatedSeconds` | E V S | `number` (may be missing) | **Estimated** time | Always show as "about … minutes" |
| `bidirectional` | E | `boolean \| 'unknown'` | Two-way or not | All `true` in 0.15.1 (data rule) |
| `direction` | E S | `'both' \| 'forward' \| 'backward' \| 'unknown'` | Walkable direction; an `unknown` edge appears in the adjacency in both directions | `unknown` → warning `direction-unknown` |
| `connectionConfidence` | E A | `'official' \| 'inferred' \| 'unknown'` | How the connection was established | `inferred` → `inferred-connections`; `unknown` → `unknown-connections` |
| `connectionMethod` | E | `string` | How it was derived, such as "route point within 3 m of an official elevator point" | Debugging / details panel |
| `crossFloor` | E | `boolean` | The ends have different floor codes (only allowed with a `transition`) | — |
| `transition` | E | `{ type, viaNodeId, requiresVerticalMovement? }` | The transition node passed | Becomes a `RouteTransition` in results |
| `schematicGeometry` | E | `boolean` | The geometry is just a straight line between two points | Warning `schematic-geometry`; may be drawn dashed |
| `sameBuilding` | E | `boolean` | Added by the "connected inside the building" rule | Warning `same-building-assumption` |
| `synthetic` | N | `boolean` | No mapped entrance; the building's point nearest a path, by data rule | Warning `synthetic-entrance`; say "assumed entrance" |
| `gopherWay` | N B | `boolean` | The entrance's building is on the Gopher Way and linked; the building has Gopher Way nodes | Mark "Gopher Way building" in search results |
| `accessPointId` | N R | `string` | The access-points record of an entrance node | Endpoints can use `{ accessPointId }` |
| `connectedNodeId` | A | `string` | The nearest route node within the threshold (inferred) | Used by `resolveRouteEndpoint` when there is no `graphNodeId` |
| `graphNodeId` | A | `string` | The access point's entrance node in the graph | Preferred over `connectedNodeId` |
| `connectsToGopherWay` | A | `true \| 'unknown'` | `true` only when a route node is within the threshold; **never `false`** | `unknown` ≠ not connected |
| `segmentId` | E S T | `routes:<OBJECTID>` or `differentLevel:<OBJECTID>` | The official segment ID, the same as `GopherWaySegment.id` in `CampusMap` | Selecting a segment on the map |
| `edgeIds` | S R | `string[]` | A segment's edges; the edges a route uses (in order) | Highlight with `activeRouteEdgeIds` |
| `highway` | E | An OSM `highway=*` value (`footway`, `steps` …) | Outdoor edge type | `steps` → warning `outdoor-stairs` |

## Access and status {#access}

| Field | In | Type / values | Meaning | In the UI |
|---|---|---|---|---|
| `accessible` | N E A V S | `true \| false \| 'unknown'` | Accessibility | `unknown` must **not** be shown as accessible → `unknown-accessibility` |
| `requiresCard` | N E A V S T | `true \| false \| 'unknown'` | Whether a U Card / door access is needed | `unknown` must **not** be shown as not needed → `card-access-unknown`; `false` on entrances comes from a data rule |
| `environment` | E S | `'indoor' \| 'outdoor' \| 'mixed' \| 'unknown'` | Indoor / outdoor | Used in costs when preferring indoors |
| `status` | N E V S T | `'open' \| 'closed' \| 'restricted' \| 'unknown'` | Open status | `unknown` must not be shown as open; `open` with a `statusSource` starting with `project rule` → "assumed open" |
| `statusSource` | E S | `string` | Why, when the status does not come from route-status.json | Decides "assumed open"; `route status provider` after `applyRouteStatuses` |
| `temporarilyClosed` / `partiallyClosed` | E S | `boolean` | Temporarily / partly closed | Closed edges are never used (unless `avoidClosedSegments: false`) |
| `accessRestriction` | S | `'none' \| 'card' \| 'hours' \| 'restricted-building' \| 'unknown'` | Door / hours restriction; all `unknown` in 0.15.1 | Must not be read as "unrestricted" |
| `structure` | S | `'tunnel' \| 'skyway' \| 'ramp' \| 'building-corridor' \| 'unknown'` | Structure | Details panel |
| `poweredDoor` | N A | Tri-state | Powered door | Details panel |
| `updatedAt` | S T | ISO 8601 | When the status was updated | Status freshness |

## Provenance {#provenance}

| Field | In | Meaning |
|---|---|---|
| `source` | Every record, `RouteStatus` | Description of the source, such as `UMN ArcGIS GW_ROUTE`, `derived: …`, `placeholder: …`, `project rule: …` |
| `provenance` | — | Not a field name but the interface `Provenance`: `source`, `sourceLayer`, `sourceObjectId`, `sourceUrl`, `sourceUpdatedAt`, `convertedAt`, which every record extends |
| `sourceLayer` | Every record | The source layer, such as `GW_ROUTE`; `derived` for computed records |
| `sourceObjectId` | Every record | The `OBJECTID` in the source layer; a `|`-joined pair for derived connections |
| `sourceUrl` | Every record | The ArcGIS FeatureServer address |
| `sourceUpdatedAt` | Every record | When the source feature (or layer) was last edited |
| `convertedAt` | Every record | When the build script produced the record |
| `officialNote` / `officialNotes` | N V | `OfficialNote`: `{ text, source, sourceObjectId? }`, notes from official information labels (the type is `OfficialNote`, the field is `officialNotes`) |
| `evidence` / `accessibilityEvidence` | E S | `Evidence[]`: the basis and effect of accessibility and other attributes |
| `needsManualReview` | N E A V T | Needs checking by a person |

## Fields in results {#result-fields}

| Field | Type | Meaning |
|---|---|---|
| `providerId` | `PlannedRouteLeg`, `BuildingSearchResult`, `RouteWarning` | The provider that produced it: `local-gopher-way`, `local-osm`, `local`, `local-snapshot` or an ID set by the caller |
| `source` | `PlannedRouteLeg` | `'local' \| 'external'` |
| `matchType`, `score`, `label` | `BuildingSearchResult` | Match type, a 0–1 score, display name |
| `routeStrategy` | `PlannedRoute` | See [Hybrid routing](hybrid-routing#strategies) |
| `summary.gopherWayShare` | `PlannedRouteSummary` | `gopherWayMeters / distanceMeters` |

## By file {#by-file}

| File | Main fields |
|---|---|
| `nodes.geojson` | `id` `type` `buildingId` `floor` `lat` `lng` `name` `accessible` `requiresCard` `status` `transitionKind` `accessPointId` `gopherWay` `synthetic` `needsManualReview` + Provenance |
| `edges.geojson` | `id` `from` `to` `segmentId` `buildingId` `floor` `mode` `lengthMeters` `estimatedSeconds` `bidirectional` `direction` `connectionConfidence` `connectionMethod` `crossFloor` `transition` `accessible` `requiresCard` `environment` `status` `statusSource` `temporarilyClosed` `schematicGeometry` `sameBuilding` + Provenance |
| `access-points.geojson` | `id` `buildingId` `floor` `type` `name` `accessible` `poweredDoor` `interiorBuildingConnection` `requiresCard` `openStatus` `connectsToGopherWay` `connectedNodeId` `connectionConfidence` `connectionDistanceMeters` `graphNodeId` `locationConfidence` + Provenance |
| `vertical-connectors.geojson` | `id` `type` `device` `buildingId` `fromFloor` `toFloor` `floors` `floorsBasis` `nodeIds` `entryNodeIds` `networkAttached` `accessible` `requiresCard` `requiresVerticalMovement` `officialMeaning` `estimatedSeconds` `status` + Provenance |
| `segment-attributes.json` | `segmentId` `mode` `accessible` `accessibilityEvidence` `requiresCard` `accessRestriction` `direction` `environment` `structure` `lengthMeters` `estimatedSeconds` `floor` `buildingId` `buildingName` `status` `edgeIds` `updatedAt` + Provenance |
| `route-status.json` | `targetType` `targetId` `segmentId` `status` `restriction` `reason` `startsAt` `endsAt` `requiresCard` `accessible` `source` `updatedAt` |
| `buildings.json` | `id` `name` `site` `gopherWay` `labelPoint` `entranceNodeIds` + Provenance |
| `outdoor-network.json` | `format` `columns` `highways` `speeds` `nodeDefaults` `edgeDefaults` `edges` (each row: `wayId` `piece` `fromOsmNodeId` `toOsmNodeId` `highwayIndex` `lengthCentimetres` `polyline6`) |
