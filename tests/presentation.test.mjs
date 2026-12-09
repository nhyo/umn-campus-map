// Text and colour overrides of CampusMap (src/lib/presentation.ts).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	CAMPUS_MAP_LABELS_ZH_CN,
	DEFAULT_LABELS,
	DEFAULT_THEME,
	escapeHtml,
	resolveLabels,
	resolveTheme
} from '../src/lib/presentation.ts';

describe('resolveLabels', () => {
	it('keeps the English text without overrides', () => {
		assert.equal(resolveLabels(), DEFAULT_LABELS);
		assert.equal(resolveLabels(null).zoomIn, 'Zoom in');
	});

	it('fills a partial override in, nested maps included', () => {
		const labels = resolveLabels({ zoomIn: 'Plus', routeModes: { stairs: 'Treppe' } });
		assert.equal(labels.zoomIn, 'Plus');
		assert.equal(labels.zoomOut, 'Zoom out');
		assert.equal(labels.routeModes.stairs, 'Treppe');
		assert.equal(labels.routeModes.elevator, 'Elevator');
		assert.equal(labels.transitions.elevator, 'Elevator');
	});

	it('has every key in the Chinese pack', () => {
		for (const key of Object.keys(DEFAULT_LABELS)) {
			assert.ok(key in CAMPUS_MAP_LABELS_ZH_CN, key);
		}
		for (const group of ['routeModes', 'transitions']) {
			assert.deepEqual(
				Object.keys(CAMPUS_MAP_LABELS_ZH_CN[group]).sort(),
				Object.keys(DEFAULT_LABELS[group]).sort()
			);
		}
		assert.equal(CAMPUS_MAP_LABELS_ZH_CN.routeSummary(988, 12), '988 米 · 约 12 分钟');
	});
});

describe('resolveTheme', () => {
	it('keeps maroon and gold without overrides', () => {
		assert.equal(resolveTheme(), DEFAULT_THEME);
		assert.equal(DEFAULT_THEME.primary, '#7a0019');
	});

	it('uses a new primary for Gopher Way routes unless they are set', () => {
		const theme = resolveTheme({ primary: '#003366' });
		assert.equal(theme.routeModes['gopher-way'], '#003366');
		assert.equal(theme.routeModes.stairs, DEFAULT_THEME.routeModes.stairs);
		assert.equal(theme.accent, DEFAULT_THEME.accent);
		const own = resolveTheme({ primary: '#003366', routeModes: { 'gopher-way': '#990000' } });
		assert.equal(own.routeModes['gopher-way'], '#990000');
	});
});

describe('escapeHtml', () => {
	it('escapes markup in labels and place names', () => {
		assert.equal(escapeHtml(`<b>"A" & 'B'</b>`), '&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;');
	});
});
