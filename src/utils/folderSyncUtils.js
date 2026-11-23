/**
 * src/utils/folderSyncUtils.js
 *
 * Pure helpers for File System Access API timeouts, handle health probes,
 * directory snapshot scanning, bounded writes/pruning, and persisted dirty-state tracking.
 */

import { formatLocalDate } from './dates.js'

export const SYNC_TIMEOUTS = {
  QUERY_PERMISSION_MS: 5000,
  PROBE_DIRECTORY_MS: 5000,
  REQUEST_PERMISSION_MS: 30000,
  FILE_OP_MS: 15000,
  LIST_BACKUPS_MS: 10000,
  PRUNE_MS: 10000
}

export const UNSYNCED_STORAGE_KEY = 'ct_has_unsynced_changes'

const LEGACY_BACKUP_FILENAME = 'classroom-tracker-live-backup.json'

/**
 * Error thrown when a File System Access API call exceeds its bounded timeout.
 */
export class SyncTimeoutError extends Error {
  constructor(operation = 'syncOperation', timeoutMs = 0) {
    super(`${operation} timed out after ${timeoutMs}ms`)
    this.name = 'SyncTimeoutError'
    this.code = 'SYNC_TIMEOUT'
    this.operation = operation
    this.timeoutMs = timeoutMs
  }
}

/**
 * Races an async operation against a timeout, always clearing the timer and
 * suppressing unhandled rejections if the underlying promise rejects late.
 *
 * @template T
 * @param {Promise<T>|T} promise
 * @param {number} timeoutMs
 * @param {string} [operation]
 * @returns {Promise<T>}
 */
export function withTimeout(promise, timeoutMs, operation = 'syncOperation') {
  const safePromise = Promise.resolve(promise)
  // Prevent unhandled rejection if the underlying FS call rejects after we time out
  safePromise.catch(() => {})

  const ms = Math.max(1, Number(timeoutMs) || 1)
  let timerId = null

  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(new SyncTimeoutError(operation, timeoutMs))
    }, ms)
  })

  return Promise.race([safePromise, timeoutPromise]).finally(() => {
    if (timerId !== null) {
      clearTimeout(timerId)
      timerId = null
    }
  })
}

/**
 * Classifies a sync/filesystem error into a normalized category.
 *
 * @param {unknown} err
 * @returns {'timeout' | 'permission-denied' | 'not-found' | 'error'}
 */
export function classifySyncError(err) {
  if (!err) return 'error'
  if (err.name === 'SyncTimeoutError' || err.code === 'SYNC_TIMEOUT') {
    return 'timeout'
  }
  if (err.name === 'NotAllowedError' || err.name === 'SecurityError') {
    return 'permission-denied'
  }
  if (err.name === 'NotFoundError') {
    return 'not-found'
  }
  return 'error'
}

/**
 * Builds a user-facing syncHealth status payload from a filesystem/sync error.
 *
 * @param {unknown} err
 * @param {string} [context]
 * @returns {{ status: 'stalled' | 'broken', reason: string, message: string }}
 */
export function buildSyncHealthFromError(err, context = 'sync') {
  const kind = classifySyncError(err)
  if (kind === 'timeout') {
    return {
      status: 'stalled',
      reason: 'timeout',
      message:
        "Local folder backup isn't responding — your recent changes are only saved in this browser. Re-select your sync folder (and verify OneDrive/Drive is running) to resume automatic backups."
    }
  }
  if (kind === 'not-found') {
    return {
      status: 'broken',
      reason: 'not-found',
      message:
        "Your linked sync folder couldn't be found (it may have been moved, renamed, or disconnected). Re-select your sync folder to resume automatic backups."
    }
  }
  if (kind === 'permission-denied') {
    return {
      status: 'broken',
      reason: 'permission-denied',
      message:
        'Access to your linked sync folder was blocked. Re-select your sync folder to resume automatic backups.'
    }
  }
  return {
    status: 'broken',
    reason: context === 'probe' ? 'probe-error' : 'error',
    message:
      'Local folder backup failed — your recent changes are only saved in this browser. Retry or re-select your sync folder.'
  }
}

/**
 * Reads the persisted dirty flag so pending unsynced edits survive page reloads.
 *
 * @param {Storage|null} [storage]
 * @returns {boolean}
 */
export function readPersistedUnsynced(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage || typeof storage.getItem !== 'function') return false
  try {
    return storage.getItem(UNSYNCED_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Persists or clears the dirty flag in storage.
 *
 * @param {boolean} isDirty
 * @param {Storage|null} [storage]
 * @returns {boolean}
 */
export function writePersistedUnsynced(
  isDirty,
  storage = typeof localStorage !== 'undefined' ? localStorage : null
) {
  if (!storage) return false
  try {
    if (isDirty) {
      if (typeof storage.setItem === 'function') {
        storage.setItem(UNSYNCED_STORAGE_KEY, '1')
      }
    } else if (typeof storage.removeItem === 'function') {
      storage.removeItem(UNSYNCED_STORAGE_KEY)
    }
    return true
  } catch {
    return false
  }
}

function closeIteratorSafely(iter) {
  if (iter && typeof iter.return === 'function') {
    try {
      Promise.resolve(iter.return()).catch(() => {})
    } catch {
      // ignore iterator close errors
    }
  }
}

function createDeadlineChecker(totalMs, operation) {
  const startedAt = Date.now()
  return () => {
    const remaining = startedAt + totalMs - Date.now()
    if (remaining <= 0) {
      throw new SyncTimeoutError(operation, totalMs)
    }
    return remaining
  }
}

function validateHandleMethods(dirHandle, fileHandle) {
  if (dirHandle) {
    if (typeof dirHandle.getFileHandle !== 'function' || typeof dirHandle.values !== 'function') {
      return {
        valid: false,
        clearDirHandle: true,
        clearFileHandle: false,
        health: {
          status: 'broken',
          reason: 'invalid-handle',
          message:
            'Saved backup folder link is no longer valid. Re-select your sync folder to resume automatic backups.'
        }
      }
    }
  } else if (fileHandle) {
    if (typeof fileHandle.createWritable !== 'function') {
      return {
        valid: false,
        clearDirHandle: false,
        clearFileHandle: true,
        health: {
          status: 'broken',
          reason: 'invalid-handle',
          message:
            'Saved backup file link is no longer valid. Re-select your sync folder to resume automatic backups.'
        }
      }
    }
  }
  return { valid: true, clearDirHandle: false, clearFileHandle: false, health: null }
}

/**
 * Probes a saved FileSystemDirectoryHandle or FileSystemFileHandle with short
 * timeouts to detect stalled, revoked, moved, or invalid handles without prompting.
 *
 * @param {{ dirHandle?: any, fileHandle?: any }} [handles]
 * @param {typeof SYNC_TIMEOUTS} [timeouts]
 * @returns {Promise<{ status: 'unlinked'|'healthy'|'needs-permission'|'stalled'|'broken', reason: string|null, message: string }>}
 */
export async function probeBackupHandleHealth(
  { dirHandle = null, fileHandle = null } = {},
  timeouts = SYNC_TIMEOUTS
) {
  if (!dirHandle && !fileHandle) {
    return { status: 'unlinked', reason: null, message: '' }
  }

  const check = validateHandleMethods(dirHandle, fileHandle)
  if (!check.valid) {
    return check.health
  }

  const handle = dirHandle || fileHandle
  const queryTimeoutMs = timeouts.QUERY_PERMISSION_MS ?? SYNC_TIMEOUTS.QUERY_PERMISSION_MS
  const probeTimeoutMs = timeouts.PROBE_DIRECTORY_MS ?? SYNC_TIMEOUTS.PROBE_DIRECTORY_MS

  try {
    if (typeof handle.queryPermission === 'function') {
      const perm = await withTimeout(
        handle.queryPermission({ mode: 'readwrite' }),
        queryTimeoutMs,
        'queryPermission'
      )
      if (perm === 'prompt') {
        return {
          status: 'needs-permission',
          reason: 'permission-prompt',
          message: 'Folder backup permission needs confirmation to resume automatic saves.'
        }
      }
      if (perm === 'denied') {
        return {
          status: 'broken',
          reason: 'permission-denied',
          message: 'Access to your sync folder was denied. Re-select your sync folder to resume automatic backups.'
        }
      }
    }

    if (dirHandle) {
      const iter = dirHandle.values()
      try {
        await withTimeout(iter.next(), probeTimeoutMs, 'probeDirectory')
      } finally {
        closeIteratorSafely(iter)
      }
    } else if (fileHandle && typeof fileHandle.getFile === 'function') {
      await withTimeout(fileHandle.getFile(), probeTimeoutMs, 'probeFile')
    }

    return { status: 'healthy', reason: null, message: '' }
  } catch (err) {
    return buildSyncHealthFromError(err, 'probe')
  }
}

/**
 * Scans a linked backup directory with an overall bounded deadline and reports
 * both the detected snapshots and any permission/stall/error state.
 *
 * @param {any} dirHandle
 * @param {typeof SYNC_TIMEOUTS} [timeouts]
 * @returns {Promise<{ backups: Array<Object>, status: 'ok'|'unlinked'|'needs-permission'|'stalled'|'error', errorMessage: string|null }>}
 */
export async function scanDirectoryBackups(dirHandle, timeouts = SYNC_TIMEOUTS) {
  if (!dirHandle || typeof dirHandle.getFileHandle !== 'function' || typeof dirHandle.values !== 'function') {
    return { backups: [], status: 'unlinked', errorMessage: null }
  }

  const queryTimeoutMs = timeouts.QUERY_PERMISSION_MS ?? SYNC_TIMEOUTS.QUERY_PERMISSION_MS
  const listTimeoutMs = timeouts.LIST_BACKUPS_MS ?? SYNC_TIMEOUTS.LIST_BACKUPS_MS

  try {
    if (typeof dirHandle.queryPermission === 'function') {
      const perm = await withTimeout(
        dirHandle.queryPermission({ mode: 'read' }),
        queryTimeoutMs,
        'queryPermission'
      )
      if (perm === 'prompt') {
        return {
          backups: [],
          status: 'needs-permission',
          errorMessage:
            'Browser permission is required to view snapshots in this folder. Click "Allow Access & Sync" or "Change Sync Folder" to reconnect.'
        }
      }
      if (perm === 'denied') {
        return {
          backups: [],
          status: 'error',
          errorMessage:
            'Access to the linked backup folder was denied. Click "Change Sync Folder" to re-link it.'
        }
      }
    }

    const remainingMs = createDeadlineChecker(listTimeoutMs, 'scanDirectoryBackups')
    const backups = []
    const iter = dirHandle.values()

    try {
      while (true) {
        const step = await withTimeout(iter.next(), remainingMs(), 'scanDirectoryBackups.next')
        if (step.done) break
        const entry = step.value
        if (entry?.kind === 'file' && typeof entry.name === 'string' && entry.name.endsWith('.json')) {
          const isAuto = entry.name.startsWith('auto_')
          const isDaily = entry.name.startsWith('daily_')
          const isLegacy = entry.name === LEGACY_BACKUP_FILENAME

          if (isAuto || isDaily || isLegacy) {
            try {
              const file = await withTimeout(
                entry.getFile(),
                remainingMs(),
                `readBackupFile(${entry.name})`
              )
              backups.push({
                name: entry.name,
                type: isAuto ? 'auto' : (isDaily ? 'daily' : 'legacy'),
                size: file.size,
                lastModified: file.lastModified,
                lastModifiedISO: new Date(file.lastModified).toISOString()
              })
            } catch (err) {
              if (classifySyncError(err) === 'timeout') {
                throw err
              }
              console.warn(`Could not inspect backup file ${entry.name}:`, err)
            }
          }
        }
      }
    } finally {
      closeIteratorSafely(iter)
    }

    backups.sort((a, b) => b.lastModified - a.lastModified)
    return { backups, status: 'ok', errorMessage: null }
  } catch (err) {
    const kind = classifySyncError(err)
    if (kind === 'timeout') {
      return {
        backups: [],
        status: 'stalled',
        errorMessage:
          'Scanning the sync folder timed out. The folder handle may be stale or your cloud drive (OneDrive/Google Drive) may be paused or keeping files online-only. Click "Change Sync Folder" to re-select it.'
      }
    }
    if (kind === 'not-found') {
      return {
        backups: [],
        status: 'error',
        errorMessage:
          'The linked sync folder could not be found (it may have been moved, renamed, or disconnected). Click "Change Sync Folder" to re-link it.'
      }
    }
    if (kind === 'permission-denied') {
      return {
        backups: [],
        status: 'error',
        errorMessage:
          'Access to the linked backup folder was blocked. Click "Change Sync Folder" to re-link it.'
      }
    }
    return {
      backups: [],
      status: 'error',
      errorMessage: `Could not read snapshots from the linked folder (${err?.message || 'unknown error'}). Try clicking "Change Sync Folder" to re-link it.`
    }
  }
}

/**
 * Writes a JSON payload to a FileSystemFileHandle with per-step timeouts and
 * retry backoff for transient external file locks (e.g., OneDrive). Immediately
 * aborts retries on timeouts, permission errors, or missing handles/files.
 *
 * @param {any} fileHandle
 * @param {string} json
 * @param {{ maxAttempts?: number, fileOpMs?: number, retryDelayBaseMs?: number }} [options]
 * @returns {Promise<boolean>}
 */
export async function writeHandleWithRetry(
  fileHandle,
  json,
  {
    maxAttempts = 3,
    fileOpMs = SYNC_TIMEOUTS.FILE_OP_MS,
    retryDelayBaseMs = 500
  } = {}
) {
  let lastErr = null
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let writable = null
    try {
      writable = await withTimeout(fileHandle.createWritable(), fileOpMs, 'createWritable')
      await withTimeout(writable.write(json), fileOpMs, 'writable.write')
      await withTimeout(writable.close(), fileOpMs, 'writable.close')
      return true
    } catch (err) {
      lastErr = err
      if (writable && typeof writable.abort === 'function') {
        try {
          Promise.resolve(writable.abort()).catch(() => {})
        } catch {
          // ignore abort failure
        }
      }
      const kind = classifySyncError(err)
      if (kind === 'timeout' || kind === 'permission-denied' || kind === 'not-found') {
        throw err
      }
      console.warn(`Write attempt ${attempt} failed:`, err?.message)
      if (attempt < maxAttempts && retryDelayBaseMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, attempt * retryDelayBaseMs))
      }
    }
  }
  throw lastErr
}

/**
 * Retains the 10 most recent auto_ snapshots and daily_ snapshots at or after cutoffDateStr,
 * bounded by an overall deadline so stale handles never hang cleanup.
 *
 * @param {any} dirHandle
 * @param {string} cutoffDateStr - YYYY-MM-DD local date cutoff
 * @param {typeof SYNC_TIMEOUTS} [timeouts]
 * @returns {Promise<void>}
 */
export async function pruneSnapshotsInDirectory(dirHandle, cutoffDateStr, timeouts = SYNC_TIMEOUTS) {
  if (!dirHandle || typeof dirHandle.values !== 'function') return
  const pruneTimeoutMs = timeouts.PRUNE_MS ?? SYNC_TIMEOUTS.PRUNE_MS
  const remainingMs = createDeadlineChecker(pruneTimeoutMs, 'pruneSnapshotsInDirectory')
  const iter = dirHandle.values()

  try {
    const autoFiles = []
    const dailyFiles = []

    try {
      while (true) {
        const step = await withTimeout(iter.next(), remainingMs(), 'pruneSnapshots.next')
        if (step.done) break
        const entry = step.value
        if (entry?.kind === 'file' && typeof entry.name === 'string') {
          if (entry.name.startsWith('auto_') && entry.name.endsWith('.json')) {
            autoFiles.push(entry.name)
          } else if (entry.name.startsWith('daily_') && entry.name.endsWith('.json')) {
            dailyFiles.push(entry.name)
          }
        }
      }
    } finally {
      closeIteratorSafely(iter)
    }

    autoFiles.sort().reverse()
    if (autoFiles.length > 10) {
      const toRemove = autoFiles.slice(10)
      for (const name of toRemove) {
        try {
          await withTimeout(dirHandle.removeEntry(name), remainingMs(), `removeEntry(${name})`)
        } catch (err) {
          if (classifySyncError(err) === 'timeout') throw err
          console.warn(`Could not prune ${name}:`, err?.message)
        }
      }
    }

    for (const name of dailyFiles) {
      const datePart = name.replace(/^daily_/, '').replace(/\.json$/, '')
      if (datePart < cutoffDateStr) {
        try {
          await withTimeout(dirHandle.removeEntry(name), remainingMs(), `removeEntry(${name})`)
        } catch (err) {
          if (classifySyncError(err) === 'timeout') throw err
          console.warn(`Could not prune daily file ${name}:`, err?.message)
        }
      }
    }
  } catch (err) {
    console.warn('Pruning routine encountered an error:', err)
  }
}

/**
 * Verifies permissions and writes a backup snapshot into the linked directory or legacy file handle
 * with bounded timeouts and automatic retention pruning.
 *
 * @param {{
 *   dirHandle?: any,
 *   fileHandle?: any,
 *   allowPrompt?: boolean,
 *   getPayloadJson: () => Promise<string>,
 *   now?: Date,
 *   timeouts?: typeof SYNC_TIMEOUTS
 * }} params
 * @returns {Promise<{
 *   ok: boolean,
 *   nowISO?: string,
 *   clearDirHandle?: boolean,
 *   clearFileHandle?: boolean,
 *   health: { status: string, reason: string|null, message: string }
 * }>}
 */
export async function executeBackupHandleWrite({
  dirHandle = null,
  fileHandle = null,
  allowPrompt = true,
  getPayloadJson,
  now = new Date(),
  timeouts = SYNC_TIMEOUTS
}) {
  if (!dirHandle && !fileHandle) {
    return { ok: false, health: { status: 'unlinked', reason: null, message: '' } }
  }

  const check = validateHandleMethods(dirHandle, fileHandle)
  if (!check.valid) {
    return {
      ok: false,
      clearDirHandle: check.clearDirHandle,
      clearFileHandle: check.clearFileHandle,
      health: check.health
    }
  }

  const queryTimeoutMs = timeouts.QUERY_PERMISSION_MS ?? SYNC_TIMEOUTS.QUERY_PERMISSION_MS
  const requestTimeoutMs = timeouts.REQUEST_PERMISSION_MS ?? SYNC_TIMEOUTS.REQUEST_PERMISSION_MS
  const fileOpMs = timeouts.FILE_OP_MS ?? SYNC_TIMEOUTS.FILE_OP_MS

  try {
    const handle = dirHandle || fileHandle

    if (typeof handle.queryPermission === 'function') {
      const queryPerm = await withTimeout(
        handle.queryPermission({ mode: 'readwrite' }),
        queryTimeoutMs,
        'queryPermission'
      )
      if (queryPerm === 'denied') {
        return {
          ok: false,
          health: {
            status: 'broken',
            reason: 'permission-denied',
            message:
              'Access to your linked sync folder was denied. Re-select your sync folder to resume automatic backups.'
          }
        }
      }
      if (queryPerm !== 'granted') {
        if (!allowPrompt) {
          return {
            ok: false,
            health: {
              status: 'needs-permission',
              reason: 'permission-prompt',
              message: 'Folder backup permission needs confirmation to resume automatic saves.'
            }
          }
        }
        const permission = await withTimeout(
          handle.requestPermission({ mode: 'readwrite' }),
          requestTimeoutMs,
          'requestPermission'
        )
        if (permission !== 'granted') {
          return {
            ok: false,
            health: {
              status: permission === 'denied' ? 'broken' : 'needs-permission',
              reason: permission === 'denied' ? 'permission-denied' : 'permission-prompt',
              message:
                permission === 'denied'
                  ? 'Access to your linked sync folder was denied. Re-select your sync folder to resume automatic backups.'
                  : 'Folder backup permission was not granted. Click "Allow Access" or re-select your sync folder to resume automatic backups.'
            }
          }
        }
      }
    }

    const json = await getPayloadJson()
    const nowISO = now.toISOString()
    const todayStr = formatLocalDate(now)

    if (dirHandle) {
      const autoFilename = `auto_${nowISO.replace(/[:.]/g, '-')}.json`
      const targetFileHandle = await withTimeout(
        dirHandle.getFileHandle(autoFilename, { create: true }),
        fileOpMs,
        'getFileHandle(auto)'
      )
      await writeHandleWithRetry(targetFileHandle, json, { fileOpMs })

      const dailyFilename = `daily_${todayStr}.json`
      let dailyExists = false
      try {
        await withTimeout(
          dirHandle.getFileHandle(dailyFilename, { create: false }),
          fileOpMs,
          'getFileHandle(daily)'
        )
        dailyExists = true
      } catch (err) {
        const kind = classifySyncError(err)
        if (kind === 'timeout' || kind === 'permission-denied') {
          throw err
        }
        dailyExists = false
      }

      if (!dailyExists) {
        const dailyFileHandle = await withTimeout(
          dirHandle.getFileHandle(dailyFilename, { create: true }),
          fileOpMs,
          'createDailyHandle'
        )
        await writeHandleWithRetry(dailyFileHandle, json, { fileOpMs })
      }

      const fourteenDaysAgo = new Date(now)
      fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14)
      await pruneSnapshotsInDirectory(dirHandle, formatLocalDate(fourteenDaysAgo), timeouts)
    } else if (fileHandle) {
      await writeHandleWithRetry(fileHandle, json, { fileOpMs })
    }

    return {
      ok: true,
      nowISO,
      health: { status: 'healthy', reason: null, message: '' }
    }
  } catch (err) {
    console.error('Quick sync failed:', err)
    return {
      ok: false,
      health: buildSyncHealthFromError(err, 'sync')
    }
  }
}

