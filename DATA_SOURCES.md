# 数据来源与覆盖说明 / Data sources and coverage

[简体中文](#简体中文) | [English](#english)

## 简体中文

### 本仓库与发布包不含的内容

`umn-campus-map` 的源码和 `.tgz` 安装包都**不含** Gopher Way 数据。组件只接收四个 URL，
数据由使用它的应用自行提供。本地预览用的 `static/data/` 目录已被 git 忽略，也不会被打包。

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

### 验收用数据快照

本地验证使用 GopherGo 课程项目 `static/data/gopher-way/` 中的四个文件：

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

- 这份快照来自 GopherGo 课程项目。原始出处和使用条款需由数据提供方确认。在确认之前，
  不要把这些文件公开托管，也不要提交到公开仓库。
- 官方 Gopher Way 地图：
  [Gopher Way interactive map](https://experience.arcgis.com/experience/058494ed354142bb895e9639db34338b/)、
  [Gopher Way 使用说明](https://pts.umn.edu/walk-bike-and-scooter/getting-around/gopher-way)、
  [UMN Campus Maps](https://campusmaps.umn.edu/)。独立站不直接调用这些官方服务；如需改用，
  请先确认其服务条款是否允许第三方站点访问或转载。

### 公开独立站的数据配置

- 通过构建变量 `VITE_GOPHER_WAY_DATA_URL` 指定数据目录（见 `.env.example`）。
- 可以填写同源路径（如 `/data/gopher-way`，把文件放进部署产物的 `static/`），也可以填写允许
  跨域（CORS）的外部地址。
- 不配置时，独立站仍可浏览普通底图，并显示“数据未配置”和官方地图链接。
- 公开站点的 Gopher Way 模式需要在实际数据源上单独验证。

### 未提供的信息

开放时间、出入口、无障碍信息和步行时间在数据中没有可靠来源，独立站不显示，并引导用户
查看官方地图。

### 底图

底图瓦片来自 OpenStreetMap，© OpenStreetMap contributors，ODbL 许可。请遵守
[OSM 瓦片使用政策](https://operations.osmfoundation.org/policies/tiles/)；流量较大的公开部署应改用
自建或商业瓦片服务。

## English

### Not included in this repository or the package

Neither the source nor the `.tgz` package contains Gopher Way data. The component only takes
four URLs; the host app serves the files. The local preview folder `static/data/` is
git-ignored and never packed.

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

### Snapshot used for acceptance

Local checks use the four files in the GopherGo course project's `static/data/gopher-way/`
(feature counts and hashes in the table above). In that snapshot:

- 89 buildings in total; 62 lie in the current map area (Minneapolis campus) and are searchable.
- 27 more buildings (site `02`) lie outside the map area and are not listed by the site.
- 29 building floors in the map area have route lines but no outline or hallways.
- 2 buildings have no standard code and are matched by name: University of Minnesota Medical
  Ctr - Fairview and Graduate Hotel.
- **Keller Hall** (`01-165`): floor 4 has an outline, 13 hallway polygons and 1 route
  (`routes` OBJECTID 60); floor 2 has only 1 line in `different-level` (OBJECTID 5) and no floor
  plan.

### Origin and terms

- The snapshot comes from the GopherGo course project. Its original source and terms of use
  must be confirmed with the data provider. Until then, do not host these files publicly or
  commit them to a public repository.
- Official Gopher Way maps:
  [Gopher Way interactive map](https://experience.arcgis.com/experience/058494ed354142bb895e9639db34338b/),
  [Gopher Way guide](https://pts.umn.edu/walk-bike-and-scooter/getting-around/gopher-way),
  [UMN Campus Maps](https://campusmaps.umn.edu/). The site does not call these services
  directly; check their terms before using them from a third-party site.

### Data for a public site

- Set the data folder with the build variable `VITE_GOPHER_WAY_DATA_URL` (see `.env.example`).
- Use a same-origin path (such as `/data/gopher-way`, with the files in the deployed `static/`)
  or an external URL that allows CORS.
- Without it, the site still shows the base map, says that the data is not configured and links
  to the official maps.
- Gopher Way mode on a public site must be checked separately against the real data source.

### Not provided

Opening hours, entrances, accessibility details and walking times have no reliable source in
the data. The site does not show them and points to the official maps.

### Base map

Tiles come from OpenStreetMap, © OpenStreetMap contributors, under the ODbL. Follow the
[OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/); a high-traffic
public deployment should use its own or a commercial tile service.
