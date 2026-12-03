import { BUILDING_INFO_META, BUILDING_INFO_RECORDS } from './data/building-info.js';
import type { CampusBuildingInfo } from './types.js';

export type { CampusBuildingAddress, CampusBuildingInfo } from './types.js';

/**
 * Basic information for every building in the bundled Gopher Way data, taken from
 * the University of Minnesota building layer behind campusmaps.umn.edu.
 *
 * ```ts
 * import { getBuildingInfo } from 'umn-campus-map/building-info';
 * getBuildingInfo('01-165')?.officialName; // 'Kenneth H Keller Hall'
 * ```
 */
export const buildingInfo: readonly CampusBuildingInfo[] = BUILDING_INFO_RECORDS;

/** Where and when the records were taken. */
export const buildingInfoSource: {
	readonly source: string;
	readonly retrievedAt: string;
	readonly buildingCount: number;
} = BUILDING_INFO_META;

const byId = new Map(BUILDING_INFO_RECORDS.map((record) => [record.id, record]));

/** Looks up a building by its `<site>-<building>` code (`CampusBuilding.code`). */
export function getBuildingInfo(id: string | null | undefined): CampusBuildingInfo | undefined {
	return id ? byId.get(id) : undefined;
}

/** One-line address, for example `200 Union Street SE, Minneapolis, MN 55455`. */
export function formatAddress(info: CampusBuildingInfo | undefined): string | null {
	const address = info?.address;
	if (!address) return null;
	const state = address.state === 'Minnesota' ? 'MN' : address.state;
	const tail = [state, address.zip].filter(Boolean).join(' ');
	return [address.street, address.city, tail].filter(Boolean).join(', ');
}
