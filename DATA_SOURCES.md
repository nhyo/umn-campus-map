# 数据来源与覆盖说明 / Data sources and coverage

[简体中文](#简体中文) | [English](#english)

## 简体中文

### 附带的数据

从 0.3.0 起，仓库的 `src/lib/data/gopher-way/` 和安装包的 `dist/data/gopher-way/` 附带下文所列的
四个 GeoJSON 文件（与快照逐字节一致）。使用方式：

- `import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data'`，把它传给
  `gopherWaySources`；
- 或直接引用 `umn-campus-map/data/gopher-way/<文件名>.geojson`；
- 也可以不用附带数据，继续传入自己的四个 URL。

只导入主入口 `umn-campus-map` 时，打包工具不会复制这些数据文件。

### Gopher Way 图层

| 参数键           | 文件名                    | 几何               | 用到的字段                                         |
| ---------------- | ------------------------- | ------------------ | -------------------------------------------------- |
| `buildings`      | `buildings.geojson`       | Polygon            | `SITE_BUILDING_FLOOR`、`BLDG_NAME_LABEL`、`FLOOR`  |
| `hallways`       | `hallways.geojson`        | Polygon            | `SITE_BUILDING_FLOOR`、`FLOOR`                     |
| `routes`         | `routes.geojson`          | (Multi)LineString  | `SITE_BUILDING_FLOOR`、`BLDG_NAME_LABEL`、`OBJECTID` |
| `differentLevel` | `different-level.geojson` | (Multi)LineString  | `SITE_BUILDING_FLOOR`、`BLDG_NAME_LABEL`、`OBJECTID` |

坐标为 WGS 84（EPSG:4326）。

**关联规则**

- `SITE_BUILDING_FLOOR` 形如 `01-165-04`：站点 `01`、建筑 `165`、楼层 `04`。组件用前两段作为
  建筑 ID，最后一段作为楼层代码。
- 不符合这一格式的要素（例如 `Fairview-01`、`Graduate Hotel - 02`、空值）按 `BLDG_NAME_LABEL`
  归到同一建筑；楼层取最后一个 `-` 之后的部分，没有时记为“未指定楼层”。
- 走廊没有名称字段，只按建筑代码归属。
- 数字楼层显示为 `Floor N`，其他代码（`0B`、`0G`、`SB` 等）原样显示为 `Level 0B`，不推测含义。
- 数据中没有路段之间的连接关系。在地图上交叉的线不会被当作相连。
- 通道长度按线的几何用球面距离计算，是近似值。

### 附带的数据快照

附带的文件最初取自 GopherGo 课程项目的 `static/data/gopher-way/`。从 0.3.0 起，本仓库是这份数据唯一
维护的位置：GopherGo 不再单独存放地图数据，改为从本包读取；数据更新只在这里进行，并随新版本发布。


| 文件                      | 要素数 | SHA-256（前 16 位） |
| ------------------------- | -----: | ------------------- |
| `buildings.geojson`       |     89 | `73108334a29967ab`  |
| `hallways.geojson`        |    845 | `fd905d935ceac45b`  |
| `routes.geojson`          |    121 | `6424a5ffc0ae8713`  |
| `different-level.geojson` |     27 | `ab1b5e9250a71968`  |

在这份快照中：

- 共 89 个建筑；其中 62 个位于当前地图范围（Minneapolis 校区），可以搜索。
- 另外 27 个建筑（站点 `02`）位于当前地图范围之外，独立站不列出。
- 地图范围内有 29 个“建筑 + 楼层”组合只有路线，没有建筑轮廓或走廊。
- 2 个建筑没有标准代码，按名称关联：University of Minnesota Medical Ctr - Fairview、Graduate Hotel。
- **Keller Hall**（`01-165`）：4 楼有建筑轮廓、13 个走廊多边形和 1 条路线（`routes` OBJECTID 60）；
  2 楼只有 `different-level` 中的 1 条线（OBJECTID 5），没有楼层平面。

### 数据来源与使用条款

- 这份快照最初来自 GopherGo 课程项目。仓库维护者已确认它可以公开发布，并随本包一起分发。
- MIT 许可只适用于本仓库的代码。数据的原始权利归其原始所有者；如需在其他场合使用，请以
  原始出处的条款为准。
- 快照可能落后于官方地图。官方 Gopher Way 地图：
  [Gopher Way interactive map](https://experience.arcgis.com/experience/058494ed354142bb895e9639db34338b/)、
  [Gopher Way 使用说明](https://pts.umn.edu/walk-bike-and-scooter/getting-around/gopher-way)、
  [UMN Campus Maps](https://campusmaps.umn.edu/)。独立站不直接调用这些官方服务；如需改用，
  请先确认其服务条款是否允许第三方站点访问或转载。

### 建筑基础信息

从 0.4.0 起，`src/lib/data/building-info.ts`（入口 `umn-campus-map/building-info`）附带 Gopher Way
数据中出现的全部 87 个建筑代码的基础信息，全部能在官方图层中找到。

- 来源：University of Minnesota 建筑图层
  [`EGISADMIN_BUILDING_POLYGON_HOSTED`](https://services1.arcgis.com/NEfPUcqTuMvqwoCp/arcgis/rest/services/EGISADMIN_BUILDING_POLYGON_HOSTED/FeatureServer/0)，即 campusmaps.umn.edu 各张地图共用的建筑数据；
  抓取日期见 `buildingInfoSource.retrievedAt`（当前为 2026-12-02）。
- 用 `npm run data:buildings`（`scripts/fetch-building-info.mjs`）重新抓取；按 `SITE_BUILDING`
  与 Gopher Way 数据的 `<站点>-<建筑>` 代码关联。
- 字段对应：`BLDG_NAME_LABEL` → `name`，`TRI_LEGAL_NAME` → `officialName`，`TRI_BLDG_ABBR` →
  `abbreviation`，`TRI_ADDRESS1`/`TRI_CITY`/`TRI_STATE`/`TRI_ZIP` → `address`，`TRI_CAMPUS_NAME` →
  `campus`，`BLDG_TYPE` → `buildingType`，`TRI_YEAR_ORIG` → `yearBuilt`，`ADA_NAME` →
  `accessibility`，`BLDG_DETAIL_PAGE_URL` → `detailPageUrl`，`BLDG_PHOTO_URL` → `photoUrl`。
  链接统一改为 https。
- 无障碍类别是官方图层的原值（`Accessible` 80 个、`Partially Accessible` 7 个），具体情况以官方
  详情页为准。
- 开放时间不在图层中，只写在官方详情页上；本包不抓取网页，只提供详情页链接。照片由官方服务器
  提供，本包只保存链接。
- 该图层公开可查询，但没有写明许可条款；数据权利归 University of Minnesota。

### 独立站的数据配置

- 默认使用附带的数据，构建时作为静态资源一起发布。
- 构建变量 `VITE_GOPHER_WAY_DATA_URL` 可指向另一个数据目录（见 `.env.example`），外部地址需允许
  跨域（CORS）；设为 `none` 时只显示底图，并显示“数据未配置”和官方地图链接。

### 未提供的信息

开放时间、出入口、详细无障碍信息和步行时间不在附带数据中，独立站不显示。每个建筑都链接到
官方详情页（开放时间和出入信息），其余请查看官方地图。

### 底图

底图瓦片来自 OpenStreetMap，© OpenStreetMap contributors，ODbL 许可。请遵守
[OSM 瓦片使用政策](https://operations.osmfoundation.org/policies/tiles/)；流量较大的公开部署应改用
自建或商业瓦片服务。

## English

### Bundled data

Since 0.3.0 the repository's `src/lib/data/gopher-way/` and the package's
`dist/data/gopher-way/` hold the four GeoJSON files listed below (byte-identical to the
snapshot). To use them:

- `import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data'` and pass it as
  `gopherWaySources`;
- or reference `umn-campus-map/data/gopher-way/<name>.geojson` directly;
- or ignore them and keep passing your own four URLs.

Importing only the main entry `umn-campus-map` does not make bundlers copy the data files.

### Gopher Way layers

| Key              | File                      | Geometry          | Fields used                                        |
| ---------------- | ------------------------- | ----------------- | -------------------------------------------------- |
| `buildings`      | `buildings.geojson`       | Polygon           | `SITE_BUILDING_FLOOR`, `BLDG_NAME_LABEL`, `FLOOR`  |
| `hallways`       | `hallways.geojson`        | Polygon           | `SITE_BUILDING_FLOOR`, `FLOOR`                     |
| `routes`         | `routes.geojson`          | (Multi)LineString | `SITE_BUILDING_FLOOR`, `BLDG_NAME_LABEL`, `OBJECTID` |
| `differentLevel` | `different-level.geojson` | (Multi)LineString | `SITE_BUILDING_FLOOR`, `BLDG_NAME_LABEL`, `OBJECTID` |

Coordinates are WGS 84 (EPSG:4326).

**Linking rules**

- `SITE_BUILDING_FLOOR` looks like `01-165-04`: site `01`, building `165`, floor `04`. The first
  two parts are the building ID, the last part is the floor code.
- Features that do not follow this format (for example `Fairview-01`, `Graduate Hotel - 02` or
  empty values) are grouped by `BLDG_NAME_LABEL`; the floor is the part after the last `-`, or
  "floor not specified".
- Hallways have no name field and are linked by building code only.
- Numeric floors are shown as `Floor N`; other codes (`0B`, `0G`, `SB`, …) are shown as given,
  for example `Level 0B`, without guessing their meaning.
- The data has no connections between segments. Lines that cross on the map are not treated as
  connected.
- Segment lengths are computed from the line geometry and are approximate.

### Bundled snapshot

The bundled files were first taken from the GopherGo course project's `static/data/gopher-way/`
(feature counts and hashes in the table above). Since 0.3.0 this repository is the only place
the data is maintained: GopherGo no longer keeps its own copy and reads it from this package, and
updates are made here and shipped in new releases. In that snapshot:

- 89 buildings in total; 62 lie in the current map area (Minneapolis campus) and are searchable.
- 27 more buildings (site `02`) lie outside the map area and are not listed by the site.
- 29 building floors in the map area have route lines but no outline or hallways.
- 2 buildings have no standard code and are matched by name: University of Minnesota Medical
  Ctr - Fairview and Graduate Hotel.
- **Keller Hall** (`01-165`): floor 4 has an outline, 13 hallway polygons and 1 route
  (`routes` OBJECTID 60); floor 2 has only 1 line in `different-level` (OBJECTID 5) and no floor
  plan.

### Origin and terms

- The snapshot was first taken from the GopherGo course project. The repository maintainer has confirmed
  that it may be published and distributed with this package.
- The MIT license covers the code in this repository only. Rights in the data stay with its
  original owners; for other uses, follow the terms of the original source.
- The snapshot may lag behind the official map. Official Gopher Way maps:
  [Gopher Way interactive map](https://experience.arcgis.com/experience/058494ed354142bb895e9639db34338b/),
  [Gopher Way guide](https://pts.umn.edu/walk-bike-and-scooter/getting-around/gopher-way),
  [UMN Campus Maps](https://campusmaps.umn.edu/). The site does not call these services
  directly; check their terms before using them from a third-party site.

### Building information

Since 0.4.0, `src/lib/data/building-info.ts` (entry `umn-campus-map/building-info`) holds basic
information for all 87 building codes that appear in the Gopher Way data; every one of them is
found in the official layer.

- Source: the University of Minnesota building layer
  [`EGISADMIN_BUILDING_POLYGON_HOSTED`](https://services1.arcgis.com/NEfPUcqTuMvqwoCp/arcgis/rest/services/EGISADMIN_BUILDING_POLYGON_HOSTED/FeatureServer/0), the building data shared by the maps on
  campusmaps.umn.edu; retrieval date in `buildingInfoSource.retrievedAt` (currently 2026-12-02).
- Refetch with `npm run data:buildings` (`scripts/fetch-building-info.mjs`). Records are linked
  by `SITE_BUILDING` to the `<site>-<building>` code of the Gopher Way data.
- Fields: `BLDG_NAME_LABEL` → `name`, `TRI_LEGAL_NAME` → `officialName`, `TRI_BLDG_ABBR` →
  `abbreviation`, `TRI_ADDRESS1`/`TRI_CITY`/`TRI_STATE`/`TRI_ZIP` → `address`,
  `TRI_CAMPUS_NAME` → `campus`, `BLDG_TYPE` → `buildingType`, `TRI_YEAR_ORIG` → `yearBuilt`,
  `ADA_NAME` → `accessibility`, `BLDG_DETAIL_PAGE_URL` → `detailPageUrl`, `BLDG_PHOTO_URL` →
  `photoUrl`. Links are rewritten to https.
- The accessibility category is the layer's own value (`Accessible` for 80, `Partially
  Accessible` for 7); check the official building page for details.
- Opening hours are not in the layer, only on the official building pages; the package does not
  scrape pages and only links to them. Photos are served by the official server; the package
  only stores their URLs.
- The layer is publicly queryable but states no license terms; rights in the data stay with the
  University of Minnesota.

### Data for the standalone site

- By default the site uses the bundled data, published with the build as static assets.
- The build variable `VITE_GOPHER_WAY_DATA_URL` can point at another data folder (see
  `.env.example`; external URLs must allow CORS). Set it to `none` to show the base map only,
  with a "not configured" notice and links to the official maps.

### Not provided

Opening hours, entrances, detailed accessibility information and walking times are not in the
bundled data, and the site does not show them. Each building links to its official page (hours
and access); see the official maps for the rest.

### Base map

Tiles come from OpenStreetMap, © OpenStreetMap contributors, under the ODbL. Follow the
[OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/); a high-traffic
public deployment should use its own or a commercial tile service.
