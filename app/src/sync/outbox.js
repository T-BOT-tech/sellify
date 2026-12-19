// Phase 10.7 / P0-04 — durable offline outbox.
// The existing outbox remains the single local persistence authority for
// offline work. It carries both domain events and canonical API commands;
// command delivery never becomes a second business-data authority.
import { STORAGE_KEYS } from '../constants.js';
import { config, outboxEvents, setOutboxEvents } from '../state.js';
import { saveJSON } from '../storage/json.js';
import { idbUpdateAndSet, isIdbUnavailable } from '../storage/idb.js';
import { authHeaders } from '../auth/tenant.js';
import {
  appendOutboxRecoveryOperations,
  getOutboxIndexedDbBaseline,
  getOutboxRecoveryBaseline,
  initializeOutboxRecoveryBaseline,
  mergeOutboxSnapshots,
  resetOutboxIndexedDbBaseline,
  resetOutboxRecoveryBaseline,
  sameOutboxSnapshot,
  OUTBOX_RECOVERY_COMMIT_KEY,
  withOutboxPersistenceLock,
  writeOutboxRecoveryJournal,
} from './outbox-recovery-journal.js';

// Capture this tab's starting point so persistence can distinguish local
// mutations from entries added/updated/removed by another tab.
initializeOutboxRecoveryBaseline();

// Keep already-open tabs current when another tab commits a recovery-journal
// snapshot. Merge against this tab's last observed baseline so local pending
// additions and edits survive; never replace the whole in-memory queue with a
// potentially stale shared snapshot. The next normal persist still commits the
// reconciled result through the existing IndexedDB authority.
let lastObservedSharedOutboxSnapshot = getOutboxRecoveryBaseline() || outboxEvents;

// Keep this observation baseline separate from the persistence journal's
// baseline. Updating the latter during an in-flight write can make that write's
// captured local snapshot look like it deleted events added by another tab.
if (typeof globalThis.addEventListener === 'function') {
  globalThis.addEventListener('storage', event => {
    if (event.key !== 'sellify.outbox.recovery.v1' || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue);
      const sharedEvents = Array.isArray(parsed)
        ? parsed
        : parsed?.version === 1 && Array.isArray(parsed.events) ? parsed.events : null;
      if (!sharedEvents) return;
      const reconciled = mergeOutboxSnapshots(lastObservedSharedOutboxSnapshot, outboxEvents, sharedEvents);
      lastObservedSharedOutboxSnapshot = sharedEvents;
      setOutboxEvents(reconciled);
    } catch (error) {
      console.error('Outbox cross-tab snapshot reconciliation failed', error);
    }
  });
}

function persist() {
  // Web Locks serialize the full journal + IndexedDB sequence where available.
  // Without Web Locks, perform the localStorage journal read/merge/write from
  // inside the IndexedDB readwrite updater. IndexedDB serializes those updater
  // callbacks across tabs, preventing simultaneous journal read/modify/write
  // from dropping journal-only events.
  return withOutboxPersistenceLock(hasCrossTabLock => {
    if (isIdbUnavailable()) {
      if (hasCrossTabLock) {
        const journalWrite = writeOutboxRecoveryJournal(outboxEvents, { onMerged: merged => setOutboxEvents(merged) });
        if (journalWrite.written !== true) {
          try {
            appendOutboxRecoveryOperations(outboxEvents);
          } catch (error) {
            console.error('Append-only outbox fallback failed; the local snapshot is only best-effort', error);
          }
        }
      } else {
        try {
          appendOutboxRecoveryOperations(outboxEvents);
        } catch (error) {
          console.error('Append-only outbox fallback failed; the local snapshot is only best-effort', error);
        }
      }
      saveJSON(STORAGE_KEYS.outboxEvents, outboxEvents);
      return;
    }

    // Capture nested payloads too: the transaction's merge ancestor must not
    // alias mutable event data that changes while the IDB request is pending.
    const localEvents = JSON.parse(JSON.stringify(outboxEvents));
    const indexedDbBaseline = getOutboxIndexedDbBaseline() || localEvents;
    let journalWrite = null;
    let journalSnapshot = localEvents;
    return idbUpdateAndSet(STORAGE_KEYS.outboxEvents, storedEvents => {
      // This updater runs after the transaction has acquired its readwrite
      // serialization point. Keep the localStorage read/merge/write here so
      // tabs without Web Locks cannot race the shared journal replacement.
      journalWrite = writeOutboxRecoveryJournal(localEvents, {
        onMerged: merged => {
          journalSnapshot = merged;
          setOutboxEvents(merged);
        },
      });
      // A successful read gives us the merged candidate even if localStorage
      // replacement failed. Commit that candidate with the marker so the old
      // journal is only considered consumed after its operations reach IDB.
      // If the shared journal could not be read, abort rather than committing
      // a marker that might incorrectly supersede unknown recovery data.
      if (journalWrite.readSucceeded !== true) {
        throw new Error('Cannot safely commit outbox while recovery journal is unreadable');
      }
      journalSnapshot = journalWrite.snapshot;
      // Include journal-only recoveries in the IDB write. A prior journal may
      // contain work whose transaction was interrupted; marking this attempt
      // committed without carrying that work into IDB would make hydration
      // treat the journal as already consumed and lose those entries on restart.
      return mergeOutboxSnapshots(indexedDbBaseline, journalSnapshot, Array.isArray(storedEvents) ? storedEvents : []);
    }, OUTBOX_RECOVERY_COMMIT_KEY, () => ({
      version: 1,
      attemptId: journalWrite.attemptId,
      previousSnapshotId: journalWrite.previousSnapshotId,
      journalWritten: journalWrite.written,
    })).then(merged => {
      resetOutboxIndexedDbBaseline(merged);
      resetOutboxRecoveryBaseline(merged);
      // Don't replace newer in-memory mutations that happened while this
      // transaction was pending; the next queued persist will reconcile them.
      if (sameOutboxSnapshot(outboxEvents, localEvents)) {
        setOutboxEvents(merged);
      }
    }).catch(error => {
      console.error('Atomic IndexedDB outbox update failed; falling back to saveJSON', error);
      // If the transaction failed before its updater ran, still attempt to
      // preserve the pending work in the recovery journal. A journal written
      // by an aborted transaction remains recoverable on next hydration.
      if (!journalWrite) {
        journalWrite = writeOutboxRecoveryJournal(outboxEvents, {
          onMerged: mergedEvents => setOutboxEvents(mergedEvents),
        });
      }
      // If the transaction did not commit and the journal was not replaced,
      // preserve this tab's delta as append-only recovery operations. This
      // composes with the old journal on restart instead of relying on a
      // best-effort replacement of the shared snapshot.
      if (journalWrite?.written !== true) {
        try {
          appendOutboxRecoveryOperations(outboxEvents);
        } catch (recoveryError) {
          console.error('Append-only outbox recovery after failed persistence was unsuccessful', recoveryError);
        }
      }
      saveJSON(STORAGE_KEYS.outboxEvents, outboxEvents);
    });
  });
}

function commandHeaders(idempotencyKey) {
  return {
    'Content-Type': 'application/json',
    ...authHeaders(),
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
  };
}
function baseUrl() { return (config.syncUrl || window.location.origin).replace(/\/$/, ''); }

export function enqueueEvent(eventType, payload, { aggregateType = '', aggregateId = null, eventId = null, occurredAt = null } = {}) {
  if (!eventType || !payload || typeof payload !== 'object') return null;
  const id = String(eventId || `${eventType}:${Date.now()}:${crypto.randomUUID()}`);
  if (outboxEvents.some(e => e.eventId === id)) return outboxEvents.find(e => e.eventId === id);
  const tenantChatId = String(config.chatId || payload.tenantChatId || '');
  const event = { eventId: id, tenantChatId, eventType, aggregateType, aggregateId, payload, occurredAt: occurredAt || new Date().toISOString(), attempts: 0, status: 'pending' };
  setOutboxEvents([event, ...outboxEvents]);
  persist();
  return event;
}


export function enqueueCommand({ commandType, endpoint, method = 'POST', payload = {}, idempotencyKey, aggregateType = '', aggregateId = null } = {}) {
  if (!commandType || !endpoint || !idempotencyKey || !payload || typeof payload !== 'object') return null;
  const tenantChatId = String(config.chatId || '');
  const existing = outboxEvents.find(e => e.kind === 'command' && e.status !== 'dismissed' && e.tenantChatId === tenantChatId && e.idempotencyKey === String(idempotencyKey));
  if (existing) return existing;
  const command = {
    kind: 'command',
    tenantChatId,
    eventId: `command:${commandType}:${crypto.randomUUID()}`,
    commandType,
    endpoint,
    method,
    payload,
    idempotencyKey: String(idempotencyKey),
    aggregateType,
    aggregateId,
    occurredAt: new Date().toISOString(),
    attempts: 0,
    status: 'pending',
    lastError: null,
    lastAttemptAt: null,
  };
  setOutboxEvents([command, ...outboxEvents]);
  persist();
  return command;
}

export function getPendingCommands(commandType = '') {
  return outboxEvents.filter(event => event.kind === 'command' && event.status === 'pending' && (!commandType || event.commandType === commandType));
}

export function getFailedCommands(commandType = '') {
  return outboxEvents.filter(event => event.kind === 'command' && event.status === 'failed' && (!commandType || event.commandType === commandType));
}

async function flushCommand(command) {
  const response = await fetch(`${baseUrl()}${command.endpoint}`, {
    method: command.method || 'POST',
    headers: commandHeaders(command.idempotencyKey),
    body: JSON.stringify(command.payload || {}),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body?.error?.message || `Command failed (${response.status})`);
    error.status = response.status;
    error.code = body?.error?.code;
    throw error;
  }
  return body;
}

export async function flushCommandOutbox(commandType = '') {
  if (!config.chatId || !config.sessionToken || !navigator.onLine) {
    return { processed: 0, pending: getPendingCommands(commandType).length, failed: getFailedCommands(commandType).length, skipped: true };
  }
  // Never replay a command under a different tenant's active session.
  // Legacy commands without an explicit tenant binding remain queued for
  // deliberate recovery; they are not silently reassigned.
  const activeTenant = String(config.chatId);
  const pending = getPendingCommands(commandType).filter(command => command.tenantChatId === activeTenant).slice(0, 50);
  let processed = 0;
  let failed = 0;
  for (const command of pending) {
    try {
      await flushCommand(command);
      setOutboxEvents(outboxEvents.filter(event => event.eventId !== command.eventId));
      await persist();
      processed += 1;
    } catch (error) {
      const retryable = !error.status || error.status === 408 || error.status === 429 || error.status >= 500;
      setOutboxEvents(outboxEvents.map(event => event.eventId === command.eventId ? {
        ...event,
        status: retryable ? 'pending' : 'failed',
        attempts: (event.attempts || 0) + 1,
        lastAttemptAt: Date.now(),
        lastError: error.message,
      } : event));
      await persist();
      failed += 1;
    }
  }
  return { processed, pending: getPendingCommands(commandType).length, failed: getFailedCommands(commandType).length, attemptedFailures: failed };
}

export function retryCommand(eventId) {
  const existing = outboxEvents.find(event => event.eventId === String(eventId) && event.kind === 'command');
  if (!existing) return null;
  const next = outboxEvents.map(event => event.eventId === existing.eventId ? { ...event, status: 'pending', lastError: null } : event);
  setOutboxEvents(next);
  persist();
  return next.find(event => event.eventId === existing.eventId);
}

export function dismissFailedCommand(eventId) {
  const existing = outboxEvents.find(event =>
    event.eventId === String(eventId) && event.kind === 'command' && event.status === 'failed'
  );
  if (!existing) return null;
  const next = outboxEvents.map(event => event.eventId === existing.eventId
    ? { ...event, status: 'dismissed', dismissedAt: new Date().toISOString() }
    : event);
  setOutboxEvents(next);
  persist();
  return next.find(event => event.eventId === existing.eventId);
}

export async function flushOutbox() {
  const commandResult = await flushCommandOutbox();
  if (!config.chatId || !config.sessionToken || !navigator.onLine || !outboxEvents.length) {
    return { ...commandResult, processed: commandResult.processed || 0, pending: commandResult.pending ?? outboxEvents.length };
  }
  // Bind replay to the tenant that enqueued the event. Unscoped legacy
  // events are retained but fail closed until their original tenant can be
  // established; switching tenants must never implicitly reassign them.
  const activeTenant = String(config.chatId);
  const pending = outboxEvents.filter(e => !e.kind && e.status !== 'synced' && e.status !== 'rejected'
    && String(e.tenantChatId || e.payload?.tenantChatId || '') === activeTenant).slice(0, 100);
  if (!pending.length) {
    const retainedPending = outboxEvents.filter(event => event.status !== 'synced' && event.status !== 'rejected').length;
    return { processed: commandResult.processed || 0, pending: retainedPending, skipped: true };
  }
  try {
    const res = await fetch(`${baseUrl()}/events/${encodeURIComponent(config.chatId)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ events: pending }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Event sync failed (${res.status})`);
    const resultMap = new Map((data.results || []).map(r => [String(r.eventId), r]));
    const next = outboxEvents.map(event => {
      const result = resultMap.get(String(event.eventId));
      if (!result) return event;
      return { ...event, status: result.status === 'processed' ? 'synced' : 'rejected', syncError: result.error || null, attempts: (event.attempts || 0) + 1, lastAttemptAt: Date.now() };
    }).filter(event => event.status !== 'synced');
    const processed = outboxEvents.length - next.length;
    setOutboxEvents(next);
    persist();
    return { processed: processed + (commandResult.processed || 0), pending: next.length + (commandResult.pending || 0) };
  } catch (error) {
    setOutboxEvents(outboxEvents.map(event => pending.some(p => p.eventId === event.eventId) ? { ...event, attempts: (event.attempts || 0) + 1, lastAttemptAt: Date.now(), lastError: error.message } : event));
    persist();
    return { processed: commandResult.processed || 0, pending: outboxEvents.length, error: error.message };
  }
}
