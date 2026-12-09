---
title: 数据格式规范
description: umn-campus-map 读取的数据格式 2.0：版本规则、文件组成、通用约定、显示数据和路线数据的必需字段、一致性规则、从 1.x 迁移，以及用 JSON Schema 和 validateRouteData 校验。
sources:
  - src/lib/schemas/
  - src/lib/routing/format.ts
  - src/lib/routing/types.ts
  - src/lib/routing/validate.ts
  - src/lib/routing/parse.ts
  - src/lib/gopher-way-index.ts
---

# 数据格式规范

本页是 umn-campus-map 读取的数据的约定，当前版本 **2.0.0**。按本页生成的数据，不论来自哪个地点、用什么工具生成，都能被 `CampusMap` 和路线规划读取。各字段的含义和界面处理见[数据字段索引](data-fields)，自带数据的来源见[数据模型](data-model)。

格式里的名称都是中性的：室内通道网络统称 network，它在界面上叫什么由数据自己写明（`manifest.network.name`），自带的 UMN 数据写的是 Gopher Way。地图库的 API 名称（例如 `gopherWaySources`、`planGopherWayRoute`、边的模式 `'gopher-way'`）保持不变，读取时由库换算，见[从 1.x 迁移](#migrate)。

本页用词：**必须**是读取的前提，不满足时校验报错；**应该**是强烈建议，不满足时功能会打折扣；**可以**是可选。

## 版本 {#version}

- 格式版本是语义化版本号 `主.次.修订`，写在路线数据的 `manifest.version`。地图库写出的版本是 `DATA_FORMAT_VERSION`（从 `umn-campus-map/routing` 导入）。
- 库读取 1.x 和 2.x：1.x 用旧名称（见[从 1.x 迁移](#migrate)），读取时不需要转换。其他主版本由 `validateRouteData` 报 `format-version` 错误。2.x 的次版本比库新时只给警告，库不认识的字段会被忽略。
- 显示数据没有自己的版本字段，跟随同一数据集的 `manifest.version`。

| 改动 | 版本 |
|---|---|
| 删除或改名字段、改变字段含义或单位、把可选字段改为必需、给枚举增加新值、收紧一致性规则 | 主版本 |
| 增加可选字段或可选文件、放宽规则 | 次版本 |
| 只改说明文字、修正 Schema 中与本页不一致的错误 | 修订版本 |

枚举（例如边的 `mode`）增加新值算主版本，因为旧版本的库不知道怎么规划新类型的边。

## 数据集组成 {#layout}

一个数据集分两部分：显示数据（地图图层）和路线数据（路线规划）。只想显示地图时，只需要显示数据。

| 文件 | 部分 | 是否必需 | Schema |
|---|---|---|---|
| `buildings.geojson` | 显示 | 必需 | `display-areas.schema.json` |
| `hallways.geojson` | 显示 | 必需（可以没有要素） | `display-areas.schema.json` |
| `routes.geojson` | 显示 | 必需 | `display-lines.schema.json` |
| `different-level.geojson` | 显示 | 必需（可以没有要素） | `display-lines.schema.json` |
| `manifest.json` | 路线 | 必需 | `manifest.schema.json` |
| `nodes.geojson` | 路线 | 必需 | `nodes.schema.json` |
| `edges.geojson` | 路线 | 必需 | `edges.schema.json` |
| `access-points.geojson` | 路线 | 必需（可以没有要素） | `access-points.schema.json` |
| `vertical-connectors.geojson` | 路线 | 必需（可以没有要素） | `vertical-connectors.schema.json` |
| `segment-attributes.json` | 路线 | 必需 | `segment-attributes.schema.json` |
| `route-status.json` | 路线 | 必需 | `route-status.schema.json` |
| `outdoor-network.json` | 路线 | 可选（没有时不规划室外路段） | `outdoor-network.schema.json` |
| `buildings.json` | 路线 | 可选（没有时不能按建筑搜索起终点） | `buildings.schema.json` |

- 路线数据的文件名不是固定的：`manifest.files` 写明每一部分的文件名，相对于 `manifest.json` 所在目录。
- 显示数据的四个文件通过 `GopherWaySources` 分别传入 URL，文件名也可以不同。

## 通用约定 {#conventions}

- **编码**：UTF-8 的 JSON。GeoJSON 遵循 RFC 7946。
- **坐标**：WGS 84 经纬度（度）。GeoJSON 坐标顺序是 `[经度, 纬度]`；节点、入口和垂直连接的位置写在 Point 几何里，不另存 `lat` / `lng`。
- **单位**：长度是米（`lengthMeters`、`…Meters`），时间是秒（`…Seconds`），速度是米每秒。唯一例外是 `outdoor-network.json` 的长度列，用整数厘米。
- **时间**：带时区的 ISO 8601 日期时间，例如 `2026-12-03T10:27:10.119Z`。
- **ID**：非空字符串，在各自的文件里唯一；被引用的 ID 必须存在。ID 的写法（例如 `node:…`、`edge:…`）只是约定，库不解析 ID 的内容，**线段 ID 除外**：线段 ID 必须是 `<图层>:<featureId>`，图层是 `routes` 或 `differentLevel`，用来把路线数据和显示数据对应起来。
- **建筑 ID**：显示数据的 `buildingId` 和路线数据里的 `buildingId` 必须是同一套写法，同一栋建筑在所有文件里相同。
- **楼层编码**：建筑内部的编码，例如 `04`、`B1`。只在同一栋建筑内可比较，不同建筑的同名编码不代表同一高度。没有楼层时，显示数据用 `unspecified`，入口用 `unknown`。
- **三态字段**：`true`、`false` 或 `'unknown'`。来源没有说明时必须写 `'unknown'`，不能写成 `true`；`'unknown'` 也不等于 `false`。
- **置信度**：`official` 表示来源直接给出；`inferred` 表示按写明的规则推导（例如共享端点、距离阈值）；`unknown` 表示占位，使用前需要人工复核。
- **来源**：每条路线记录必须有 `source`。有 `sourceLayer` 且不是 `derived` 时，必须有 `sourceObjectId`。
- **扩展字段**：可以加本页没有的字段，库会忽略，例如来源数据的原始字段。为了不和将来的新字段冲突，自定义字段应该以 `x_` 开头。

## 显示数据 {#display}

四个文件都是 GeoJSON `FeatureCollection`：

| 文件 | 几何 | 用途 |
|---|---|---|
| `buildings.geojson` | Polygon / MultiPolygon | 建筑轮廓，每个要素是一栋建筑的一层（或一部分） |
| `hallways.geojson` | Polygon / MultiPolygon | 室内走廊范围 |
| `routes.geojson` | LineString / MultiLineString | 室内通道网络的线 |
| `different-level.geojson` | LineString / MultiLineString | 画在别的楼层上的通道线（地图上画成虚线） |

每个要素的 `properties`：

| 属性 | 是否必需 | 说明 |
|---|---|---|
| `buildingId` | 必需 | 建筑 ID，同一栋建筑的所有要素相同 |
| `floor` | 必需 | 楼层编码，在同一栋建筑内唯一 |
| `featureId` | 线文件必需 | 整数或非空字符串，在同一文件里唯一。线段 ID 是 `routes:<featureId>` 或 `differentLevel:<featureId>` |
| `buildingName` | 应该 | 建筑名称，显示在地图和详情里；没有时显示建筑 ID |
| `floorName` | 可以 | 楼层名称，例如 `Ground Floor`；没有时按编码生成：纯数字显示为 `Floor 4`，其他显示为 `Level B1` |
| `floorOrder` | 可以 | 楼层排序用的数字，小的在前；没有时按编码排序（纯数字按大小，其他按字母，排在数字前面） |

- 同一栋建筑的楼层列表由它的所有要素合并而成；`floorName`、`floorOrder` 取该楼层第一个写明它们的要素。
- 只有显示数据时，线文件没有 `featureId` 也能显示，但选中的线段 ID 会退回到 `<图层>:#<序号>`，不能和路线数据对应，所以仍然应该提供。
- 来源数据的原始字段可以保留。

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

## 路线数据 {#routing}

各文件的必需字段如下，字段含义见[数据字段索引](data-fields)。所有路线记录（除 `route-status.json` 外）都还要满足[来源](#conventions)的约定。

| 文件 | 每条记录的必需字段 |
|---|---|
| `manifest.json` | `version` `network` `generatedAt` `sourceName` `coverage` `files` `thresholdsMeters` `estimates` `sources` `counts` `needsManualReview`；`network.name` 是非空字符串；`files` 里必须有 `nodes` `edges` `accessPoints` `verticalConnectors` `segmentAttributes` `routeStatus` |
| `nodes.geojson` | Point 几何；`id` `type` `source` |
| `edges.geojson` | LineString / MultiLineString 几何；`id` `from` `to` `lengthMeters` `bidirectional` `direction` `mode` `connectionConfidence` `crossFloor` `accessible` `requiresCard` `environment` `status` `temporarilyClosed` `source` |
| `access-points.geojson` | Point 几何；`id` `buildingId`（可为 `null`） `floor` `type` `source` |
| `vertical-connectors.geojson` | Point 几何；`id` `type` `buildingId`（可为 `null`） `floors` `nodeIds` `entryNodeIds` `networkAttached` `accessible` `status` `source` |
| `segment-attributes.json` | 数组；`segmentId` `mode` `accessible` `accessibilityEvidence` `requiresCard` `accessRestriction` `direction` `environment` `structure` `lengthMeters` `temporarilyClosed` `status` `edgeIds` `source` |
| `route-status.json` | 数组；`targetType` `targetId` `status` `source` `updatedAt` |
| `buildings.json` | 数组；`id` `name` `site`（可为 `null`） `onNetwork` `labelPoint`（`[经度, 纬度]` 或 `null`） `entranceNodeIds` `source` |
| `outdoor-network.json` | `format`（固定为 `umn-campus-map/outdoor-network@1`） `columns` `highways` `speeds` `nodeDefaults` `edgeDefaults` `edges` |

- `manifest.network.name` 是通道网络的名称，用在路线说明和提示里（例如 “Follow the Gopher Way through …”）。
- `manifest.snapshotCheck` 可以没有：它记录显示数据是否与来源一致，只有自带数据的生成脚本会写。
- 通道网络的边 `mode` 是 `network`；在网络上的节点和建筑写 `onNetwork: true`；入口的 `connectsToNetwork`、`networkLevel` 说明它是否接入网络、在哪一层。

`outdoor-network.json` 是紧凑格式：`edges` 的每一行依次是 `wayId`、`piece`、起点 OSM 节点、终点 OSM 节点、`highways` 里的下标、长度（厘米）、编码折线（精度 6，纬度在前）。读取时由 `parseRouteData` 展开成普通的节点和边，节点 ID 为 `osm:<节点>`，边 ID 为 `edge:osm:<way>/<piece>`。

## 一致性规则 {#rules}

这些规则跨记录、跨文件，JSON Schema 检查不了，由 `validateRouteData` 检查。违反时报错误，除非标明是警告。

- **ID 和引用**：节点 ID、边 ID 唯一；边的 `from`、`to` 指向存在的节点；垂直连接、入口、节点、建筑里引用的节点都存在。
- **线段**：边的 `segmentId` 在 `segment-attributes.json` 里有记录，每条线段至少有一条边，`edgeIds` 里的边都存在。提供显示数据时（`knownSegmentIds`），两边的线段集合必须一致。
- **楼层**：`crossFloor` 等于两端节点楼层是否不同。通道边（`network`、`hallway`）的两端必须和边在同一建筑、同一楼层。跨楼层只能通过电梯、楼梯或楼层转换节点，且必须有 `transition` 记录，`viaNodeId` 是边的一端。占位转换（`type: 'unknown'`）不能标成 `official`。
- **无障碍**：楼梯永远不是无障碍；标为无障碍（`true`）的线段和垂直连接必须有证据；旁边有非无障碍连接的线段必须是 `false`。
- **状态**：每条线段在 `route-status.json` 里有一条状态记录，并与线段属性和它的边一致；`open` 必须说明来源（边用 `statusSource`）；没有状态记录的入口和垂直连接不能是 `open`。
- **来源和时间**：见[通用约定](#conventions)。
- **坐标**：全部坐标在数据范围内（`validateRouteData` 的 `bounds` 选项，默认是 UMN 双城校区）；边至少两个点；长度是非负有限数。
- **不重复**：两条边不能以同样方式连接同一对节点；边的两端不能是同一个节点。
- **室外**：室外边（`outdoor`）只连接室外节点，没有建筑和楼层；室外台阶不是无障碍；建筑只能通过入口节点和 `outdoor-connection` 边接入室外路网；示意性的入口直线不超过 40 米，推定入口不超过 200 米（`maxSchematicLinkMeters`、`maxSyntheticLinkMeters` 选项）。
- **建筑**：`entranceNodeIds` 是本建筑的入口节点；既没有通道节点也没有入口的建筑不能放进 `buildings.json`。
- **警告**：孤立节点、需要人工复核的占位节点、`connectionConfidence: 'unknown'` 的边、版本号的次版本比库新、`snapshotCheck` 记录显示数据与来源不一致。

## 从 1.x 迁移 {#migrate}

2.0 只改了名称，没有改含义和结构。库仍然能直接读 1.x 的数据。要把数据升级到 2.0：

1. 路线数据按下表改名，或者用 `convertRouteDataFiles(raw, 'write')` 换算（`raw` 是 1.x 的文件，即库内部用的名称）。
2. `manifest.version` 改成 `2.0.0`，加上 `manifest.network`，例如 `{ "name": "Gopher Way" }`。
3. 显示数据的每个要素加上 `buildingId`、`floor`，线要素加上 `featureId`。1.x 的 `SITE_BUILDING_FLOOR`、`BLDG_NAME_LABEL`、`OBJECTID` 可以留着，库在没有新属性时仍会读它们。

| 位置 | 1.x（库内部的名称） | 2.0 |
|---|---|---|
| 边和线段属性的 `mode` | `gopher-way` | `network` |
| 节点和 `buildings.json` | `gopherWay` | `onNetwork` |
| 入口的 `type` | `gopher-way-entrance`、`gopher-way-exit` | `network-entrance`、`network-exit` |
| 入口 | `connectsToGopherWay`、`gopherWayLevel` | `connectsToNetwork`、`networkLevel` |
| `manifest.counts` | `gopherWayBuildings`、`gopherWayBuildingsWithEntrance`、`edgesByMode` 里的 `gopher-way` | `networkBuildings`、`networkBuildingsWithEntrance`、`network` |
| 显示数据 | `SITE_BUILDING_FLOOR`（`01-165-04`） | `buildingId`（`01-165`）和 `floor`（`04`） |
| 显示数据 | `BLDG_NAME_LABEL` | `buildingName` |
| 显示数据的线 | `OBJECTID` | `featureId` |

- `parseRouteData` 读 2.x 数据时把名称换回库内部的名称，所以 `RouteNode.gopherWay`、`PlannedLegMode` 的 `'gopher-way'` 等 API 不变。
- 地图上的文字由 `CampusMap` 的 `networkName` 决定（默认 `'Gopher Way'`），见[地图组件](campus-map#look)。

## 如何校验 {#validate}

分两步：先用 JSON Schema 检查每个文件的结构，再用 `validateRouteData` 检查一致性规则。

1. **JSON Schema**（draft 2020-12）随包发布，路径是 `umn-campus-map/schemas/<名称>.schema.json`，共用的定义在 `defs.schema.json` 里，`$id` 以 `…/schemas/2/` 开头。Schema 只描述 2.x 的数据。用任何支持 2020-12 的校验器都可以，例如 Ajv（`ajv/dist/2020.js`）。坐标允许第三个值（高度），使用 Ajv 的严格模式时要关闭 `strictTuples`。
2. **一致性规则**：把文件读成 JSON，交给 `parseRouteData`，再交给 `validateRouteData`。不是 UMN 的数据要传自己的 `bounds`；同时有显示数据时，传 `knownSegmentIds` 检查两边的线段是否一致。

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

- 库自带的数据在每次测试中都会用这些 Schema 和 `validateRouteData` 检查一遍（`tests/schemas.test.mjs`、`tests/format.test.mjs`、`npm run data:routing:validate`）。
- Schema 只检查结构：字段是否存在、类型和取值是否正确。数据能不能规划出合理的路线，还要靠 `validateRouteData` 和实际试用。
