// Links to a planned route.
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { formatRouteLink, parseRouteLink } from '../src/site/map/route-link.ts';

it('reads back what it wrote', () => {
	for (const link of [
		{ from: { buildingId: '01-050' }, to: { buildingId: '01-165', floor: '0B' } },
		{ from: { lat: 44.97321, lng: -93.23456 }, to: { buildingId: 'way/12&3 北楼' }, stepFree: true },
		{ from: { buildingId: 'a' }, to: { buildingId: 'b' }, avoidStairs: true, outdoors: true, maxWalk: 500 }
	]) {
		assert.deepEqual(parseRouteLink(formatRouteLink(link)), link);
	}
	assert.equal(formatRouteLink({ from: { lat: 44.973214, lng: -93.234561 }, to: { buildingId: '01-050' } }), '#from=@44.97321,-93.23456&to=01-050');
});

it('leaves other addresses alone and drops places it cannot read', () => {
	assert.equal(parseRouteLink(''), null);
	assert.equal(parseRouteLink('#legend'), null);
	assert.deepEqual(parseRouteLink('#to=01-050'), { to: { buildingId: '01-050' } });
	assert.deepEqual(parseRouteLink('#from=@91,0&to=@x,y&maxWalk=abc'), {});
});
