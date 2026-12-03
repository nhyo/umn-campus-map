# 混合路线示例 / Hybrid routing example

建筑 A → 短距离地面步行 → 建筑 C 的 Gopher Way 入口 → Gopher Way → 建筑 D → 短距离地面步行 → 建筑 B

Building A → short outdoor walk → Gopher Way entrance of building C → Gopher Way → building D →
short outdoor walk → building B

With the bundled data, A = The Barn (`01-050`) and B = Centennial Hall (`01-068`); neither has the
Gopher Way. The planner picks C = University Avenue Ramp and D = Public Safety Bldg:

```text
Strategy: gopher-way-with-outdoor-connector
outdoor-connector    171 m  local/local-osm          A -> entrance of C
entrance              88 m  local/local-gopher-way
gopher-way …                local/local-gopher-way   C -> McNamara -> Graduate Hotel -> Washington Ave Ramp
elevator …                  local/local-gopher-way
entrance              22 m  local/local-gopher-way   exit at D
outdoor-connector    291 m  local/local-osm          exit of D -> B
```

## Files

| File | What it shows |
| --- | --- |
| `plan-route.mjs` | Node script: load the graph with a host-supplied `fetch`, add an optional remote outdoor provider whose URL and key come from the app's environment, plan, print legs, warnings and directions. |
| `RouteMap.svelte` | Svelte usage: `createFallbackRoutePlanner`, `CampusMap` with `plannedRoute`, `currentPosition`, `activeRouteEdgeIds`, `showRouteInstructions`, and rerouting with `matchPositionToRoute`. |

## Run

From the package folder (Node 22.18+ / 23.6+):

```sh
npm run build
node examples/hybrid-routing/plan-route.mjs                 # The Barn -> Centennial Hall
node examples/hybrid-routing/plan-route.mjs 02-322 01-165   # St. Paul -> Keller: no route without full fallback
```

To try a remote outdoor routing service, set `OUTDOOR_ROUTING_URL` (and `OUTDOOR_ROUTING_KEY` if it
needs one) in your shell and adapt `requestMapper` / `responseMapper` to that service. The key is
read by the example at run time; it is never stored in the package or the repository.

In an app, import from `umn-campus-map/routing` and `umn-campus-map` instead of `../../dist/…`.

The routes are not official and are no safety or accessibility guarantee: most indoor links are
inferred, statuses are mostly unknown and times are estimates (see the route's `warnings`).
