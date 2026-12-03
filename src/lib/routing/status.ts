// Route status: reading the bundled snapshot, applying statuses from a provider, and
// local / remote / fallback status providers.
import { buildRouteGraph, type RouteGraph } from './graph.js';
import type { RemoteProviderOptions, RouteStatusProvider } from './hybrid-types.js';
import { callRemote } from './remote.js';
import type { RouteEdge, RouteStatus, RouteStatusValue } from './types.js';

/** Status of a segment (`routes:<OBJECTID>`), connector or access point, if any is recorded. */
export function getRouteStatus(graph: RouteGraph, targetId: string): RouteStatus | undefined {
	return graph.statusByTarget.get(targetId);
}

/** When the status data was last updated and whether it is older than the manifest allows. */
export function getRouteStatusFreshness(
	graph: RouteGraph,
	now: Date = new Date()
): { updatedAt: string | null; staleAfterSeconds: number | null; stale: boolean } {
	const times = graph.routeStatus.map((s) => Date.parse(s.updatedAt)).filter((t) => Number.isFinite(t));
	const retrieved = Date.parse(graph.manifest.sourceRetrievedAt ?? graph.manifest.generatedAt);
	const latest = Math.max(retrieved, ...times);
	const staleAfter = graph.manifest.staleAfterSeconds ?? null;
	return {
		updatedAt: Number.isFinite(latest) ? new Date(latest).toISOString() : null,
		staleAfterSeconds: staleAfter,
		stale: staleAfter !== null && Number.isFinite(retrieved) ? now.getTime() - retrieved > staleAfter * 1000 : false
	};
}

/**
 * Returns a new graph with `statuses` applied on top of the bundled ones. A segment
 * status changes all its edges; an access point status changes the links of its
 * entrance node; a vertical connector status changes the edges through its nodes.
 */
export function applyRouteStatuses(graph: RouteGraph, statuses: RouteStatus[]): RouteGraph {
	if (!statuses.length) return graph;
	const bySegment = new Map<string, RouteStatus>();
	const byNode = new Map<string, RouteStatus>();
	for (const status of statuses) {
		if (status.targetType === 'segment') bySegment.set(status.segmentId ?? status.targetId, status);
		else if (status.targetType === 'access-point') {
			const node = graph.nodes.find((n) => n.type === 'entrance' && n.accessPointId === status.targetId);
			const pointNode = graph.accessPointById.get(status.targetId)?.properties.graphNodeId;
			for (const id of [node?.id, pointNode]) if (id) byNode.set(id, status);
		} else if (status.targetType === 'vertical-connector') {
			for (const id of graph.connectorById.get(status.targetId)?.properties.nodeIds ?? []) byNode.set(id, status);
		}
	}
	const withStatus = (edge: RouteEdge, value: RouteStatusValue): RouteEdge => ({
		...edge,
		status: value,
		temporarilyClosed: value === 'closed',
		statusSource: 'route status provider'
	});
	const edges = graph.edges.map((edge) => {
		const segment = edge.segmentId ? bySegment.get(edge.segmentId) : undefined;
		if (segment) return withStatus(edge, segment.status);
		const node = byNode.get(edge.from) ?? byNode.get(edge.to);
		if (node && !(edge.mode === 'outdoor')) return withStatus(edge, node.status);
		return edge;
	});
	const replaced = new Set(statuses.map((s) => s.targetId));
	return buildRouteGraph({
		...graph,
		edges,
		routeStatus: [...graph.routeStatus.filter((s) => !replaced.has(s.targetId)), ...statuses]
	});
}

/** Serves the bundled status snapshot. */
export function createLocalRouteStatusProvider(graph: RouteGraph): RouteStatusProvider {
	return {
		id: 'local-snapshot',
		async getStatuses(options = {}) {
			return graph.routeStatus.filter((status) => {
				if (options.segmentIds && !options.segmentIds.includes(status.targetId)) return false;
				if (options.buildingId) {
					const attributes = graph.attributesBySegment.get(status.targetId);
					if (attributes?.buildingId !== options.buildingId) return false;
				}
				return true;
			});
		}
	};
}

/** Reads statuses from a service; `responseMapper` turns its JSON into `RouteStatus[]`. */
export function createRemoteRouteStatusProvider(
	options: RemoteProviderOptions<{ buildingId?: string; segmentIds?: string[] }, RouteStatus[]>
): RouteStatusProvider {
	return {
		id: options.providerId,
		async getStatuses(request = {}) {
			const statuses = await callRemote(options, request);
			if (!Array.isArray(statuses)) throw new Error(`${options.providerId}: responseMapper must return an array`);
			for (const status of statuses) {
				if (!status.updatedAt) throw new Error(`${options.providerId}: status for ${status.targetId} has no updatedAt`);
			}
			return statuses.map((status) => ({ ...status, source: status.source || options.providerId }));
		}
	};
}

/** Tries each provider in order and returns the first answer. */
export function createFallbackRouteStatusProvider(providers: RouteStatusProvider[]): RouteStatusProvider {
	return {
		id: providers.map((p) => p.id).join('>'),
		async getStatuses(options) {
			const errors: string[] = [];
			for (const provider of providers) {
				try {
					return await provider.getStatuses(options);
				} catch (error) {
					errors.push(`${provider.id}: ${(error as Error).message}`);
				}
			}
			throw new Error(`no route status provider answered (${errors.join('; ')})`);
		}
	};
}
