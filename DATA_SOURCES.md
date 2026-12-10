# 数据来源与覆盖说明 / Data sources and coverage

[简体中文](#简体中文) | [English](#english)

## 简体中文

### 数据生成链路

本仓库中的 UMN 地图数据是 `campus-map-builder` 的 UMN preset 生成结果。builder 负责从 UMN 官方 ArcGIS/Web Map 服务和 OpenStreetMap 获取原始快照，执行字段映射、几何规范化、路线图构建和校验；本仓库保存并发布生成后的数据，组件和在线地图负责读取、规划和展示这些数据。

因此，本项目的在线地图是 builder 处理 UMN 数据后的一个示例实现，不是另一套独立的数据抓取系统。builder 的通用抓取、构建和交接说明见 [`campus-map-builder`](https://github.com/nhyo/campus-map-builder)。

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
- 数据中没有路段之间的连接关系。在地图上交叉的线不会被当作相连（路线数据层的连接规则见下文“路线数据”）。
- 通道长度按线的几何用球面距离计算，是近似值。

### 附带的数据快照

附带的文件最初取自 GopherGo 课程项目的 `static/data/gopher-way/`。从 0.3.0 起，本仓库是这份数据唯一
维护的位置：GopherGo 不再单独存放地图数据，改为从本包读取；数据更新只在这里进行，并随新版本发布。

四个文件与 UMN 官方 Gopher Way 网页地图（web map `7171709069ad4738af674591b0a89136`）里的图层逐要素一致：
`OBJECTID`、上表列出的字段和坐标都相同，只是去掉了其余字段。2026-12-10 用
`node scripts/fetch-routing-sources.mjs --only GW_FP_GROSS_AREA,GW_CIRCULATION_AREAS` 抓取后核对，
官方图层的快照存在 `data/sources/arcgis/`。

| 文件                      | 官方图层（`services1.arcgis.com/NEfPUcqTuMvqwoCp`） | 网页地图中的名称                       | 要素数 |
| ------------------------- | --------------------------------------------------- | -------------------------------------- | -----: |
| `buildings.geojson`       | `GW_FP_GROSS_AREA/FeatureServer/8`                  | Buildings Connected by the Gopher Way  |     89 |
| `hallways.geojson`        | `GW_CIRCULATION_AREAS/FeatureServer/7`              | Hallways                               |    845 |
| `routes.geojson`          | `GW_ROUTE/FeatureServer/4`                          | Gopher Way Route                       |    121 |
| `different-level.geojson` | `GW_PORTION_DIFFERENT_LEVEL/FeatureServer/3`        | Portion of Route On Different Level    |     27 |


| 文件                      | 要素数 | SHA-256（前 16 位） |
| ------------------------- | -----: | ------------------- |
| `buildings.geojson`       |     89 | `73108334a29967ab`  |
| `hallways.geojson`        |    845 | `fd905d935ceac45b`  |
| `routes.geojson`          |    121 | `6424a5ffc0ae8713`  |
| `different-level.geojson` |     27 | `ab1b5e9250a71968`  |

在这份快照中：

- 共 89 个建筑：站点 `01`（Minneapolis）62 个、站点 `02`（St. Paul）27 个。地图范围覆盖整个双子城校区，
  全部可以搜索（0.4.0 及以前只覆盖 Minneapolis）。
- 地图范围内有 29 个“建筑 + 楼层”组合只有路线，没有建筑轮廓或走廊。
- 2 个建筑没有标准代码，按名称关联：University of Minnesota Medical Ctr - Fairview、Graduate Hotel。
- **Keller Hall**（`01-165`）：4 楼有建筑轮廓、13 个走廊多边形和 1 条路线（`routes` OBJECTID 60）；
  2 楼只有 `different-level` 中的 1 条线（OBJECTID 5），没有楼层平面。

### 数据来源与使用条款

- 这份快照最初来自 GopherGo 课程项目，内容就是上表的四个 UMN 官方图层。仓库维护者已确认它可以公开发布，并随本包一起分发。
- 官方图层公开可查询，但没有写明许可条款，权利归 University of Minnesota。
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

开放时间和门禁不在任何附带数据中。出入口、电梯、无障碍和估算时间现在有路线数据层（见上文“路线数据”），
但独立站界面尚未显示它们。每个建筑都链接到
官方详情页（开放时间和出入信息），其余请查看官方地图。

### 路线数据（routing）

`src/lib/data/routing/`（入口 `umn-campus-map/routing`）是为个人路线规划准备的数据层：节点、路段、
出入口、垂直连接、室外道路、建筑列表和状态，每条记录都带来源。它提供数据、读取和校验工具、
路线规划器 `planRoute` 和 Gopher Way 优先的混合规划器 `planHybridRoute`（见 README）。

**项目规则（维护者决定，不是官方数据）**：

- 不使用实时状态：所有连接默认**开放**、**双向**可走（`status: 'open'`、`direction: 'both'`，
  `statusSource` 写明规则）。官方网页地图上的临时关闭标注只作为说明保留（`officialClosureNote`）。
- 出入口直接通向所在建筑的**每一层**，可进可出，不考虑门禁（`requiresCard: false`）。
- 同一栋建筑的各楼层视为连通；没有官方转换要素的楼层代码变化也按连通处理并参与规划。
- 相距 5 m 以内、本应相连的断点直接连上。
- 没有出入口的建筑，导航到建筑本身：在建筑轮廓离室外道路最近处设一个“建筑入口”
  （`synthetic: true`），从那里沿最近的路径继续。
- 电梯和楼梯默认可用，并通向所在建筑的**每一层**：每部电梯、每处楼梯连到该建筑各层 100 m 内最近的
  路线节点（205 个，287 条连接，`edge:elevator:*` / `edge:stairs:*`）。
- 无障碍情况未知（`accessible: 'unknown'`）时默认按可无障碍通行处理（规划选项
  `allowUnknownAccessibility` 默认为 `true`）；楼梯和标为 `false` 的路段仍不算无障碍。

| 文件                          | 内容                                                                  |
| ----------------------------- | --------------------------------------------------------------------- |
| `nodes.geojson`               | 1268 个节点：路线端点/交汇点、电梯点、楼梯点、楼层名称变化点、转换点、二维码指引点、593 个建筑入口（其中 121 个为建筑本身） |
| `edges.geojson`               | 1737 条边：路线片段、电梯和楼梯连接、建筑间连接、同建筑连接、楼层转换、入口连接 |
| `outdoor-network.json`        | 室外路网（OpenStreetMap）：29490 个节点、43528 条边，紧凑格式         |
| `buildings.json`              | 304 栋路线建筑（88 栋有 Gopher Way 节点）：名称、站点、标注点、入口节点 |
| `access-points.geojson`       | 626 个出入口：无障碍外部入口、建筑间室内连接点、Gopher Way 层级连接点 |
| `vertical-connectors.geojson` | 401 个垂直连接：电梯、楼层名称变化、楼梯（300 个接入路网）            |
| `segment-attributes.json`     | 148 条路段（`routes:<OBJECTID>`、`differentLevel:<OBJECTID>`）的属性  |
| `route-status.json`           | 路段、垂直连接和出入口的状态（1175 条）                               |
| `manifest.json`               | 版本、生成时间、来源图层及其更新时间、阈值、估算值、统计、待人工核实清单 |

重新生成：`npm run data:routing:fetch`（抓取官方图层到 `data/sources/arcgis/`）、
`npm run data:routing:osm`（抓取 OpenStreetMap 室外道路到 `data/sources/osm/`）→
`npm run data:routing:build` → `npm run data:routing:validate`。

**数据来源**

- 来自本仓库：路段几何和 ID 来自附带的 `routes.geojson`、`different-level.geojson`。生成时会与官方
  `GW_ROUTE`、`GW_PORTION_DIFFERENT_LEVEL` 逐条比对：本次 148 条全部一致（`manifest.snapshotCheck`），
  因此原有 `routes:<OBJECTID>` / `differentLevel:<OBJECTID>` ID 原样保留。建筑类型取自 `building-info.ts`。
- 来自 UMN 官方 ArcGIS（`services1.arcgis.com/NEfPUcqTuMvqwoCp`，公开可查询，未写明许可条款，权利归
  University of Minnesota）。原始快照保存在 `data/sources/arcgis/`（不进入安装包），`index.json` 记录每个
  图层的地址、要素数和数据最后编辑时间：

  | 图层                                                   | 用途                                     | 数据最后编辑           |
  | ------------------------------------------------------ | ---------------------------------------- | ---------------------- |
  | `GW_ROUTE`、`GW_PORTION_DIFFERENT_LEVEL`               | 路段（与本仓库快照比对）、每条的编辑时间 | 2026-08-07、2026-05-15 |
  | `GW_ELEVATORS`（140）                                  | Gopher Way 上的电梯点，带楼层代码        | 2024-09-26             |
  | `GW_FLOOR_NAME_CHANGE`（36）                           | 楼层名称变化点                           | 2024-09-26             |
  | `GW_NON_ADA_ACCESSIBLE`（6）                           | 不符合 ADA 的连接点                      | 2024-09-26             |
  | `GW_QR_CODE_LOCS`（3）、`GW_INFO_LABELS`（1）          | 指引点、提示文字                         | 2024-10-01             |
  | `GW_FP_LINES_STAIRS`（只取 `A-FLOR-STRS`，930）        | 楼梯平面线                               | 2024-09-25             |
  | `GOPHER_WAY_LEVEL_CONNECTIONS`（162）                  | 示意图中的层级连接点                     | 2024-07-09             |
  | `Accessible_Exterior_Entrances`（站点 01/02，464）     | 无障碍入口、是否电动门、是否建筑间室内连接 | 2026-08-17           |
  | `Accessiblity_Map_Elevators`（站点 01/02，216）        | 无障碍地图上的电梯和座椅升降机           | 2026-06-25             |
  | `Accessibility_Map_Connections`（66）                  | 无障碍隧道、天桥、坡道线                 | 2024-03-19             |
  | `EGISADMIN_BUILDING_POLYGON_HOSTED`（站点 01/02，312） | 建筑轮廓，用于把点归到建筑               | 2026-12-02             |
  | 官方网页地图 “Gopher Way Non-Schematic” 的关闭标注      | 临时关闭区域（8 个图形）                 | 2026-09-20（网页地图修改时间） |

  本次抓取时间：2026-12-03T05:43Z（`manifest.sourceRetrievedAt`）。
- 官方网页地图对图层含义的说明被直接采用：楼层名称变化 =“Taking elevator not required, route continues
  on same level”；`different-level` = “Portion of Route On Different Level (Floorplan of that level not shown)”。

每条记录都有 `source`、`sourceLayer`、`sourceObjectId`（原始 `OBJECTID`）、`sourceUrl`、
`sourceUpdatedAt` 和 `convertedAt`。

**连接关系：official / inferred / unknown**

| 边的类型              | 数量 | 可信度     | 依据                                                                 |
| --------------------- | ---: | ---------- | -------------------------------------------------------------------- |
| `gopher-way` 路线片段 |  211 | `official` | 官方路线线条本身：线的两端之间可通行                                 |
| `building-connection` |   46 | `inferred` | 两栋建筑的线端是**同一个数字化顶点**且楼层代码相同（44）；或相距 5 m 内的断点，按项目规则连上（2） |
| `floor-transition`    |   60 | `inferred` | 楼层代码在共享顶点处变化，且 5 m 内有官方楼层名称变化点              |
| `elevator`            |  114 | `inferred` | 路线点距官方电梯点不超过 3 m（必要时在线上最近点切分）               |
| `elevator`（各层）    |  218 | `inferred` | 电梯到所在建筑其他各层 100 m 内最近的路线节点（直线示意，项目规则） |
| `stairs`（各层）      |   69 | `inferred` | 楼梯到所在建筑各层 100 m 内最近的路线节点（直线示意，项目规则，`accessible: false`） |
| `hallway`（同建筑）   |   12 | `inferred` | 同一建筑、同一楼层但互不连通的部分，在最近的一对节点之间连接（直线示意） |
| `floor-transition`（同建筑） | 4 | `inferred` | 同一建筑、不同楼层的部分，经 2 个“同建筑楼层转换”节点连接 |
| `floor-transition`    |   16 | `inferred` | 不同建筑之间楼层代码变化，附近没有楼层名称变化点、电梯或楼梯：8 个转换节点，按项目规则视为连通 |
| `floor-transition`（断点） | 4 | `inferred` | 相距 5 m 内、楼层代码不同的断点，经 2 个转换节点连上（项目规则） |
| `entrance-connection` |  390 | `inferred` | 建筑入口到所在建筑**每一层**最近的路线节点（直线示意，项目规则）     |
| `outdoor-connection`  |  593 | `inferred` | 建筑入口到 40 m 内（没有入口的建筑 200 m 内）最近的室外路段节点（直线示意） |
| `outdoor`（`outdoor-network.json`） | 43528 | `inferred` | OpenStreetMap 路段，只在共享节点处相连               |

没有 `unknown` 的连接了：原来的 16 条占位楼层转换按项目规则改为 `inferred` 并参与规划。

规则：

- 只在线端坐标完全相同（或线端正好落在另一条线的顶点上）时连接；只是在地图上交叉或靠近的线**不**连接。
  例外（项目规则）：室内路网中相距不超过 5 m、却不相连的线端直接连上（`edge:gap:*`，共 4 处，
  `manifest.counts.joinedGaps`）；楼层代码不同时经过一个转换节点。
- **同一建筑内不论楼层都视为连通**（项目规则，不是官方数据）：每栋建筑内互不连通的部分，在最近的一对路线
  节点之间连接，优先同层；跨层时经过一个 `same-building` 楼层转换节点（估算 60 s 换层时间），具体走楼梯
  还是电梯数据中没有。这些边带 `sameBuilding: true`、`schematicGeometry: true`。
- 节点按“建筑 + 楼层”区分。楼层变化只能经过电梯、楼梯或楼层转换节点，校验脚本会检查这一点。
- `different-level` 的线不会被当成电梯；楼层编号变化也不会被用来推断电梯。
- 只看室内路网，连上断点后分成 8 个互不连通的部分；加上室外道路后全部连通。

**室外道路（OpenStreetMap）**

- 室外路网来自 OpenStreetMap（Overpass API，© OpenStreetMap contributors，ODbL 1.0）。
  `npm run data:routing:osm` 抓取地图范围（南 44.958、西 -93.262、北 44.996、东 -93.16）内的全部
  `highway=*` 路段和 `entrance=*` 节点，存到 `data/sources/osm/ways.json`（不进入安装包），并记录 OSM
  数据时间（`manifest.outdoorSource.osmBase`）。超出范围的部分被裁掉。
- 不包括人不能走的道路：`motorway`、`trunk` 及其匝道，以及在建、规划中、废弃的道路等
  （`manifest.outdoorSource.excludedHighway`）。
- 生成 29490 个室外节点、43528 条室外边（人行道 21529、服务道路 10000、住宅街道 4704、台阶 331 等），
  以紧凑格式存在 `outdoor-network.json`（约 2.8 MB，gzip 后约 1 MB），`parseRouteData()` 会把它展开成
  普通的节点（`osm:<OSM 节点 ID>`）和边（`edge:osm:<way ID>/<序号>`，`mode: 'outdoor'`）。
- 路段只在 OSM 中共享的节点处相连，不按交叉或靠近来连接（`connectionConfidence: 'inferred'`）。
- **室外道路没有任何限制**（项目规则，不是官方或 OSM 数据）：所有室外边 `status: 'open'`，
  `statusSource` 写明这条规则；`requiresCard: false`、`direction: 'both'`。唯一保留的物理事实是台阶
  （`highway=steps`）不可无障碍通行（`accessible: false`），其余 `accessible: true`。天气、施工和交通
  都没有考虑。规划时室外边不受 `allowInferredConnections` 和 `inferredPenaltySeconds` 影响；
  `accessibleOnly` 或 `allowStairs: false` 会避开台阶。
- 室内外只在建筑入口相连：官方无障碍外部入口（不含建筑间室内连接点）和 OSM `entrance=*` 节点
  （不含 `emergency`、`exit`、`staircase`、`no`；与官方入口相距 2 m 内的视为重复），且位于校园建筑轮廓上
  或 3 m 内（同时靠近几栋时优先有 Gopher Way 节点的建筑）。每个入口成为一个 `entrance` 节点
  （带 `buildingName`、`gopherWay`），连示意直线边：
  - `outdoor-connection`：到 40 m 内最近的室外路段节点，属于室外，`open`；
  - `entrance-connection`（只有 Gopher Way 建筑的入口有）：到所在建筑**每一层**最近的路线节点
    （项目规则：出入口直接通向建筑各层，可进可出），`status: 'open'`、`direction: 'both'`、
    `requiresCard: false`；入口不可无障碍时为 `false`，否则 `unknown`。入口本身的楼层不在数据中：
    最近的一层记为入口层（`entranceLevel: true`），到其他楼层的连接加上估算的楼内换层时间（120 s），
    所以规划器不会把入口当成楼层之间的捷径；规划器也不允许从楼内经入口直接到另一层。
- 共 1165 个候选入口，生成 472 个入口节点（7 个 40 m 内没有室外道路，未生成）：239 个属于 Gopher Way
  建筑并接入室内路线，233 个属于没有 Gopher Way 的建筑，只连室外道路——它们让混合规划器可以从这些
  建筑出发或到达。
- **没有出入口的建筑**（项目规则）：在建筑轮廓离室外道路最近的点（200 m 内）设一个入口节点
  `entrance:building:<建筑 ID>`（`synthetic: true`，名称 “Building (no mapped entrance)”），连到该室外节点；
  Gopher Way 建筑同样连到每一层。共 121 个，包括原先没有入口的 10 栋 Gopher Way 建筑，所以 88 栋
  Gopher Way 建筑现在都能从室外到达。地图范围外的 10 栋校园建筑（如 Jones UROC、VA 医院）200 m 内
  没有室外道路，未生成。
- `buildings.json` 列出 304 栋有 Gopher Way 节点或入口的建筑：`id`（`<站点>-<建筑>` 或 `name:<名称>`）、
  `name`、`site`、`gopherWay`、`labelPoint`（轮廓外接框中心，**只用于显示和搜索，不作为路线终点**）、
  `entranceNodeIds`，以及来源字段。按建筑规划时，Gopher Way 建筑解析为其路线节点，其他建筑解析为其入口，
  从不使用建筑中心点。

**出入口和垂直连接**

- 无障碍入口来自官方图层，位置可信（`locationConfidence: 'official'`），`accessible: true`；
  `Interior_BldgToBldg_Connection = Yes` 的 142 个点记为 `route-connection`，其余 322 个记为
  `building-entrance`。所属建筑按点所在或 3 m 内的官方建筑轮廓推断；楼层一律 `unknown`。
- `connectedNodeId` 只在 5 m 内有路线节点时填写（`inferred`），共 93 个；`connectsToGopherWay` 只会是
  `true` 或 `unknown`，不会写 `false`。
- 官方没有“Gopher Way 出入口”和非无障碍入口的数据，因此没有 `gopher-way-entrance`、`building-exit` 记录。
- `GOPHER_WAY_LEVEL_CONNECTIONS` 来自当前官方地图不再显示的示意图层，`GW_LEVEL` 是层级标签而不是楼层代码，
  位置记为 `approximate` 并标为需人工核实。
- 电梯：138 个 Gopher Way 电梯（同一建筑 4 m 内的点合并），其中 137 个接入路网，42 个在 6 m 内匹配到
  无障碍地图上的电梯（`accessible: true`，其余 `unknown`）；另有 176 个无障碍地图上的电梯/座椅升降机，
  其中 82 个所在建筑有路线节点、已接入路网，94 个只有位置。按项目规则，电梯通向所在建筑每一层
  （`floorsConfidence: 'inferred'`），实际服务哪些楼层数据中没有。
- 楼层名称变化：36 个，`requiresVerticalMovement: false`，其中 30 个接入路网。
- 楼梯：官方只有楼梯的平面线，没有连接哪些楼层的信息。保留路线 10 m 内的 51 处（`approximate`），
  按项目规则默认可用、通向所在建筑每一层并接入路网；楼梯始终 `accessible: false`。

**路段属性**

- `accessible`：6 条路段 2 m 内有官方“不符合 ADA”点，记为 `false`；其余 142 条为 `unknown`。
  与官方无障碍隧道/天桥/坡道线重合的部分只作为说明（`structure`），不会把整条路段改为无障碍。
- `requiresCard`、`accessRestriction`：所有来源都没有，全部 `unknown`（入口连接按项目规则为
  `requiresCard: false`）。`direction` 按项目规则全部为 `both`，边的 `bidirectional` 为 `true`。
- `environment`：画在建筑楼层平面上的路段记为 `indoor`（`inferred`）；停车楼内 9 条为 `unknown`。
  `structure`：隧道 10、天桥 2、坡道 1，其余 `unknown`。
- 时间是项目估算（`estimated: true`）：步行 1.2 m/s、楼梯 0.6 m/s（按规则接入的楼梯每层固定 30 s）、
  电梯固定 45 s、楼层名称变化 5 s，
  不是官方数据。

**路线状态**

- 不使用实时状态（项目规则）：全部路段、连接、电梯和出入口都是 `open`，`statusSource` / `source`
  写明这条规则；校验脚本会拒绝没有来源的 `open`。
- 官方网页地图上的两处临时关闭标注（Morrill、Magrath，“This segment of the Gopher Way is temporarily
  closed.”）不再影响路线，只在相关路段的 `officialClosureNote` 和 `route-status.json` 的 `note` 中说明。
- 如果需要真实状态，可以通过路线状态 Provider（`createRemoteRouteStatusProvider` 等）在规划前覆盖。

**不能用于安全或无障碍承诺的字段**

- 所有 `inferred` 和 `unknown` 的连接、所有估算时间、`environment`、`structure`；
- `accessible: 'unknown'` 不表示真的无障碍（规划器默认把它当作可通行，是项目规则）；`accessible: true` 只代表对应官方图层把该入口或电梯列为无障碍，
  不代表沿途无障碍；
- `open` 是项目规则，不代表此刻真的开放；开放时间、门禁和 U Card 要求请以官方建筑页面为准；
- `synthetic: true` 的入口不是真实的门，只是建筑离道路最近的位置。

混合规划器的结果同样不能作为安全或无障碍保证：短距离地面连接用的是 OpenStreetMap 道路和示意直线的
入口连接；外部 Provider 返回的路段（`source: 'external'`）由该服务负责，本包只检查几何和长度是否合理。

这份数据适合用来开发和测试路线规划，不适合为真实出行提供导航承诺。“全部开放、双向、入口通向各层、
断点连通、电梯和楼梯通向各层、未知无障碍按可通行”都是项目规则，不代表实际情况。`graph.ts` 的 `checkEdge()` 仍会避开状态为 `closed`、
`restricted` 的连接（例如由状态 Provider 提供时）。

### 底图

底图瓦片来自 OpenStreetMap，© OpenStreetMap contributors，ODbL 许可。路线数据中的室外路网
（`outdoor-network.json`）同样来自 OpenStreetMap，属于 ODbL 下的衍生数据库，再分发时须保留署名并
遵守 ODbL 的相同方式共享条款。请遵守
[OSM 瓦片使用政策](https://operations.osmfoundation.org/policies/tiles/)；流量较大的公开部署应改用
自建或商业瓦片服务。

## English

### Data generation pipeline

The UMN map data in this repository is generated with the UMN preset of `campus-map-builder`. The builder fetches raw snapshots from UMN's official ArcGIS/Web Map services and OpenStreetMap, maps fields, normalizes geometries, builds the routing graph, and validates the result. This repository stores and releases the generated data; its components and online map load, plan with, and display that data.

The online map is therefore an example implementation of UMN data processed by the builder, not a separate data-fetching system. See [`campus-map-builder`](https://github.com/nhyo/campus-map-builder) for the generic fetching, building, and handoff workflow.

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
  connected (see "Routing data" for the rules of the routing layer).
- Segment lengths are computed from the line geometry and are approximate.

### Bundled snapshot

The bundled files were first taken from the GopherGo course project's `static/data/gopher-way/`
(feature counts and hashes in the table above). Since 0.3.0 this repository is the only place
the data is maintained: GopherGo no longer keeps its own copy and reads it from this package, and
updates are made here and shipped in new releases.

The four files match layers of the official UMN Gopher Way web map (web map
`7171709069ad4738af674591b0a89136`) feature by feature: the same `OBJECTID`, the fields listed
above and the same coordinates, with the other fields left out. Checked on 2026-12-10 after
`node scripts/fetch-routing-sources.mjs --only GW_FP_GROSS_AREA,GW_CIRCULATION_AREAS`; the
snapshots of the official layers are in `data/sources/arcgis/`.

| File                      | Official layer (`services1.arcgis.com/NEfPUcqTuMvqwoCp`) | Name in the web map                    | Features |
| ------------------------- | -------------------------------------------------------- | -------------------------------------- | -------: |
| `buildings.geojson`       | `GW_FP_GROSS_AREA/FeatureServer/8`                       | Buildings Connected by the Gopher Way  |       89 |
| `hallways.geojson`        | `GW_CIRCULATION_AREAS/FeatureServer/7`                   | Hallways                               |      845 |
| `routes.geojson`          | `GW_ROUTE/FeatureServer/4`                               | Gopher Way Route                       |      121 |
| `different-level.geojson` | `GW_PORTION_DIFFERENT_LEVEL/FeatureServer/3`             | Portion of Route On Different Level    |       27 |

In that snapshot:

- 89 buildings in total: 62 on site `01` (Minneapolis) and 27 on site `02` (St. Paul). The map
  covers the whole Twin Cities campus, so all of them are searchable (up to 0.4.0 only Minneapolis
  was covered).
- 29 building floors in the map area have route lines but no outline or hallways.
- 2 buildings have no standard code and are matched by name: University of Minnesota Medical
  Ctr - Fairview and Graduate Hotel.
- **Keller Hall** (`01-165`): floor 4 has an outline, 13 hallway polygons and 1 route
  (`routes` OBJECTID 60); floor 2 has only 1 line in `different-level` (OBJECTID 5) and no floor
  plan.

### Origin and terms

- The snapshot was first taken from the GopherGo course project; its content is the four official UMN
  layers in the table above. The repository maintainer has confirmed that it may be published and
  distributed with this package.
- The official layers can be queried publicly but state no license terms; the rights belong to the
  University of Minnesota.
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

Opening hours and door access are not in any bundled data. Entrances, elevators, accessibility
and estimated times are now in the routing data layer (see "Routing data"), but the site does not
show them yet. Each building links to its official page (hours
and access); see the official maps for the rest.

### Routing data

`src/lib/data/routing/` (entry `umn-campus-map/routing`) is a data layer for personal route
planning: nodes, edges, access points, vertical connectors and status, with provenance on every
record, including the outdoor ways. It provides the data, loading and validation helpers, the
`planRoute` planner and the Gopher Way-first hybrid planner `planHybridRoute` (see the README).

**Project rules (the maintainer's decision, not official data):**

- No live status is used: every connection is **open** and walkable **both ways**
  (`status: 'open'`, `direction: 'both'`, with the rule in `statusSource`). Closures drawn on the
  official web map are kept only as notes (`officialClosureNote`).
- An entrance leads straight to **every floor** of its building, in and out, with no door or card
  checks (`requiresCard: false`).
- The floors of one building are connected; floor-code changes without an official transition
  feature are walked as connected too.
- Line ends within 5 m that should meet are joined.
- A building without an entrance is routed to the building itself: an entrance node
  (`synthetic: true`) is placed where its footprint is closest to an outdoor way, and the route
  continues from there along the nearest path.
- Elevators and stairs are usable and serve **every floor** of their building: each one is linked to
  the nearest route node within 100 m on every floor (205 of them, 287 links, `edge:elevator:*` /
  `edge:stairs:*`).
- Unknown accessibility (`accessible: 'unknown'`) counts as step-free by default (planner option
  `allowUnknownAccessibility` defaults to `true`); stairs and segments marked `false` never do.

| File                          | Contents                                                                |
| ----------------------------- | ----------------------------------------------------------------------- |
| `nodes.geojson`               | 1,268 nodes: route ends/junctions, elevators, stairs, floor-name changes, transitions, QR wayfinding signs, 593 building entrances (121 of them the building itself) |
| `edges.geojson`               | 1,737 edges: route pieces, elevator and stair links, building links, same-building links, floor transitions, entrance links |
| `outdoor-network.json`        | outdoor network (OpenStreetMap): 29,490 nodes, 43,528 edges, compact form |
| `buildings.json`              | 304 routing buildings (88 with Gopher Way nodes): name, site, label point, entrance nodes |
| `access-points.geojson`       | 626 points: accessible exterior entrances, interior building-to-building connections, Gopher Way level connections |
| `vertical-connectors.geojson` | 401 connectors: elevators, floor-name changes, stairs (300 attached)        |
| `segment-attributes.json`     | attributes of the 148 segments (`routes:<OBJECTID>`, `differentLevel:<OBJECTID>`) |
| `route-status.json`           | status of segments, connectors and access points (1,175 records)       |
| `manifest.json`               | version, generation time, source layers and their edit dates, thresholds, estimates, counts, manual-review list |

Regenerate with `npm run data:routing:fetch` (official layers to `data/sources/arcgis/`) and
`npm run data:routing:osm` (OpenStreetMap ways to `data/sources/osm/`), then
`npm run data:routing:build` and `npm run data:routing:validate`.

**Sources**

- From this repository: segment geometry and ids come from the bundled `routes.geojson` and
  `different-level.geojson`. The build compares them feature by feature with the official
  `GW_ROUTE` and `GW_PORTION_DIFFERENT_LEVEL`; all 148 match (`manifest.snapshotCheck`), so the
  existing `routes:<OBJECTID>` / `differentLevel:<OBJECTID>` ids are kept. Building types come
  from `building-info.ts`.
- From the official UMN ArcGIS organisation (`services1.arcgis.com/NEfPUcqTuMvqwoCp`; publicly
  queryable, no stated license, rights with the University of Minnesota). Raw snapshots are kept in
  `data/sources/arcgis/` (not shipped in the package); `index.json` lists each layer's URL,
  feature count and last data edit. Layers used: `GW_ROUTE`, `GW_PORTION_DIFFERENT_LEVEL`,
  `GW_ELEVATORS` (140), `GW_FLOOR_NAME_CHANGE` (36), `GW_NON_ADA_ACCESSIBLE` (6),
  `GW_QR_CODE_LOCS` (3), `GW_INFO_LABELS` (1), `GW_FP_LINES_STAIRS` (stair CAD layer only, 930),
  `GOPHER_WAY_LEVEL_CONNECTIONS` (162), `Accessible_Exterior_Entrances` (sites 01/02, 464),
  `Accessiblity_Map_Elevators` (sites 01/02, 216), `Accessibility_Map_Connections` (66),
  `EGISADMIN_BUILDING_POLYGON_HOSTED` (sites 01/02, 312), and the closure sketches in the official
  "Gopher Way Non-Schematic" web map (modified 2026-09-20). Retrieved 2026-12-03T05:43Z
  (`manifest.sourceRetrievedAt`).
- The official web map's own layer descriptions are used as given: a floor-name change means
  "Taking elevator not required, route continues on same level"; a different-level line is a
  "Portion of Route On Different Level (Floorplan of that level not shown)".

Every record has `source`, `sourceLayer`, `sourceObjectId` (the original `OBJECTID`),
`sourceUrl`, `sourceUpdatedAt` and `convertedAt`.

**Connections: official / inferred / unknown**

| Edge kind             | Count | Confidence | Basis                                                               |
| --------------------- | ----: | ---------- | ------------------------------------------------------------------- |
| `gopher-way` piece    |   211 | `official` | the official route line itself                                      |
| `building-connection` |    46 | `inferred` | two buildings' line ends are **the same digitized vertex** with the same floor code (44), or a gap under 5 m joined by project rule (2) |
| `floor-transition`    |    60 | `inferred` | floor code changes at a shared vertex, official floor-name-change point within 5 m |
| `elevator`            |   114 | `inferred` | route point within 3 m of an official elevator point (line cut at the closest point if needed) |
| `elevator` (all floors) | 218 | `inferred` | elevator to the nearest route node within 100 m on the other floors of its building (straight schematic line, project rule) |
| `stairs` (all floors) |    69 | `inferred` | stairs to the nearest route node within 100 m on every floor of its building (straight schematic line, project rule, `accessible: false`) |
| `hallway` (same building) | 12 | `inferred` | disconnected parts on the same floor of one building, joined at their closest pair of nodes (straight schematic line) |
| `floor-transition` (same building) | 4 | `inferred` | parts on different floors of one building, joined through 2 same-building transition nodes |
| `floor-transition`    |    16 | `inferred` | floor code changes between buildings with no floor-name-change point, elevator or stairs nearby: 8 transition nodes, walked as connected by project rule |
| `floor-transition` (gaps) | 4 | `inferred` | gaps under 5 m between different floor codes, joined through 2 transition nodes (project rule) |
| `entrance-connection` |   390 | `inferred` | building entrance to the nearest route node on **every floor** of its building (straight schematic line, project rule) |
| `outdoor-connection`  |   593 | `inferred` | building entrance to the nearest outdoor way node within 40 m (200 m for buildings without an entrance; straight schematic line) |
| `outdoor` (`outdoor-network.json`) | 43,528 | `inferred` | OpenStreetMap ways, joined only at shared nodes |

No connection is `unknown` any more: the 16 placeholder floor transitions are `inferred` by
project rule and used for planning.

- Lines are joined only where their end coordinates are identical (or an end sits exactly on
  another line's vertex). Lines that only cross or come close are **not** joined. Exception
  (project rule): line ends of the indoor network less than 5 m apart that do not meet are joined
  (`edge:gap:*`, 4 of them, `manifest.counts.joinedGaps`), through a transition node when the floor
  codes differ.
- **Parts of one building count as connected, whatever the floor** (a project rule, not official
  data): the disconnected parts inside each building are joined at their closest pair of route
  nodes, same floor first; across floors through a `same-building` transition node (an estimated
  60 s to change floors), without saying whether by stairs or elevator. These edges carry
  `sameBuilding: true` and `schematicGeometry: true`.
- Nodes are per building and floor; a floor change must go through an elevator, stairs or a
  transition node, and the validator checks this.
- Different-level lines are never turned into elevators, and floor numbers are never used to
  infer an elevator.
- The indoor network alone falls into 8 disconnected parts after joining the gaps; with the
  outdoor ways everything is connected.

**Outdoor ways (OpenStreetMap)**

- The outdoor network comes from OpenStreetMap (Overpass API, © OpenStreetMap contributors, ODbL
  1.0). `npm run data:routing:osm` fetches every `highway=*` way and `entrance=*` node in the map
  box (south 44.958, west -93.262, north 44.996, east -93.16) to `data/sources/osm/ways.json` (not
  in the package) and records the OSM data time (`manifest.outdoorSource.osmBase`). Parts outside
  the box are cut off.
- Roads people cannot walk on are left out: `motorway`, `trunk` and their links, plus roads under
  construction, proposed or abandoned (`manifest.outdoorSource.excludedHighway`).
- The result is 29,490 outdoor nodes and 43,528 outdoor edges (footways 21,529, service roads
  10,000, residential streets 4,704, steps 331, …), stored compactly in `outdoor-network.json`
  (about 2.8 MB, 1 MB gzipped). `parseRouteData()` expands it into ordinary nodes
  (`osm:<OSM node id>`) and edges (`edge:osm:<way id>/<piece>`, `mode: 'outdoor'`).
- Ways join only at nodes they share in OSM, never because they cross or come close
  (`connectionConfidence: 'inferred'`).
- **Outdoor ways have no restrictions** (a project rule, not official or OSM data): every outdoor
  edge has `status: 'open'` with the rule in `statusSource`, `requiresCard: false` and
  `direction: 'both'`. The one physical fact kept is that steps (`highway=steps`) are not
  wheelchair-accessible (`accessible: false`); everything else is `accessible: true`. Weather,
  construction and traffic are not considered. The planner does not apply
  `allowInferredConnections` or `inferredPenaltySeconds` to outdoor edges; `accessibleOnly` or
  `allowStairs: false` avoids steps.
- Indoor and outdoor networks meet only at building entrances: official accessible exterior
  entrances (not the interior building-to-building points) and OSM `entrance=*` nodes (not
  `emergency`, `exit`, `staircase` or `no`; within 2 m of an official entrance counts as a
  duplicate), on or within 3 m of the footprint of a building with Gopher Way nodes. Each entrance
  becomes an `entrance` node with two straight schematic edges:
  - `outdoor-connection` to the nearest outdoor way node within 40 m, outdoor and `open`;
  - `entrance-connection` to the nearest route node on **every floor** of the building (project
    rule: an entrance leads to every floor, in and out), `status: 'open'`, `direction: 'both'`,
    `requiresCard: false`; `accessible` is `false` for an inaccessible entrance, otherwise
    `unknown`. The entrance's own floor is not in the data: the nearest floor counts as its level
    (`entranceLevel: true`) and the links to other floors add an estimated floor change inside the
    building (120 s), so a door is never a shortcut between floors; the planners also never go
    from inside a building through an entrance straight to another floor.
- Entrances may now sit on any campus building footprint (within 3 m; a Gopher Way building wins
  when several are near). Only entrances of Gopher Way buildings get an `entrance-connection`.
  Entrance nodes carry `buildingName` and `gopherWay`.
- Of 1,165 candidate entrances, 472 become entrance nodes (7 have no outdoor way within 40 m and
  are dropped): 239 belong to Gopher Way buildings and link to the indoor route, 233 belong to
  buildings without the Gopher Way and link only to outdoor ways, so the hybrid planner can start
  or end there.
- **Buildings without an entrance** (project rule): an entrance node
  `entrance:building:<building id>` (`synthetic: true`, named "Building (no mapped entrance)") is
  placed where the footprint is closest to an outdoor way (within 200 m) and linked to it; for a
  Gopher Way building it also links to every floor. There are 121, including the 10 Gopher Way
  buildings that had no entrance, so all 88 Gopher Way buildings can now be reached from outside.
  The 10 campus buildings outside the map box (such as Jones UROC and the VA hospital) have no
  outdoor way within 200 m and are left out.
- `buildings.json` lists the 304 buildings with Gopher Way nodes or entrances: `id`
  (`<site>-<building>` or `name:<label>`), `name`, `site`, `gopherWay`, `labelPoint` (centre of the
  footprint's box, **for display and search only, never a route end**), `entranceNodeIds` and the
  provenance fields. A building endpoint resolves to its route nodes (Gopher Way buildings) or its
  entrances (other buildings), never to its centre.

**Access points and vertical connectors**

- Accessible entrances are official points (`locationConfidence: 'official'`, `accessible:
  true`). The 142 with `Interior_BldgToBldg_Connection = Yes` are `route-connection`, the other
  322 `building-entrance`. The building is inferred from the official footprint containing the
  point or within 3 m; the floor is always `unknown`.
- `connectedNodeId` is set only when a route node lies within 5 m (`inferred`; 93 points).
  `connectsToGopherWay` is only ever `true` or `unknown`, never `false`.
- No official layer has Gopher Way entrances or non-accessible entrances, so there are no
  `gopher-way-entrance` or `building-exit` records.
- `GOPHER_WAY_LEVEL_CONNECTIONS` comes from a schematic layer the current official map no longer
  shows; `GW_LEVEL` is a level label, not a floor code. Marked `approximate` and for review.
- Elevators: 138 Gopher Way elevators (points of one building within 4 m merged), 137 attached to
  the network, 42 matched within 6 m to an elevator on the accessibility map (`accessible: true`;
  the rest `unknown`). Of another 176 accessibility-map elevators / chair lifts, 82 in buildings with
  route nodes are attached and 94 are listed with their location only. By project rule an elevator
  serves every floor of its building (`floorsConfidence: 'inferred'`); the floors it really serves
  are not in the data.
- Floor-name changes: 36, `requiresVerticalMovement: false`, 30 attached to the network.
- Stairs: the official layer only has stair linework, not the floors stairs join. The 51 clusters
  within 10 m of a route are kept (`approximate`); by project rule they are usable, serve every
  floor of their building and are attached. Stairs are always `accessible: false`.

**Segment attributes**

- `accessible`: `false` for the 6 segments within 2 m of an official non-ADA connection point,
  `unknown` for the other 142. Overlap with official accessible tunnel/skyway/ramp lines is
  recorded (`structure`) but never makes a whole segment accessible.
- `requiresCard`, `accessRestriction`: no source has them; all `unknown` (entrance links are
  `requiresCard: false` by project rule). `direction` is `both` everywhere by project rule, and edge
  `bidirectional` is `true`.
- `environment`: `indoor` (`inferred`) for lines drawn on a building floor plan; `unknown` for the
  9 in parking structures. `structure`: tunnel 10, skyway 2, ramp 1, otherwise `unknown`.
- Times are project estimates (`estimated: true`): walking 1.2 m/s, stairs 0.6 m/s (a fixed 30 s
  per floor for stairs linked by rule), elevator a fixed 45 s, floor-name change 5 s. They are not official figures.

**Route status**

- No live status is used (project rule): every segment, link, elevator and access point is
  `open`, with the rule in `statusSource` / `source`; the validator rejects `open` without a source.
- The two temporary closure areas drawn on the official web map (Morrill, Magrath, "This segment of
  the Gopher Way is temporarily closed.") no longer affect routes; they are noted in the segments'
  `officialClosureNote` and in `note` of `route-status.json`.
- For real status, a route status provider (`createRemoteRouteStatusProvider` and friends) can
  override it before planning.

**Fields that must not back safety or accessibility promises**

- every `inferred` or `unknown` connection, every estimated time, `environment` and `structure`;
- `accessible: 'unknown'` does not mean step-free (the planner treats it as passable by default,
  a project rule); `accessible: true` only means the official layer
  lists that entrance or elevator as accessible, not the route around it;
- `open` is a project rule, not a statement that a place is open now; check the official building
  pages for hours, door access and U Card requirements;
- entrances with `synthetic: true` are not real doors, only the point of the building closest to a
  way.

Hybrid routes are no safety or accessibility promise either: short outdoor connectors use
OpenStreetMap ways and straight schematic entrance links, and legs from an external provider
(`source: 'external'`) are that service's responsibility; this package only checks that their
geometry and length are plausible.

The data is fit for developing and testing a route planner, not for real navigation promises.
"Everything open, both ways, entrances to every floor, gaps joined, elevators and stairs to every
floor, unknown accessibility passable" are project rules, not facts on
the ground. `checkEdge()` in `graph.ts` still avoids `closed` and `restricted` connections (for
example when a status provider supplies them).

### Base map

Tiles come from OpenStreetMap, © OpenStreetMap contributors, under the ODbL. The outdoor network
in the routing data (`outdoor-network.json`) also comes from OpenStreetMap and is a derived
database under the ODbL: keep the attribution and the share-alike terms when redistributing it. Follow the
[OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/); a high-traffic
public deployment should use its own or a commercial tile service.
